import { newPdfRoute } from '@/lib/pdf-import/routing'
import { PdfBatchServiceFailure, PdfNeedsReview } from '@/lib/pdf-import/batch-policy'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PdfImportJob } from '@/lib/pdf-import/types'
import { checkpointCall, checkpointKey, getPdfWorkerContext, reportPdfStage } from '@/lib/pdf-import/context'
import { BookBatchPending, BookBatchRequestFailed, BookBatchStopped } from '@/lib/book-pdf/batch-policy'
import { draft } from '../fixtures/book-pdf'
import { BOOK_FAILURE_POLICY } from '@/lib/book-pdf/failure-policy'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), run: vi.fn(), single: vi.fn(), read: vi.fn(), units: [] as unknown[] }))
const batchMock = vi.hoisted(() => ({ poll: vi.fn(), submit: vi.fn(), call: vi.fn(), wake: vi.fn() }))
const sentry = vi.hoisted(() => ({ init: vi.fn(), captureMessage: vi.fn(), flush: vi.fn().mockResolvedValue(true) }))
vi.mock('@sentry/node', () => sentry)
vi.mock('@/lib/pdf-import/batch-transport', () => ({
  PdfBatchTransport: class { poll = batchMock.poll; submit = batchMock.submit; call = batchMock.call },
  createPdfBatchProvider: vi.fn(),
}))
vi.mock('@/lib/pdf-import/batch-wake', () => ({ schedulePdfBatchWake: batchMock.wake }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({
  rpc: mocks.rpc,
  from: () => {
    const query = { select: () => query, eq: () => query, single: mocks.single, maybeSingle: mocks.read,
      then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: mocks.units, error: null }).then(resolve) }
    return query
  },
}) }))
vi.mock('@/lib/pdf-import/handlers', () => ({ runPdfImport: mocks.run }))
import { main } from '../../scripts/pdf-worker'

const id = '9149b109-34e6-43b3-a215-53f6f87a66fa'
const job: PdfImportJob = { id, teacher_id: 'teacher', kind: 'bank_questions', target_id: 'exam', source_path: 'source.pdf', payload: {}, status: 'running', stage: '추출',
  completed_calls: 0, attempt: 1, lease_token: null, lease_expires_at: null, result: null, error: null, created_at: '', updated_at: '' }
