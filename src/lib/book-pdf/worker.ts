import { PdfBatchServiceFailure, PdfBatchRequestFailed, PdfBatchStopped } from '../pdf-import/batch-policy'
import { isLlmProviderFailure } from '../llm/errors'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createCallLimiter, getPdfWorkerContext, reportPdfStage, withPdfUnit } from '../pdf-import/context'
import type { PdfImportJob } from '../pdf-import/types'
import { inventoryBook } from './inventory'
import { bookPageSlice, readBookPages } from './pdf'
import { bookFingerprint, bookProofMatches, bookSourceFingerprint } from './proof'
import { stageComplete } from './write-policy'
import { publishVerifiedBook } from './publish'
import type { BookDocument, BookDraftUnit } from './types'
import { processNativeBookUnit, type NativeBookResult } from './native-pipeline'
import { BOOK_INVENTORY_REVISION, canRecheckBookInventory, NATIVE_RECOVERY_REVISION, needsUpdatedNativeRecovery } from './recovery-policy'
import { BookBatchPending } from './batch-policy'
import { BOOK_PROFILE_VERSION } from './profiles'
import { bookSourceMode } from './source-mode'
import { prepareBookProfiles, saveBookProfilePlan } from './profile-preflight'
import { classificationConflict, sourceClassificationConflict, getBook } from './catalog'
import { BOOK_METADATA_REVISION, oldMetadataRevision } from './academic-year'
import { bookRecoveryExcluded } from './pilot-review'
import { BOOK_FAILURE_POLICY, bookResume, failedBookUnits, heldBookUnit } from './failure-policy'

