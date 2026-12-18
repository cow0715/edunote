import { readPdfRoute } from '../src/lib/pdf-import/routing'
import { randomUUID } from 'node:crypto'
import { createServiceClient } from '../src/lib/supabase/service'
import { createCallLimiter, getPdfWorkerContext, withPdfWorkerContext, type PdfWorkerContext } from '../src/lib/pdf-import/context'
import { isUuid, type PdfImportJob } from '../src/lib/pdf-import/types'
import { isPdfBatchJob, PdfNeedsReview, PdfBatchServiceFailure, PdfBatchPending, PdfBundleDeferred, PdfBatchRequestFailed, PdfBatchStopped } from '../src/lib/pdf-import/batch-policy'
import type { PdfBatchTransport } from '../src/lib/pdf-import/batch-transport'
import { examImportIssues } from '../src/lib/pdf-import/exam-completeness'
import { savedExamProgress } from '../src/lib/pdf-import/exam-progress'
import { PdfCostStopped } from '../src/lib/pdf-import/cost-policy'
import { bookFailures, failedBookUnits } from '../src/lib/book-pdf/failure-policy'
import { NATIVE_RECOVERY_REVISION } from '../src/lib/book-pdf/recovery-policy'
import type { BookDraftUnit } from '../src/lib/book-pdf/types'
import { reportFinalPdfFailure } from '../src/lib/pdf-import/operational-alerts'
import type { PdfWorkerFailureStage } from '../src/lib/operational-alerts'