beforeEach(() => {
  vi.clearAllMocks()
  mocks.units = []
  vi.stubEnv('PDF_IMPORT_JOB_ID', id)
  vi.stubEnv('ANTHROPIC_API_KEY', 'test-key')
  vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '0')
  mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [job] : true, error: null }))
  mocks.read.mockResolvedValue({ data: null, error: null })
  mocks.run.mockResolvedValue({ ok: true })
  batchMock.poll.mockResolvedValue(false)
  batchMock.submit.mockResolvedValue(undefined)
  batchMock.wake.mockResolvedValue('2026-10-21T15:00:00Z')
})
afterEach(() => { vi.unstubAllEnvs() })
describe('single-job worker execution', () => {
  it('runs a new OpenAI exam with its pinned route without Anthropic credentials or a Batch wake', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    vi.stubEnv('OPENAI_API_KEY', 'unit-test')
    const llmRoute = newPdfRoute('bank_questions', 'openai')
    mocks.rpc.mockImplementation(async name => ({ data: name === 'pdf_import_claim' ? [{ ...job, payload: { llmRoute } }] : true, error: null }))
    mocks.run.mockImplementationOnce(async () => {
      expect(getPdfWorkerContext()?.route).toEqual(llmRoute)
      expect(getPdfWorkerContext()?.batchCall).toBeUndefined()
      return { ok: true }
    })
    await main()
    expect(mocks.run).toHaveBeenCalledOnce()
    expect(batchMock.wake).not.toHaveBeenCalled()
    expect(batchMock.poll).not.toHaveBeenCalled()
  })
  it('reports only a saved terminal failure, and attributes combined work to the explanation phase', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-bank-pdf')
    vi.stubEnv('SENTRY_DSN', 'configured')
    vi.stubEnv('GCP_PROJECT_ID', 'edunote-511708')
    vi.stubEnv('GCP_WORKER_REGION', 'asia-northeast3')
    vi.stubEnv('CLOUD_RUN_EXECUTION', 'edunote-bank-pdf-x8l5g')
    const terminal = new Error('private document contents')
    mocks.run.mockImplementation(async (_client, _job, onExplanationStart) => {
      onExplanationStart()
      throw terminal
    })
    await expect(main()).rejects.toBe(terminal)
    expect(sentry.captureMessage).not.toHaveBeenCalled()

    vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '3')
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [job] : false, error: null }))
    await expect(main()).rejects.toBe(terminal)
    expect(sentry.captureMessage).not.toHaveBeenCalled()

    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [job] : true, error: null }))
    await expect(main()).rejects.toBe(terminal)
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'EduNote bank-explanation-upload: worker-retries-exhausted',
      expect.objectContaining({
        tags: { edunote_area: 'bank-explanation-upload', edunote_failure: 'worker-retries-exhausted' },
        contexts: { pdf_worker: {
          stage: 'source-download',
          attempt: 4,
          project: 'edunote-511708',
          region: 'asia-northeast3',
          execution: 'edunote-bank-pdf-x8l5g',
        } },
      }),
    )
    expect(sentry.flush).toHaveBeenCalledWith(2_000)
  })

  it('reports a week PDF error only after the terminal failure is saved', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-week-pdf')
    vi.stubEnv('PDF_IMPORT_CACHE_ONLY', 'true')
    vi.stubEnv('SENTRY_DSN', 'configured')
    const weekJob = { ...job, kind: 'week_answers' }
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [weekJob] : true, error: null }))
    const mismatch = new Error('PDF inventory mismatch')
    mocks.run.mockImplementation(async () => {
      await reportPdfStage('PDF 문항 확인', 'week-review-parse')
      throw mismatch
    })
    await expect(main()).rejects.toBe(mismatch)
    expect(sentry.captureMessage).not.toHaveBeenCalled()

    vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '3')
    await expect(main()).rejects.toBe(mismatch)
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'EduNote week-answers-upload: worker-retries-exhausted',
      expect.objectContaining({ contexts: { pdf_worker: expect.objectContaining({ stage: 'week-review-parse', attempt: 4 }) } }),
    )
  })

  it.each([
    ['week_answers', new PdfNeedsReview('확인 필요'), false],
    ['bank_book', new BookBatchStopped('비용 보호'), false],
    ['bank_book', new PdfBatchServiceFailure('예산 DB 장애'), true],
  ] as const)('classifies terminal %s work by its typed cause', async (kind, failure, alert) => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-pdf')
    vi.stubEnv('PDF_IMPORT_CACHE_ONLY', 'true')
    vi.stubEnv('SENTRY_DSN', 'configured')
    mocks.rpc.mockImplementation(async name => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind, payload: kind === 'bank_book' ? { bookProcessing: 'batch-v1' } : {} }] : true, error: null }))
    mocks.run.mockRejectedValue(failure)
    await main()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed' }))
    expect(sentry.captureMessage).toHaveBeenCalledTimes(alert ? 1 : 0)
  })

  it.each([false, true])('alerts on a held textbook unit only for a recorded service failure (%s)', async serviceFailure => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-bank-pdf')
    vi.stubEnv('PDF_IMPORT_CACHE_ONLY', 'true')
    vi.stubEnv('SENTRY_DSN', 'configured')
    mocks.rpc.mockImplementation(async name => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind: 'bank_book', payload: { bookProcessing: 'batch-v1' } }] : true }))
    mocks.run.mockResolvedValue({ verification_unresolved: true, book_service_failure: serviceFailure })
    await main()
    expect(sentry.captureMessage).toHaveBeenCalledTimes(serviceFailure ? 1 : 0)
  })
  it('reports the finish-write DB failure independently of recording the terminal job', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-week-pdf')
    vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '3')
    vi.stubEnv('PDF_IMPORT_CACHE_ONLY', 'true')
    vi.stubEnv('SENTRY_DSN', 'configured')
    mocks.rpc.mockImplementation(async name => name === 'pdf_import_claim' ? { data: [{ ...job, kind: 'week_answers' }] } : { error: { code: '57014' } })
    mocks.run.mockRejectedValue(new PdfNeedsReview('확인 필요'))
    await expect(main()).rejects.toThrow('DB 저장')
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith('EduNote week-answers-upload: worker-finish-write', expect.objectContaining({
      contexts: { pdf_worker: expect.objectContaining({stage:'finish-write'}) },
    }))
  })

  it('emits zero alerts when a retried source read succeeds', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-bank-pdf')
    vi.stubEnv('SENTRY_DSN', 'configured')
    const transient = new Error('source not yet available')
    mocks.run.mockImplementationOnce(async () => {
      await reportPdfStage('원본 파일을 읽는 중', 'source-download')
      throw transient
    })
    await expect(main()).rejects.toBe(transient)
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'queued' }))

    vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '1')
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenLastCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'succeeded' }))
    expect(sentry.captureMessage).not.toHaveBeenCalled()
  })

  it('runs exam processing and reports a terminal failure even with the legacy cache-only environment value', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'production')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-bank-pdf')
    vi.stubEnv('PDF_IMPORT_CACHE_ONLY', 'true')
    vi.stubEnv('SENTRY_DSN', 'configured')
    mocks.run.mockImplementation(async () => {
      expect(getPdfWorkerContext()?.cacheOnly).toBeUndefined()
      return { exam_incomplete: true }
    })

    await main()

    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed' }))
    expect(sentry.captureMessage).toHaveBeenCalledExactlyOnceWith(
      'EduNote bank-questions-upload: worker-incomplete',
      expect.objectContaining({ tags: { edunote_area: 'bank-questions-upload', edunote_failure: 'worker-incomplete' } }),
    )
    expect(batchMock.submit).not.toHaveBeenCalled()
  })

  it('records missing provider credentials for an exam before loading the source', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    await main()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({
      p_status: 'failed', p_error: 'ANTHROPIC_API_KEY가 필요합니다.',
    }))
  })

  it('does not report a terminal failure from a non-production worker', async () => {
    vi.stubEnv('PDF_WORKER_ALERT_ENV', 'preview')
    vi.stubEnv('CLOUD_RUN_JOB', 'edunote-bank-pdf')
    vi.stubEnv('SENTRY_DSN', 'configured')
    mocks.run.mockResolvedValue({ exam_incomplete: true })
    await main()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed' }))
    expect(sentry.captureMessage).not.toHaveBeenCalled()
  })
  it('blocks legacy direct-generation textbook jobs before the import handler',async()=>{
    mocks.rpc.mockImplementation(async(name:string)=>({data:name==='pdf_import_claim'?[{...job,kind:'bank_book',payload:{}}]:true,error:null}))
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.run).not.toHaveBeenCalled();expect(batchMock.submit).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish',expect.objectContaining({p_status:'failed',p_result:{batch_stopped:true}}))
  })
  it('keeps previously saved numbered failures visible when vocabulary later exhausts its requests', async () => {
    const issues = [{ stage: 'questions', question_number: 22, reason: '번호 누락', attempts: 3 }]
    const questionPhase = checkpointKey({ phase: 'bank-questions-saved-v1', job: id })
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, payload: { batchProcessing: 'batch-v1' } }] : true, error: null }))
    mocks.read.mockImplementation(async () => ({ data: null, error: null }))
    mocks.run.mockImplementation(async () => {
      const context = getPdfWorkerContext()!
      const original = context.read
      context.read = async <T>(key: string) => key === questionPhase ? { issues, question_count: 27 } as T : original<T>(key)
      throw new BookBatchRequestFailed('vocabulary exhausted')
    })
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_result: { issues, question_count: 27, batch_exhausted: true } }))
  })
  it.each(['bank_questions', 'bank_explanation'] as const)('marks incomplete %s as failed with reasons and exits without a platform retry', async (kind) => {
    const issues = [{ stage: kind === 'bank_questions' ? 'questions' : 'explanations', question_number: 22, code: 'missing', reason: '응답에 번호가 없습니다.', attempts: 3 }]
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind, payload: { batchProcessing: 'batch-v1' } }] : true, error: null }))
    mocks.run.mockResolvedValue({ issues, question_count: 27 })
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_result: { issues, question_count: 27, exam_incomplete: true }, p_error: expect.stringContaining('1개') }))
    expect(batchMock.submit).not.toHaveBeenCalled(); expect(batchMock.wake).not.toHaveBeenCalled()
  })
  it.each(['bank_questions', 'bank_explanation'] as const)('suspends %s after collecting requests and exits while awaiting results', async (kind) => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind, payload: { batchProcessing: 'batch-v1' } }] : true, error: null }))
    mocks.run.mockRejectedValueOnce(new BookBatchPending())
    await main()
    expect(batchMock.submit).toHaveBeenCalledTimes(1)
    expect(batchMock.wake.mock.invocationCallOrder[0]).toBeLessThan(batchMock.submit.mock.invocationCallOrder[0])
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_suspend_batch', expect.objectContaining({ p_id: id }))
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'pdf_import_finish')).toBe(false)
    batchMock.poll.mockResolvedValueOnce(true); mocks.run.mockClear()
    await main()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(batchMock.submit).toHaveBeenCalledTimes(1)
  })
  it('stops exhausted exam requests without restarting a paid platform attempt', async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, payload: { batchProcessing: 'batch-v1' } }] : true, error: null }))
    mocks.run.mockRejectedValueOnce(new BookBatchRequestFailed('request exhausted'))
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_result: { batch_exhausted: true } }))
    expect(batchMock.submit).not.toHaveBeenCalled()
  })
  function batchJob() {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind: 'bank_book', payload: { bookProcessing: 'batch-v1' } }] : true, error: null }))
  }
  it('submits textbook requests, schedules continuation, releases its lease and exits without finishing', async () => {
    batchJob()
    mocks.run.mockImplementation(async () => {
      expect(getPdfWorkerContext()?.batchCall).toBe(batchMock.call)
      return { batch_waiting: true }
    })
    await main()
    expect(batchMock.submit).toHaveBeenCalledTimes(1)
    expect(batchMock.wake).toHaveBeenCalledTimes(1)
    expect(batchMock.wake.mock.invocationCallOrder[0]).toBeLessThan(batchMock.submit.mock.invocationCallOrder[0])
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_suspend_batch', expect.objectContaining({ p_id: id }))
    expect(mocks.rpc.mock.calls.some(([name]) => name === 'pdf_import_finish')).toBe(false)
  })
  it('never sends a paid batch when the automatic continuation cannot be scheduled', async () => {
    batchJob(); mocks.run.mockResolvedValue({ batch_waiting: true }); batchMock.wake.mockRejectedValueOnce(Error('queue IAM missing'))
    await expect(main()).resolves.toBeUndefined()
    expect(batchMock.submit).not.toHaveBeenCalled()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_error: 'queue IAM missing' }))
  })
  it('retains numbered book failures when a later global batch stop prevents further processing', async () => {
    batchJob()
    const unit = draft()
    mocks.units = [{ ...unit, verification: { ...unit.verification, status: 'unresolved', issues: ['원문 문장 누락'],
      failure: { policy: BOOK_FAILURE_POLICY, stage: 'audit', attempt_id: null } } }]
    mocks.run.mockRejectedValueOnce(new BookBatchStopped('file cost guard'))
    await main()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_error: 'file cost guard',
      p_result: expect.objectContaining({ batch_stopped: true, book_failures: [expect.objectContaining({ stage: 'audit', reasons: ['원문 문장 누락'], labels: unit.manifest.questions.map(q => q.label) })] }) }))
    expect(batchMock.submit).not.toHaveBeenCalled()
  })
  it('checks a pending provider batch without downloading or reparsing the PDF', async () => {
    batchJob(); batchMock.poll.mockResolvedValue(true)
    await main()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(batchMock.submit).not.toHaveBeenCalled()
    expect(batchMock.wake).toHaveBeenCalledTimes(1)
  })
  it('continues to publication when batch responses are ready', async () => {
    batchJob(); mocks.run.mockResolvedValue({ auto_published: true, question_count: 119 })
    await main()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'succeeded' }))
    expect(batchMock.wake).not.toHaveBeenCalled()
  })
  it('does not automatically retry an uncertain batch submission', async () => {
    batchJob(); batchMock.poll.mockRejectedValue(new BookBatchStopped('uncertain batch'))
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_result: { batch_stopped: true } }))
    expect(mocks.run).not.toHaveBeenCalled()
  })
  it('checks ownership lease for stages, persists checkpoints, and records completion', async () => {
    mocks.run.mockImplementation(async () => {
      expect(getPdfWorkerContext()?.batchCall).toBeUndefined()
      await reportPdfStage('추출 중')
      await checkpointCall('question 18', async () => ({ passage: 'cached' }))
      return { question_count: 1 }
    })
    const signals = process.listenerCount('SIGTERM')
    await main()
    const claim = mocks.rpc.mock.calls.find(([name]) => name === 'pdf_import_claim')![1]
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_heartbeat', expect.objectContaining({ p_id: id, p_token: claim.p_token, p_stage: '추출 중' }))
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_save_checkpoint', expect.objectContaining({ p_token: claim.p_token, p_value: { passage: 'cached' } }))
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'succeeded', p_result: { question_count: 1 } }))
    expect(process.listenerCount('SIGTERM')).toBe(signals)
  })
  it('requeues retryable task failure and marks the final automatic attempt failed', async () => {
    mocks.run.mockRejectedValue(Error('temporary API failure'))
    await expect(main()).rejects.toThrow('temporary API failure')
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'queued' }))
    vi.stubEnv('CLOUD_RUN_TASK_ATTEMPT', '3')
    await expect(main()).rejects.toThrow('temporary API failure')
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed' }))
  })
  it('exits without reparsing an already completed job or leaving signal listeners', async () => {
    mocks.rpc.mockResolvedValue({ data: [], error: null })
    mocks.single.mockResolvedValue({ data: { status: 'succeeded' }, error: null })
    const signals = process.listenerCount('SIGTERM')
    await main()
    expect(mocks.run).not.toHaveBeenCalled()
    expect(process.listenerCount('SIGTERM')).toBe(signals)
  })
  it('records exhausted quality checks as failed without another paid platform retry', async () => {
    mocks.rpc.mockImplementation(async (name: string) => ({ data: name === 'pdf_import_claim' ? [{ ...job, kind: 'bank_book', payload: {bookProcessing:'batch-v1'} }] : true, error: null }))
    mocks.run.mockResolvedValue({ verification_unresolved: true, auto_published: false })
    await expect(main()).resolves.toBeUndefined()
    expect(mocks.rpc).toHaveBeenCalledWith('pdf_import_finish', expect.objectContaining({ p_status: 'failed', p_result: { verification_unresolved: true, auto_published: false } }))
  })
})