export async function importBookPdf(client: SupabaseClient, job: PdfImportJob, bytes: Uint8Array): Promise<Record<string, unknown>> {
  if (bookRecoveryExcluded(job)) throw new PdfBatchStopped('이미 등록된 교재이므로 재처리 대상에서 제외했습니다.')
  const pdfHash = createHash('sha256').update(bytes).digest('hex')
  const profileMode = job.payload.bookProfile === BOOK_PROFILE_VERSION, context = getPdfWorkerContext()
  const sourceMode = bookSourceMode(job.payload.bookSource)
  const resume = bookResume(job.payload)
  async function stage(unit: NativeBookResult | null, unitKey: string | null) {
    const { error } = await client.rpc('book_pdf_stage', { p_job_id: job.id, p_token: job.lease_token,
      p_complete: stageComplete(unit, unitKey), p_unit_key: unitKey, p_extraction: unit?.extraction ?? null, p_validation: unit?.validation ?? null, p_verification: unit?.verification ?? null,
      p_enrichment: unit?.enrichment ?? null })
    if (error) throw new Error(error.message)
  }
  async function currentDocument() {
    const { data, error } = await client.from('book_pdf_document').select('*').eq('id', job.target_id).eq('teacher_id', job.teacher_id).single()
    if (error || !data) throw new Error('교재 자료를 찾을 수 없습니다.')
    return data as BookDocument
  }
  const document = await currentDocument()
  if (document.source_sha256 && document.source_sha256 !== pdfHash) throw new Error('원본 PDF 해시가 등록 당시와 다릅니다.')
  if (document.status === 'published') return { document_id: document.id, exam_id: await publishVerifiedBook(client, document), auto_published: true }
  if (document.book_code && !getBook(document.book_code)?.supported) {
    return { document_id: document.id, auto_published: false, verification_unresolved: true, inventory_errors: ['선택한 교재는 PDF 형식 확인 전입니다.'], recovery_revision: NATIVE_RECOVERY_REVISION }
  }
  if (document.status === 'review') {
    // Resume a crash after staging but before publication without paid reparse.
    const { data, error } = await client.from('book_pdf_unit').select('*').eq('document_id', document.id)
    if (error) throw new Error(error.message)
    if (!profileMode && document.manifest && !document.manifest.classification_error && !document.manifest.errors.length && data?.length === document.manifest.units.length && data.every((u) => bookProofMatches(u as BookDraftUnit))) {
      return { document_id: document.id, exam_id: await publishVerifiedBook(client, document), auto_published: true }
    }
    const recheckMetadata = !!document.manifest?.classification_error && oldMetadataRevision(document.manifest.metadata_revision)
    const recheckInventory = data?.length === 0 && !document.manifest?.classification_error
      && canRecheckBookInventory(document.manifest?.errors, document.manifest?.inventory_revision)
    if (document.manifest?.errors.length && data?.length && !resume) {
      return { document_id: document.id, auto_published: false, verification_unresolved: true, inventory_errors: document.manifest.errors,
        inventory_revision: BOOK_INVENTORY_REVISION, recovery_revision: NATIVE_RECOVERY_REVISION }
    }
    if (resume || profileMode || recheckMetadata || recheckInventory || (document.manifest && !document.manifest.errors.length && data?.some((u) => needsUpdatedNativeRecovery((u as BookDraftUnit).verification)))) {
      // Keep accepted units and checkpoints; only a new deployed policy may
      // reopen an exhausted hold. A same-version restart keeps its budget.
      const resumed = await client.from('book_pdf_document').update({ status: 'processing' }).eq('id', document.id).eq('status', 'review')
      if (resumed.error) throw new Error(resumed.error.message)
    } else return { document_id: document.id, auto_published: false, verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION }
  }
  await reportPdfStage('원문 문항·정답·연결 페이지를 조사하는 중')
  let inventoryKey = bookFingerprint({ inventory: BOOK_METADATA_REVISION, profile: BOOK_PROFILE_VERSION, pdfHash })
  let manifest = profileMode ? await context?.read<ReturnType<typeof inventoryBook>>(inventoryKey) : null
  // Keep successful inventories (and all paid units) pinned. An old, failed
  // free scan can be retried under a separate immutable checkpoint.
  if (manifest && canRecheckBookInventory(manifest.errors, manifest.inventory_revision)) {
    inventoryKey = bookFingerprint({ inventoryKey, format: BOOK_INVENTORY_REVISION })
    manifest = await context?.read<ReturnType<typeof inventoryBook>>(inventoryKey)
  }
  if (!manifest) {
    manifest = { ...inventoryBook(await readBookPages(bytes), String(job.payload.fileName ?? '')), inventory_revision: BOOK_INVENTORY_REVISION }
    if (profileMode) await context?.write(inventoryKey, manifest)
  }
  const metadataError = classificationConflict(document, manifest.printed_years)
    ?? sourceClassificationConflict(document, manifest.units.flatMap((unit) => unit.questions))
  const saved = await client.from('book_pdf_document').update({ source_path: job.source_path,
    source_sha256: pdfHash, academic_year: document.book_code ? document.academic_year : manifest.printed_years.length === 1 ? manifest.printed_years[0] : null,
    metadata_reviewed: !metadataError, manifest: { ...manifest, ...(metadataError ? { classification_error: metadataError } : {}), units: manifest.units.map(({ key, order, pages, questions }) => ({ key, order, pages, questions })) } })
    .eq('id', job.target_id).eq('status', 'processing')
  if (saved.error) throw new Error(saved.error.message)
  if (metadataError) {
    await stage(null, null)
    return { document_id: job.target_id, auto_published: false, metadata_conflict: true, metadata_revision: BOOK_METADATA_REVISION, inventory_errors: [metadataError], verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION }
  }
  if (manifest.errors.length) {
    await stage(null, null)
    return { document_id: job.target_id, auto_published: false, inventory_errors: manifest.errors, inventory_revision: BOOK_INVENTORY_REVISION, verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION }
  }
  const inserted = await client.from('book_pdf_unit').upsert(manifest.units.map((m) => ({ document_id: job.target_id,
    unit_key: m.key, unit_order: m.order, manifest: m })), { onConflict: 'document_id,unit_key', ignoreDuplicates: true })
  if (inserted.error) throw new Error(inserted.error.message)
  const existing = await client.from('book_pdf_unit').select('*').eq('document_id', job.target_id)
  if (existing.error) throw new Error(existing.error.message)
  const previous = new Map((existing.data as BookDraftUnit[]).map((u) => [u.unit_key, u]))
  for (const selected of resume?.units ?? []) {
    const unit = manifest.units.find(u => u.key === selected.unit_key), old = previous.get(selected.unit_key)
    if (!unit || selected.source_hash !== bookSourceFingerprint(unit) || !old
      || (!bookProofMatches(old) && old.verification.failure?.stage !== selected.stage)) throw new PdfBatchStopped('선택한 보류 구간의 원문·실패 단계가 바뀌었습니다. 최신 상태를 확인해주세요.')
  }
  const prepared = profileMode ? await prepareBookProfiles(bytes, manifest, pdfHash, sourceMode, job) : null
  const phase = prepared?.plan ? await saveBookProfilePlan(client, job, prepared.plan) : null
  const pending = manifest.units.filter((unit) => {
    const selected = resume?.units.find(u => u.unit_key === unit.key)
    if (resume && !selected) return false
    if (phase?.phase === 'pilot' && !phase.pilot_keys.includes(unit.key) && !prepared?.sources.get(unit.key)?.sourceHold) return false
    const old = previous.get(unit.key)
    if (old && bookProofMatches(old) && old.verification.pdf_hash === pdfHash) return false
    if (old && heldBookUnit(old.verification, selected && resume ? { id: resume.id, stage: selected.stage } : undefined)) return false
    // Explicit no-cost recovery can replay exhausted candidates using stored
    // responses. The transport stops at a missing response and cannot submit.
    if (getPdfWorkerContext()?.cacheOnly) return true
    // The new format adapter may replay old held units, but retains immutable
    // response identities and the ledger's existing spend and attempt ceilings.
    if (profileMode) return true
    // A restart for another unit's network failure must not reset this unit's
    // exhausted repair budget or pay to replay its rejected candidates again.
    if (old?.verification?.status === 'unresolved' && !needsUpdatedNativeRecovery(old.verification) && (old.verification.protocol === 2 ? old.verification.exhausted : old.verification.attempts >= 3)
      && old.verification.pdf_hash === pdfHash && old.verification.source_hash === bookSourceFingerprint(unit)
      && old.verification.extraction_hash === (old.extraction ? bookFingerprint(old.extraction) : null)) return false
    return true
  })
  // Bound both native parsing and rasterization, not just paid API calls.
  const unitLimit = createCallLimiter(Math.min(2, getPdfWorkerContext()?.concurrency ?? 2))
  const settled = await Promise.allSettled(pending.map((unit) => unitLimit(async () => {
    getPdfWorkerContext()?.signal.throwIfAborted()
    // Once this batch is full, don't re-slice and re-read the rest of a large PDF
    // merely to discover that the paid request window is already exhausted.
    if (!prepared?.sources.get(unit.key)?.sourceHold && getPdfWorkerContext()?.canPrepareUnit?.(unit.key) === false) throw new BookBatchPending()
    const selected = resume?.units.find(u => u.unit_key === unit.key)
    let verified: NativeBookResult
    try {
      const smallPdf = await bookPageSlice(bytes, unit.pages)
      verified = await withPdfUnit(unit.key, () => processNativeBookUnit({ unit, pdfHash, bytes: new Uint8Array(Buffer.from(smallPdf, 'base64')),
        ...(sourceMode ? { sourceMode } : {}), ...(prepared ? { prepared: prepared.sources.get(unit.key) } : {}) }), selected && resume ? { id: resume.id, stage: selected.stage } : undefined)
    } catch (error) {
      if (isLlmProviderFailure(error) || error instanceof PdfBatchRequestFailed || error instanceof BookBatchPending || error instanceof PdfBatchStopped || context?.signal.aborted) throw error
      const reasons = [error instanceof Error ? error.message : 'PDF 구간 준비 실패']
      verified = { extraction: null, enrichment: null, validation: { errors: reasons, warnings: [], english_coverage: 0, translation_coverage: 0 },
        verification: { protocol: 2, pipeline: 'native-image-v1', status: 'unresolved', exhausted: true, attempts: 0, models: [], issues: reasons,
          source_hash: bookSourceFingerprint(unit), pdf_hash: pdfHash, extraction_hash: null, checks: null, recovery_revision: NATIVE_RECOVERY_REVISION,
          failure: { policy: BOOK_FAILURE_POLICY, stage: 'preparation', attempt_id: selected?.stage === 'preparation' && resume ? resume.id : null } } }
    }
    await stage(verified, unit.key)
  })))
  const failures = settled.filter((r): r is PromiseRejectedResult => r.status === 'rejected')
  const fatal = failures.find((r) => !(r.reason instanceof BookBatchPending))
  if (fatal) throw fatal.reason
  if (failures.length) return { document_id: job.target_id, batch_waiting: true }
  const heldRows = await client.from('book_pdf_unit').select('*').eq('document_id', job.target_id)
  if (heldRows.error) throw new Error(heldRows.error.message)
  const book_failures = failedBookUnits(heldRows.data as BookDraftUnit[])
  const serviceFailure = (heldRows.data as BookDraftUnit[]).some(u => u.verification.status === 'unresolved' && u.verification.failure?.service_failure)
  const failureResult = { ...(serviceFailure ? { book_service_failure: true } : {}), book_failures, manual_resume_only: book_failures.length > 0, recovery_revision: NATIVE_RECOVERY_REVISION }
  if (phase?.phase === 'pilot') {
    if (book_failures.some(unit => phase.pilot_keys.includes(unit.unit_key))) return { document_id: job.target_id, auto_published: false, verification_unresolved: true,
      unresolved_units: book_failures.map(u => u.unit_key), ...failureResult }
    const { data, error } = await client.rpc('book_pdf_profile_pause', { p_job: job.id, p_token: job.lease_token })
    if (error) throw new PdfBatchServiceFailure('대표 구간 확인 대기를 저장하지 못했습니다. 검토 단계 SQL을 확인해주세요.')
    if (!data?.ready) return { document_id: job.target_id, verification_unresolved: true, inventory_errors: [data?.reason || '대표 구간에 미완료 항목이 있습니다.'] }
    return { document_id: job.target_id, pilot_review_required: true, pilot_review_approved: false, pilot_review: data.review, auto_published: false, book_failures }
  }
  await reportPdfStage('검증 결과를 확정하고 문제은행에 등록하는 중')
  await stage(null, null)
  const finished = await currentDocument()
  const { data: final, error } = await client.from('book_pdf_unit').select('*').eq('document_id', job.target_id)
  if (error) throw new Error(error.message)
  const unresolved = (final as BookDraftUnit[]).filter((u) => !bookProofMatches(u))
  if (unresolved.length) return { document_id: job.target_id, auto_published: false, verification_unresolved: true,
    unresolved_units: unresolved.map((u) => u.unit_key), question_count: manifest.question_count, unit_count: manifest.units.length, ...failureResult }
  return { document_id: job.target_id, exam_id: await publishVerifiedBook(client, finished), auto_published: true,
    question_count: manifest.question_count, unit_count: manifest.units.length }
}