export async function main() {
  if (process.argv.includes('--help')) {
    console.log('PDF worker: PDF_IMPORT_JOB_ID=<uuid> npm run worker\nRequired: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY for the recorded route.\nOptional: PDF_WORKER_CONCURRENCY (1-32, default 8). A worker handles one job and exits.')
    return
  }
  const id = process.env.PDF_IMPORT_JOB_ID
  if (!isUuid(id)) throw new Error('PDF_IMPORT_JOB_ID에 작업 UUID를 지정해주세요.')
  const client = createServiceClient()
  const token = randomUUID()
  const controller = new AbortController()
  const terminate = () => controller.abort(new Error('워커 종료 요청'))
  const concurrency = Math.min(32, Math.max(1, Number.parseInt(process.env.PDF_WORKER_CONCURRENCY ?? '8', 10) || 8))
  let job: PdfImportJob | undefined
  // On hard termination, Cloud Run can restart before the previous lease expires.
  for (let i = 0; i < 36; i++) {
    controller.signal.throwIfAborted()
    const { data, error } = await client.rpc('pdf_import_claim', { p_id: id, p_token: token })
    if (error) throw new Error(`작업 확보 실패: ${error.message}`)
    job = data?.[0] as PdfImportJob | undefined
    if (job) break
    const current = await client.from('pdf_import_job').select('status,lease_expires_at').eq('id', id).single()
    if (current.error) throw new Error('작업을 찾을 수 없습니다.')
    if (current.data.status === 'succeeded') return
    if (current.data.status === 'waiting_batch') return
    if (current.data.status === 'failed') throw new Error('실패한 작업입니다. 작업 목록에서 재실행해주세요.')
    await new Promise((resolve) => setTimeout(resolve, 5_000))
  }
  if (!job) throw new Error('다른 워커가 작업 중입니다.')
  if (job.kind === 'bank_book' && !job.payload.bookProfile) {
    // Registration can link a stopped legacy job without touching it. Only a
    // later explicitly resumed/claimed worker adopts the bundle adapter. Old
    // paid checkpoints and the existing protocol/budget latch remain intact.
    try {
      const linked = await client.rpc('book_pdf_bundle_job', { p_job: id, p_token: token })
      if (!linked.error && linked.data?.bookProfile === 'jugis-two-column-v1') job = { ...job, payload: { ...job.payload, ...linked.data } }
    } catch { /* A legacy single-file deployment need not have bundle SQL yet. */ }
  }
  process.once('SIGTERM', terminate)
  process.once('SIGINT', terminate)
  let beating = false
  let failureStage: PdfWorkerFailureStage = 'prepare'
  const heartbeat = async (stage?: string, nextFailureStage?: PdfWorkerFailureStage) => {
    controller.signal.throwIfAborted()
    const currentStage = nextFailureStage ?? failureStage
    if (stage) failureStage = 'progress-write'
    const { data, error } = await client.rpc('pdf_import_heartbeat', { p_id: id, p_token: token, p_stage: stage ?? null })
    if (error || !data) throw new Error('워커 작업 권한을 갱신하지 못했습니다.')
    if (stage) failureStage = currentStage
  }
  const timer = setInterval(() => {
    if (beating) return
    beating = true
    void heartbeat().catch((error) => controller.abort(error)).finally(() => { beating = false })
  }, 30_000)
  const context: PdfWorkerContext = {
    signal: controller.signal, concurrency, execute: createCallLimiter(concurrency), stage: heartbeat,
    read: async <T>(key: string) => {
      const { data, error } = await client.from('pdf_import_checkpoint').select('value').eq('job_id', id).eq('call_key', key).maybeSingle()
      if (error) throw job?.kind === 'bank_book' ? new PdfBatchServiceFailure('체크포인트 조회 DB 오류') : new Error(error.message)
      return data ? data.value as T : null
    },
    write: async (key, value) => {
      const { error } = await client.rpc('pdf_import_save_checkpoint', { p_id: id, p_token: token, p_key: key, p_value: value })
      if (error) throw job?.kind === 'bank_book' ? new PdfBatchServiceFailure('체크포인트 저장 DB 오류') : new Error(error.message)
    },
  }
  if (job.kind === 'bank_book') context.quality = async (unit, status) => {
    const { error } = await client.rpc('book_pdf_cost_quality', { p_job: id, p_token: token, p_unit: unit, p_status: status })
    if (error) throw new PdfBatchServiceFailure('교재 이상률 기록 실패로 새 접수를 중지했습니다. 비용 관리 SQL을 확인해주세요.')
  }
  if (job.kind === 'bank_book') context.writeBookProgress = async (key, value) => {
    const { error } = await client.rpc('book_pdf_save_unit_progress', { p_job: id, p_token: token,
      p_unit: getPdfWorkerContext()?.unitKey, p_key: key, p_value: value })
    if (error) throw new PdfBatchServiceFailure('문항별 진행 상태를 저장하지 못해 새 요청을 중지했습니다. 진행 상태 SQL을 확인해주세요.')
  }
  let batch: PdfBatchTransport | undefined
  let alertKind = job.kind
  const lastAttempt = Number(process.env.CLOUD_RUN_TASK_ATTEMPT ?? '3') >= 3
  async function finishFailure(status: 'failed' | 'queued', result: Record<string, unknown> | null, message: string) {
    try {
      const saved = await client.rpc('pdf_import_finish', { p_id: id, p_token: token,
        p_status: status, p_result: result, p_error: message.slice(0, 500) })
      if (saved.error) throw new Error('실패 상태 DB 저장 오류')
      if (!saved.data) {
        // A different worker may already have taken over or finished the job.
        const current = await client.from('pdf_import_job').select('status,lease_token').eq('id', id).maybeSingle()
        if (current.error || (current.data?.status === 'running' && current.data.lease_token === token)) throw new Error('실패 상태 저장 확인 오류')
      }
      return !!saved.data
    } catch (error) {
      if (lastAttempt || status === 'failed') await reportFinalPdfFailure(alertKind, 'failed', false, 'worker-finish-write', 'finish-write')
      throw error
    }
  }
  const suspend = async (submit?: () => Promise<void>) => {
    failureStage = 'batch-processing'
    // Arrange the future execution before releasing the lease. A crash after
    // scheduling can create duplicate wakes, never an unowned waiting job.
    const { schedulePdfBatchWake } = await import('../src/lib/pdf-import/batch-wake')
    const resumeAt = await schedulePdfBatchWake(id!, token, controller.signal, job!.kind)
    // Do not incur AI costs until continuation is actually arranged. This also
    // validates queue/IAM configuration before the first paid batch submission.
    try { await submit?.() } catch (error) { if (!(error instanceof PdfBundleDeferred)) throw error }
    const { data, error } = await client.rpc('pdf_import_suspend_batch', { p_id: id, p_token: token, p_resume_at: resumeAt })
    if (error || !data) throw new Error('배치 대기 상태 저장 실패')
    console.log(`[pdf-worker] batch-waiting ${id}`)
  }
  try {
    const route = readPdfRoute(job)
    context.route = route
    const key = route.provider === 'openai' ? 'OPENAI_API_KEY' : 'ANTHROPIC_API_KEY'
    if (!process.env[key]?.trim()) throw new PdfBatchStopped(key + '가 필요합니다.')
    if (job.kind === 'bank_book' && !isPdfBatchJob(job)) {
      throw new PdfBatchStopped('교재는 비용 보호가 적용된 Batch 모드에서만 새 요청을 보낼 수 있습니다.')
    }
    if (isPdfBatchJob(job)) {
      failureStage = 'batch-processing'
      const { PdfBatchTransport, createPdfBatchProvider } = await import('../src/lib/pdf-import/batch-transport')
      const provider = createPdfBatchProvider(route.provider, controller.signal)
      batch = new PdfBatchTransport(client, { ...job, lease_token: token }, context, provider)
      if (await batch.poll()) { await suspend(); return }
      context.batchCall = batch.call
      if (job.kind === 'bank_book') context.rememberBookCall = batch.rememberBookCall
    }
    const { runPdfImport } = await import('../src/lib/pdf-import/handlers')
    failureStage = 'teacher-lookup'
    let result: Record<string, unknown>
    try {
      result = await withPdfWorkerContext(context, () => runPdfImport(client, job!, () => {
        alertKind = 'bank_explanation'
        failureStage = 'source-download'
      }))
    } catch (error) {
      if (error instanceof PdfBundleDeferred) { await suspend(); return }
      if (!(error instanceof PdfBatchPending) || !batch) throw error
      await suspend(() => batch!.submit())
      return
    }
    if (result.batch_waiting === true) {
      if (!batch) throw new Error('PDF 배치 실행 설정이 없습니다.')
      await suspend(() => batch!.submit())
      return
    }
    const pilotReview = job!.kind === 'bank_book' && result.pilot_review_required === true
    const unresolved = job!.kind === 'bank_book' && result.verification_unresolved === true
    const examIssues = ['bank_questions', 'bank_explanation'].includes(job!.kind) ? examImportIssues(result) : []
    const incomplete = examIssues.length > 0 || result.exam_incomplete === true
    const held = bookFailures(result)
    const status = pilotReview || unresolved || incomplete ? 'failed' : 'succeeded'
    failureStage = 'finish-write'
    const { data, error } = await client.rpc('pdf_import_finish', { p_id: id, p_token: token, p_status: status,
      p_result: incomplete ? { ...result, exam_incomplete: true } : result,
      p_error: pilotReview ? '대표 구간 검증 완료 · 전체 처리 승인과 별도 재개를 기다립니다.' : incomplete ? `자동 복구 후에도 미완료 문항 ${examIssues.length}개가 남았습니다. 문항별 사유를 확인해주세요.`
        : unresolved ? held.length ? `${held.length}지문 처리 보류 · 자동 재시도하지 않습니다. ${held[0].labels.join('·')}: ${held[0].reasons[0]}`.slice(0,500)
          : Array.isArray(result.inventory_errors) ? '원문 문항 경계를 확정하지 못해 등록을 보류했습니다.' : '원본 대조 결과를 확정하지 못해 등록을 보류했습니다.' : null })
    if (error || !data) throw new Error('완료 상태 저장 실패')
    if (unresolved && result.book_service_failure === true) {
      await reportFinalPdfFailure(alertKind, status, true, 'worker-failed', 'batch-processing')
    }
    if (incomplete && !pilotReview && !unresolved) {
      await reportFinalPdfFailure(alertKind, status, true, 'worker-incomplete', 'quality-check', examIssues.map(issue => issue.stage))
    }
    // Quality recovery already exhausted its bounded budget; don't start another paid platform retry.
    if (pilotReview || unresolved || incomplete) { console.log(`[pdf-worker] verification-unresolved ${id}`); return }
    console.log(`[pdf-worker] completed ${id}`)
  } catch (error) {
    controller.abort(error) // Stop any remaining parallel AI calls before releasing the lease.
    const message = error instanceof Error ? error.message : 'PDF 처리 실패'
    // A later infrastructure/vocabulary failure must not hide numbered parse failures.
    let progress: Record<string, unknown> | null = null
    try { progress = await savedExamProgress(context, job!) } catch { /* Preserve the original error if the checkpoint DB is unavailable. */ }
    // Batch polling can fail before the handler resumes the combined job's explanation phase.
    if (job.kind === 'bank_questions' && typeof job.payload.explanationSourcePath === 'string' && typeof progress?.question_count === 'number') {
      alertKind = 'bank_explanation'
    }
    if (job?.kind === 'bank_book') {
      try {
        const rows = await client.from('book_pdf_unit').select('*').eq('document_id', job.target_id)
        if (!rows.error) {
          const book_failures = failedBookUnits((rows.data ?? []) as BookDraftUnit[])
          if (book_failures.length) progress = { document_id: job.target_id, book_failures, manual_resume_only: true,
            verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION }
        }
      } catch { /* Keep the original job error when diagnostics cannot be read. */ }
    }
    if (error instanceof PdfNeedsReview) {
      await finishFailure('failed', { ...progress, review_required: true }, message)
      return
    }
    if (error instanceof PdfBatchStopped || error instanceof PdfBatchRequestFailed) {
      const saved = await finishFailure('failed', { ...progress, ...(error instanceof PdfCostStopped ? { cost_control: error.summary } : {}), ...(error instanceof PdfBatchRequestFailed ? { batch_exhausted: true } : { batch_stopped: true }) }, message)
      if (saved && !(error instanceof PdfCostStopped) && (alertKind !== 'bank_book' || error instanceof PdfBatchServiceFailure || error instanceof PdfBatchRequestFailed)) {
        await reportFinalPdfFailure(alertKind, 'failed', true, 'worker-batch-stopped', failureStage)
      }
      console.log(`[pdf-worker] batch-stopped ${id}`)
      return
    }
    if (job?.kind === 'bank_book') {
      if (await finishFailure('failed', progress, message)) await reportFinalPdfFailure(alertKind, 'failed', true, 'worker-failed', failureStage)
      return // No Cloud Run task retry for textbook generation failures.
    }
    const status = lastAttempt ? 'failed' : 'queued'
    const saved = await finishFailure(status, progress, message)
    await reportFinalPdfFailure(alertKind, status, saved, 'worker-retries-exhausted', failureStage)
    throw error
  } finally {
    clearInterval(timer)
    process.removeListener('SIGTERM', terminate)
    process.removeListener('SIGINT', terminate)
  }
}

if (require.main === module) {
  main().catch((error) => {
    // Do not log raw SDK errors or request objects: those can include keys and document text.
    console.error(`[pdf-worker] ${error instanceof Error ? error.message : '실행 실패'}`)
    process.exitCode = 1
  })
}
