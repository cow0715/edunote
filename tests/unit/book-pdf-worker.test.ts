import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PdfImportJob } from '@/lib/pdf-import/types'
import type { BookDraftUnit } from '@/lib/book-pdf/types'
import { document, draft, extraction, manifest, pdfBytes, verification } from '../fixtures/book-pdf'
import { nativeFixture } from '../fixtures/book-native'
import { bookFingerprint, bookSourceFingerprint } from '@/lib/book-pdf/proof'
import { BOOK_INVENTORY_REVISION, NATIVE_RECOVERY_REVISION } from '@/lib/book-pdf/recovery-policy'
import { BookBatchPending } from '@/lib/book-pdf/batch-policy'
import { getPdfWorkerContext, withPdfWorkerContext } from '@/lib/pdf-import/context'
import { BOOK_FAILURE_POLICY } from '@/lib/book-pdf/failure-policy'
import { BOOK_PDFIUM_SOURCE } from '@/lib/book-pdf/source-mode'
import { printedChoiceFixture } from '../fixtures/book-printed-choices'
const mocks = vi.hoisted(() => ({ verify: vi.fn(), warm: vi.fn(), read: vi.fn(), slice: vi.fn(), inventory: vi.fn(), publish: vi.fn(),prepare:vi.fn(),plan:vi.fn(),pdfium:vi.fn(),audit:vi.fn(),render:vi.fn(),enrich:vi.fn() }))
vi.mock('@/lib/book-pdf/pdf', () => ({ readBookPages: mocks.read, bookPageSlice: mocks.slice }))
vi.mock('@/lib/book-pdf/inventory', () => ({ inventoryBook: mocks.inventory }))
vi.mock('@/lib/llm/ranged', () => ({ prewarmPdfCache: mocks.warm }))
vi.mock('@/lib/book-pdf/native-pipeline', () => ({ processNativeBookUnit: mocks.verify }))
vi.mock('@/lib/book-pdf/publish', () => ({ publishVerifiedBook: mocks.publish }))
vi.mock('@/lib/book-pdf/profile-preflight',()=>({prepareBookProfiles:mocks.prepare,saveBookProfilePlan:mocks.plan}))
vi.mock('@/lib/book-pdf/pdfium-source', () => ({ readPdfiumSource: mocks.pdfium }))
vi.mock('@/lib/book-pdf/audit-source', () => ({ auditAndRepairSource: mocks.audit }))
vi.mock('@/lib/book-pdf/render-source', () => ({ renderBookSourceImages: mocks.render }))
vi.mock('@/lib/llm/material-enrichment', () => ({ enrichVerifiedMaterialDetailed: mocks.enrich }))
import { importBookPdf } from '@/lib/book-pdf/worker'
function database(status = 'processing', completed = false, leaseLost = false) {
  const doc = { ...document(), status }, rows: BookDraftUnit[] = completed ? [draft()] : []
  const calls: {name: string; args: Record<string, unknown>}[] = []
  const client = { rpc: async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args })
    if (leaseLost) return { error: { message: 'worker lease lost' } }
    if (!args.p_unit_key) doc.status = 'review'
    else Object.assign(rows.find((r) => r.unit_key === args.p_unit_key)!, { extraction: args.p_extraction, enrichment: args.p_enrichment, validation: args.p_validation, verification: args.p_verification,
      verified_version: (args.p_verification as {status: string}).status === 'passed' ? 1 : null })
    return { error: null }
  }, from(table: string) {
    const query = { select: () => query, eq: () => query,
      single: async () => ({ data: doc, error: null }),
      upsert: (records: {manifest: BookDraftUnit['manifest']}[]) => { for (const record of records) if (!rows.some(r => r.unit_key === record.manifest.key)) rows.push({ ...draft(), unit_key: record.manifest.key, manifest: record.manifest, extraction: null, verified_version: null, verification: { ...verification(), status: 'pending' } }); return query },
      update: (value: Record<string, unknown>) => { Object.assign(doc, value); return query },
      then: (resolve: (r: unknown) => unknown) => Promise.resolve({ data: table === 'book_pdf_unit' ? rows : null, error: null }).then(resolve),
    }
    return query
  } } as unknown as SupabaseClient
  return { client, calls, doc, rows }
}
const job = { id: 'job', target_id: 'doc', teacher_id: 'teacher', lease_token: 'lease', source_path: 'private/file', payload: {} } as unknown as PdfImportJob
beforeEach(() => {
  vi.clearAllMocks()
  mocks.read.mockResolvedValue([]); mocks.slice.mockResolvedValue('JVBERi0='); mocks.warm.mockResolvedValue({})
  mocks.inventory.mockReturnValue(manifest)
  mocks.verify.mockImplementation(async ({ unit }) => {
    const f = nativeFixture(), proof = { ...f.proof, source_hash: bookSourceFingerprint(unit), audit: { ...f.proof.audit!, pages: unit.pages,
      image_hashes: Object.fromEntries(unit.pages.map((p: number) => [p, 'a'.repeat(64)])) } }
    return { extraction, enrichment: f.enrichment, validation: draft().validation, verification: proof }
  })
  mocks.publish.mockResolvedValue('bank')
})
describe('automatic textbook worker', () => {
  it.each([false, true])('stages source-number results through the actual native upload worker (ambiguous=%s)', async ambiguous => {
    const db = database()
    const { pages, unit, answer } = printedChoiceFixture(true)
    unit.key = 'unit-1'
    if (ambiguous) pages[0].lines.find(line => line.text === '[해설]')!.text = '[근거 없음]'
    mocks.inventory.mockReturnValue({ ...manifest, units: [unit], question_count: 1 })
    const native = await vi.importActual<typeof import('@/lib/book-pdf/native-pipeline')>('@/lib/book-pdf/native-pipeline')
    const preflight = await vi.importActual<typeof import('@/lib/book-pdf/profile-preflight')>('@/lib/book-pdf/profile-preflight')
    mocks.verify.mockImplementation(native.processNativeBookUnit)
    mocks.prepare.mockImplementation(preflight.prepareBookProfiles)
    mocks.pdfium.mockResolvedValue(pages)
    // Isolate the paid boundaries. A real unit proof and the corrected extraction still go through worker staging.
    const f = nativeFixture()
    mocks.plan.mockResolvedValue({ phase: 'bulk', pilot_keys: [unit.key] })
    mocks.render.mockResolvedValue([{ ...f.images[0], page: unit.pages[0] }])
    mocks.audit.mockImplementation(async ({ draft, mapping }) => ({ status: 'audited', groups: draft, mapping, audits: [{ status: 'pass' }], errors: [] }))
    mocks.enrich.mockResolvedValue({ model: f.enrichment.model, supplement: { questions: [{ ...f.enrichment.questions[0], key: unit.questions[0].key }] } })
    const result = await importBookPdf(db.client, { ...job, payload: { bookProfile: 'jugis-two-column-v1', bookSource: BOOK_PDFIUM_SOURCE } }, pdfBytes)
    if (ambiguous) {
      expect(result).toMatchObject({ auto_published: false, verification_unresolved: true, book_failures: [{ unit_key: unit.key,
        labels: [unit.questions[0].label], reasons: [expect.stringContaining('원문 선지 번호가 중복')] }] })
      expect(db.rows[0].verification.models).toEqual([])
      expect(mocks.plan).not.toHaveBeenCalled()
      expect(mocks.audit).not.toHaveBeenCalled()
      expect(mocks.enrich).not.toHaveBeenCalled()
      expect(mocks.publish).not.toHaveBeenCalled()
    } else {
      expect(result).toMatchObject({ auto_published: true, exam_id: 'bank' })
      expect(db.rows[0].verification.printed_choice_correction).toMatchObject({ from: '③', to: '④', answer })
      expect(db.rows[0].extraction?.questions[0].answer).toBe(answer)
      expect(db.rows[0].extraction?.questions[0].solution).toContain('secure를 insecure로')
      expect(mocks.publish).toHaveBeenCalledOnce()
    }
  })
  it('resumes only explicitly selected failed units and leaves successful and unselected units untouched', async () => {
    const db = database('processing', true), second = { ...manifest.units[0], key: 'unit-2', order: 2 }, third = { ...manifest.units[0], key: 'unit-3', order: 3 }
    const failed = (unit: typeof second): BookDraftUnit => ({ ...draft(), unit_key: unit.key, manifest: unit, verified_version: null,
      verification: { ...verification(), status: 'unresolved' as const, source_hash: bookSourceFingerprint(unit),
        failure: { policy: BOOK_FAILURE_POLICY, stage: 'enrichment' as const, attempt_id: null }, issues: ['보완 오류'] } })
    db.rows.push(failed(second), failed(third))
    const before = JSON.stringify([db.rows[0], db.rows[2]])
    mocks.inventory.mockReturnValue({ ...manifest, units: [manifest.units[0], second, third] })
    const attempt = '11111111-1111-4111-8111-111111111111'
    const resumedJob = { ...job, payload: { bookFailureResume: { id: attempt, units: [{ unit_key: second.key, stage: 'enrichment', source_hash: bookSourceFingerprint(second) }] } } }
    const original = mocks.verify.getMockImplementation()!
    mocks.verify.mockImplementation(async input => { expect(getPdfWorkerContext()?.bookResume).toEqual({ id: attempt, stage: 'enrichment' }); return original(input) })
    const result = await withPdfWorkerContext({ signal: new AbortController().signal, concurrency: 1, execute: fn => fn(), stage: async () => {}, read: async () => null, write: async () => {} },
      () => importBookPdf(db.client, resumedJob, pdfBytes))
    expect(mocks.verify).toHaveBeenCalledOnce(); expect(mocks.verify.mock.calls[0][0].unit.key).toBe('unit-2')
    expect(JSON.stringify([db.rows[0], db.rows[2]])).toBe(before)
    expect(result).toMatchObject({ auto_published: false, manual_resume_only: true, book_failures: [{ unit_key: 'unit-3' }] })
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('stops after the representative window and does not publish or recursively process the rest',async()=>{
    const db=database(), rpc=db.client.rpc.bind(db.client), other={...manifest.units[0],key:'unit-2',order:2}
    mocks.inventory.mockReturnValue({...manifest,units:[manifest.units[0],other]})
    mocks.prepare.mockResolvedValue({sources:new Map(),plan:{}})
    mocks.plan.mockResolvedValue({phase:'pilot',pilot_keys:[manifest.units[0].key]})
    db.client.rpc=vi.fn(async(name,args)=>name==='book_pdf_profile_pause'?{data:{ready:true,review:{completed_units:1}},error:null}:rpc(name,args)) as unknown as typeof db.client.rpc
    const result=await importBookPdf(db.client,{...job,payload:{bookProfile:'jugis-two-column-v1'}},pdfBytes)
    expect(result).toMatchObject({pilot_review_required:true,pilot_review_approved:false,auto_published:false})
    expect(mocks.verify).toHaveBeenCalledOnce();expect(mocks.verify.mock.calls[0][0].unit.key).toBe(manifest.units[0].key)
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('records a deterministic hold outside the pilot window without treating it as a failed representative', async () => {
    const db = database(), rpc = db.client.rpc.bind(db.client), originalUnit = manifest.units[0]
    const { unit: held, pages } = printedChoiceFixture(true)
    held.key = 'unit-2'; held.order = 2
    pages[0].lines.find(line => line.text === '[해설]')!.text = '[근거 없음]'
    const reason = '원문 선지 번호가 중복되어 보류합니다.'
    mocks.inventory.mockReturnValue({ ...manifest, units: [originalUnit, held], question_count: 2 })
    mocks.prepare.mockResolvedValue({ sources: new Map([[held.key, { pages, mapping: null, reasons: [reason], sourceHold: reason }]]), plan: {} })
    mocks.plan.mockResolvedValue({ phase: 'pilot', pilot_keys: [originalUnit.key] })
    const native = await vi.importActual<typeof import('@/lib/book-pdf/native-pipeline')>('@/lib/book-pdf/native-pipeline')
    const original = mocks.verify.getMockImplementation()!
    mocks.verify.mockImplementation(input => input.unit.key === held.key ? native.processNativeBookUnit(input) : original(input))
    db.client.rpc = vi.fn(async (name, args) => name === 'book_pdf_profile_pause' ? { data: { ready: true, review: {} }, error: null } : rpc(name, args)) as unknown as typeof db.client.rpc
    const result = await importBookPdf(db.client, { ...job, payload: { bookProfile: 'jugis-two-column-v1', bookSource: BOOK_PDFIUM_SOURCE } }, pdfBytes)
    expect(result).toMatchObject({ pilot_review_required: true, auto_published: false, book_failures: [{ unit_key: held.key, reasons: [reason] }] })
    expect(db.rows[0].verification.status).toBe('passed')
    expect(db.rows[1].verification.status).toBe('unresolved')
    expect(mocks.publish).not.toHaveBeenCalled()
    expect(mocks.audit).not.toHaveBeenCalled()
  })
  it('excludes an already registered volume before reading or mutating anything',async()=>{
    const db=database()
    await expect(importBookPdf(db.client,{...job,kind:'bank_book',payload:{recoveryExcluded:true}},pdfBytes)).rejects.toThrow('재처리 대상에서 제외')
    expect(db.calls).toHaveLength(0);expect(mocks.read).not.toHaveBeenCalled();expect(mocks.verify).not.toHaveBeenCalled()
  })
  it('defers native PDF preparation after the batch window fills',async()=>{
    const db=database()
    const result=await withPdfWorkerContext({signal:new AbortController().signal,concurrency:1,execute:fn=>fn(),
      read:async()=>null,write:async()=>{},stage:async()=>{},canPrepareUnit:()=>false},()=>importBookPdf(db.client,job,pdfBytes))
    expect(result).toMatchObject({batch_waiting:true})
    expect(mocks.slice).not.toHaveBeenCalled();expect(mocks.verify).not.toHaveBeenCalled();expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('can inspect exhausted candidates in explicit cache-only recovery without resetting the normal repair policy', async () => {
    const db = database('processing', true), f = nativeFixture()
    db.rows[0].verification = { ...f.proof, status: 'unresolved', exhausted: true, recovery_revision: NATIVE_RECOVERY_REVISION,
      source_hash: bookSourceFingerprint(db.rows[0].manifest), extraction_hash: bookFingerprint(db.rows[0].extraction) }
    db.rows[0].verified_version = null
    await withPdfWorkerContext({ cacheOnly: true, signal: new AbortController().signal, concurrency: 1, execute: (fn) => fn(),
      read: async () => null, write: async () => {}, stage: async () => {} }, () => importBookPdf(db.client, job, pdfBytes))
    expect(mocks.verify).toHaveBeenCalledOnce()
    expect(mocks.warm).not.toHaveBeenCalled()
  })
  it('rechecks a legacy metadata-only hold and proceeds with the same document', async () => {
    const db=database('review')
    db.doc.book_code='suteuk_english'
    db.doc.manifest={...db.doc.manifest!,printed_years:[2023],classification_error:'선택한 2027학년도와 PDF에 인쇄된 2023학년도가 다릅니다.'}
    mocks.inventory.mockReturnValue({...manifest,printed_years:[],metadata_revision:2})
    expect(await importBookPdf(db.client,job,pdfBytes)).toMatchObject({document_id:job.target_id,auto_published:true})
    expect(mocks.read).toHaveBeenCalledOnce()
    expect(mocks.verify).toHaveBeenCalledOnce()
    expect(db.doc.academic_year).toBe(2027)
    expect(db.doc.manifest?.classification_error).toBeUndefined()
  })
  it('does not endlessly reopen a current-policy metadata hold', async () => {
    const db=database('review')
    db.doc.manifest={...db.doc.manifest!,metadata_revision:2,classification_error:'실제 표지 학년도 불일치'}
    expect(await importBookPdf(db.client,job,pdfBytes)).toMatchObject({verification_unresolved:true})
    expect(mocks.read).not.toHaveBeenCalled()
    expect(mocks.verify).not.toHaveBeenCalled()
  })
  it('holds a selected book that disagrees with its printed source before paid mapping', async () => {
    const { client, doc } = database()
    doc.book_code = 'suwan_english'
    expect(await importBookPdf(client, job, pdfBytes)).toMatchObject({ metadata_conflict: true, verification_unresolved: true })
    expect(mocks.read).toHaveBeenCalledOnce(); expect(mocks.verify).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled()
  })
  it.each([
    ['suteuk_reading','upper','chapter'], ['suteuk_reading','lower','mini_test'],
    ['suwan_english','type','type'], ['suwan_english','practical','practical'],
  ] as const)('keeps source audit, supplement and publication for %s %s', async (code,volume,kind) => {
    const { client,doc,calls } = database()
    doc.book_code=code; doc.volume=volume
    const local=structuredClone(manifest);local.units[0].questions[0].source_kind=kind
    mocks.inventory.mockReturnValue(local)
    expect(await importBookPdf(client, job, pdfBytes)).toMatchObject({auto_published:true})
    expect(mocks.verify).toHaveBeenCalledOnce()
    expect(calls[0].args.p_verification).toMatchObject({status:'passed',protocol:2})
    expect(calls[0].args.p_enrichment).toMatchObject({status:'complete'})
    expect(mocks.warm).not.toHaveBeenCalled()
  })
  it('holds a selected academic-year conflict before mapping and preserves the selected metadata', async () => {
    const { client, doc, rows } = database()
    doc.book_code = 'suteuk_english'; doc.academic_year = 2026
    mocks.inventory.mockReturnValue({ ...manifest, printed_years: [2027] })
    expect(await importBookPdf(client, job, pdfBytes)).toMatchObject({ metadata_conflict: true, verification_unresolved: true })
    expect(doc.academic_year).toBe(2026); expect(rows).toHaveLength(0)
    expect(mocks.verify).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('collects all pending units without moving the document to review or publishing partial work', async () => {
    mocks.inventory.mockReturnValue({ ...manifest, units: [manifest.units[0], { ...manifest.units[0], key: 'unit-2', order: 2 }] })
    mocks.verify.mockRejectedValue(new BookBatchPending())
    const { client, doc, calls } = database()
    expect(await importBookPdf(client, job, pdfBytes)).toMatchObject({ batch_waiting: true })
    expect(mocks.verify).toHaveBeenCalledTimes(2)
    expect(doc.status).toBe('processing')
    expect(calls).toHaveLength(0)
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('uses the native unit pipeline without warmup, stores source/supplement and publishes automatically', async () => {
    const { client, calls, doc } = database()
    expect(await importBookPdf(client, job, pdfBytes)).toMatchObject({ auto_published: true, exam_id: 'bank' })
    expect(mocks.warm).not.toHaveBeenCalled()
    expect(mocks.verify).toHaveBeenCalledTimes(1)
    expect(calls[0].args.p_verification).toMatchObject({ status: 'passed' })
    expect(calls[0].args.p_enrichment).toMatchObject({ status: 'complete' })
    expect(mocks.slice).toHaveBeenCalledWith(pdfBytes, manifest.units[0].pages)
    expect(mocks.verify.mock.calls[0][0]).not.toHaveProperty('chapterFile')
    expect(mocks.publish).toHaveBeenCalledTimes(1)
    expect(doc.metadata_reviewed).toBe(true)
    expect(doc.academic_year).toBe(2027)
  })
  it('does not warm or send an entire chapter even when units share a chapter', async () => {
    mocks.inventory.mockReturnValue({ ...manifest, units: [manifest.units[0], { ...manifest.units[0], key: 'unit-2', order: 2 }] })
    mocks.verify.mockRejectedValue(new Error('unit failure'))
    const result = await importBookPdf(database().client, job, pdfBytes)
    expect(result).toMatchObject({ manual_resume_only: true, book_failures: [
      { unit_key: manifest.units[0].key, stage: 'preparation', reasons: ['unit failure'] },
      { unit_key: 'unit-2', stage: 'preparation', reasons: ['unit failure'] },
    ] })
    expect(mocks.warm).not.toHaveBeenCalled()
    expect(mocks.verify).toHaveBeenCalledTimes(2)
  })
  it('retains unresolved diagnostics instead of registering an incomplete book', async () => {
    mocks.verify.mockResolvedValue({ extraction, validation: draft().validation, verification: { ...verification(), status: 'unresolved', attempts: 3, issues: ['不一致'] } })
    expect(await importBookPdf(database().client, job, pdfBytes)).toMatchObject({ auto_published: false, unresolved_units: ['unit-1'] })
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('refreshes a failed inventory without modifying the old checkpoint or repeating a failed scan', async () => {
    const db = database('review')
    const errors = ['1쪽: 지원하지 않거나 읽지 못한 교재 문항 표기가 있습니다.']
    db.doc.manifest = { ...manifest, errors }
    const oldKey = bookFingerprint({ inventory: 2, profile: 'jugis-two-column-v1', pdfHash: db.doc.source_sha256 })
    const saved = new Map<string, unknown>([[oldKey, structuredClone(db.doc.manifest)]])
    const run = () => withPdfWorkerContext({ signal: new AbortController().signal, concurrency: 1, execute: fn => fn(),
      read: async <T,>(key: string) => (saved.get(key) ?? null) as T | null,
      write: async (key, value) => { saved.set(key, value) }, stage: async () => {} },
    () => importBookPdf(db.client, { ...job, payload: { bookProfile: 'jugis-two-column-v1' } }, pdfBytes))
    mocks.inventory.mockReturnValue({ ...manifest, errors })
    expect(await run()).toMatchObject({ inventory_revision: BOOK_INVENTORY_REVISION, inventory_errors: errors })
    expect(saved.size).toBe(2)
    expect(saved.get(oldKey)).toEqual({ ...manifest, errors })
    expect(await run()).toMatchObject({ inventory_revision: BOOK_INVENTORY_REVISION, inventory_errors: errors })
    expect(mocks.read).toHaveBeenCalledOnce()
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.prepare).not.toHaveBeenCalled()
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('rechecks an old single-volume heading before the normal verification step only with no staged units', async () => {
    const errors = ['1쪽: 지원하지 않거나 읽지 못한 교재 문항 표기가 있습니다.']
    const staged = database('review', true)
    staged.doc.manifest = { ...manifest, errors }
    expect(await importBookPdf(staged.client, job, pdfBytes)).toMatchObject({ verification_unresolved: true })
    expect(mocks.read).not.toHaveBeenCalled()
    const empty = database('review')
    empty.doc.manifest = { ...manifest, errors }
    expect(await importBookPdf(empty.client, job, pdfBytes)).toMatchObject({ auto_published: true })
    expect(mocks.read).toHaveBeenCalledOnce()
    expect(mocks.verify).toHaveBeenCalledOnce()
  })
  it('does not make paid calls for unsupported source boundaries', async () => {
    mocks.inventory.mockReturnValue({ ...manifest, errors: ['경계 불명'] })
    expect(await importBookPdf(database().client, job, pdfBytes)).toMatchObject({ inventory_errors: ['경계 불명'] })
    expect(mocks.verify).not.toHaveBeenCalled()
  })
  it('resumes after a crash before publication using persisted proofs', async () => {
    expect(await importBookPdf(database('review', true).client, job, pdfBytes)).toMatchObject({ auto_published: true })
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.warm).not.toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalled()
  })
  it('skips verified units after worker retry without repeating extraction', async () => {
    await importBookPdf(database('processing', true).client, job, pdfBytes)
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.publish).toHaveBeenCalled()
  })
  it('propagates lease loss without publishing', async () => {
    await expect(importBookPdf(database('processing', false, true).client, job, pdfBytes)).rejects.toThrow('lease lost')
    expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('does not reset a completed quality-repair budget after another unit caused a worker restart', async () => {
    const db = database('processing', true)
    db.rows[0].verification = { ...verification(), status: 'unresolved', attempts: 3, issues: ['still different'] }
    db.rows[0].verified_version = null
    expect(await importBookPdf(db.client, job, pdfBytes)).toMatchObject({ verification_unresolved: true, auto_published: false })
    expect(mocks.verify).not.toHaveBeenCalled()
    expect(mocks.warm).not.toHaveBeenCalled()
  })
  it('does not repeat exhausted native-image quality recovery after a platform retry', async () => {
    const db = database('processing', true), f = nativeFixture()
    db.rows[0].verification = { ...f.proof, recovery_revision: NATIVE_RECOVERY_REVISION, source_hash: bookSourceFingerprint(db.rows[0].manifest), status: 'unresolved', exhausted: true,
      extraction_hash: bookFingerprint(db.rows[0].extraction), issues: ['unreadable'] }
    db.rows[0].verified_version = null
    expect(await importBookPdf(db.client, job, pdfBytes)).toMatchObject({ verification_unresolved: true })
    expect(mocks.verify).not.toHaveBeenCalled(); expect(mocks.publish).not.toHaveBeenCalled()
  })
  it('reopens a previous policy hold and reuses accepted source on a new recovery revision', async () => {
    const db = database('review', true), f = nativeFixture()
    db.rows[0].verification = { ...f.proof, status: 'unresolved', exhausted: true, recovery_revision: NATIVE_RECOVERY_REVISION - 1,
      source_hash: bookSourceFingerprint(db.rows[0].manifest), extraction_hash: bookFingerprint(db.rows[0].extraction) }
    db.rows[0].verified_version = null
    expect(await importBookPdf(db.client, job, pdfBytes)).toMatchObject({ auto_published: true })
    expect(mocks.verify).toHaveBeenCalledTimes(1)
    expect(mocks.publish).toHaveBeenCalledTimes(1)
  })
  it('does not reopen a same-policy quality hold in review', async () => {
    const db = database('review', true), f = nativeFixture()
    db.rows[0].verification = { ...f.proof, status: 'unresolved', exhausted: true, recovery_revision: NATIVE_RECOVERY_REVISION }
    db.rows[0].verified_version = null
    expect(await importBookPdf(db.client, job, pdfBytes)).toMatchObject({ verification_unresolved: true, recovery_revision: NATIVE_RECOVERY_REVISION })
    expect(mocks.verify).not.toHaveBeenCalled()
  })
})
