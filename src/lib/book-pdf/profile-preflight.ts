import { validateProfilePlan } from './write-policy'
import { readPilotReview } from './bundle-queries'
import { createCallLimiter, getPdfWorkerContext } from '../pdf-import/context'
import { PdfBatchServiceFailure, PdfBatchStopped, PdfBundleDeferred } from '../pdf-import/batch-policy'
import { bookPageSlice } from './pdf'
import { readLayoutSource } from './layout-source'
import { readPdfiumSource } from './pdfium-source'
import { BOOK_PDFIUM_BOX_SOURCE, BOOK_PDFIUM_SOURCE, type BookSourceMode } from './source-mode'
import { bookPrintedChoiceIssue } from './profile-layout'
import { checkBookPrintedChoices } from './printed-choice-repair'
import { bookFingerprint, bookSourceFingerprint } from './proof'
import { BOOK_PROFILE_VERSION, bookUnitProfile, mapBookProfile } from './profiles'
import type { SourceMap, SourcePage } from './source-map'
import type { BookManifest, BookUnitManifest } from './types'
import type { SupabaseClient } from '@supabase/supabase-js'
import { isUuid, type PdfImportJob } from '../pdf-import/types'
import { readPdfRoute } from '../pdf-import/routing'
import { knownSourcePolicy } from './known-source-policy'

export type ProfileSource = { pages: SourcePage[]; mapping: SourceMap | null; reasons: string[]; sourceHold?: string }
export function profileSourceKey(unit: BookUnitManifest, pdfHash: string, sourceMode?: BookSourceMode) {
  return bookFingerprint({ profile: BOOK_PROFILE_VERSION, pdfHash, source: bookSourceFingerprint(unit), ...(sourceMode ? { sourceMode } : {}) })
}
/** Structural representatives, rather than the first few easy pages. */
export function bookPilotKeys(units: BookUnitManifest[], sources: Map<string, ProfileSource>, pdfHash?: string, mappingReview = false) {
  const keys = new Set<string>()
  // Even a short, unfamiliar file must leave work for the approval step.
  const maxKeys = mappingReview ? Math.min(6, units.length - 1) : 6
  const add = (u?: BookUnitManifest) => { if (u && keys.size < maxKeys) keys.add(u.key) }
  // Known regressions must be exercised before consent, even when their pages
  // would otherwise fall outside the structural representative window.
  if (pdfHash) for (const u of units) if (knownSourcePolicy(pdfHash, bookSourceFingerprint(u))) add(u)
  if (mappingReview) {
    const uncertain = units.filter(u => !sources.get(u.key)?.mapping)
    const shape = (u: BookUnitManifest) => [bookUnitProfile(u), u.questions.length, u.pages.length,
      sources.get(u.key)?.reasons[0]].join(':')
    add(uncertain[0])
    add(uncertain.find(u => shape(u) !== shape(uncertain[0])) ?? uncertain.at(-1))
  }
  add(units[0]); add(units.at(-1)); add(units.find(u => u.questions.length > 1))
  add([...units].sort((a,b) => b.pages.length-a.pages.length)[0])
  add(units.find(u => !sources.get(u.key)?.mapping))
  for (const profile of new Set(units.map(bookUnitProfile))) add(units.find(u => bookUnitProfile(u) === profile))
  for (const u of units) { add(u); if (keys.size === maxKeys) break }
  return [...keys]
}
/** Entire-file native preflight is durable and cannot create a model request. */
export async function prepareBookProfiles(bytes: Uint8Array, manifest: BookManifest, pdfHash: string, sourceMode?: BookSourceMode,
  job?: Pick<PdfImportJob, 'kind' | 'payload'>) {
  if (manifest.errors.length || manifest.units.some(u => !bookUnitProfile(u) || !u.pages.length || u.pages.length > 4)) throw new PdfBatchStopped('교재 형식·문항 경계를 확인하지 못했습니다. AI 요청 전에 보류했습니다.')
  const context = getPdfWorkerContext(), sources = new Map<string, ProfileSource>(), limit = createCallLimiter(2)
  await Promise.all(manifest.units.map(unit => limit(async () => {
    const key = profileSourceKey(unit, pdfHash, sourceMode)
    let source = await context?.read<ProfileSource>(key)
    if (!source) {
      const pdf = await bookPageSlice(bytes, unit.pages)
      const slice = new Uint8Array(Buffer.from(pdf, 'base64'))
      const pages = sourceMode ? await readPdfiumSource(slice, unit.pages, context?.signal, sourceMode) : await readLayoutSource(slice, unit.pages)
      const choiceCheck = sourceMode === BOOK_PDFIUM_SOURCE ? checkBookPrintedChoices(pages, unit) : null
      const sourceHold = choiceCheck?.status === 'hold' ? choiceCheck.reason
        : sourceMode === BOOK_PDFIUM_BOX_SOURCE ? bookPrintedChoiceIssue(pages, unit) : null
      if (sourceHold) source = { pages, mapping: null, reasons: [sourceHold], sourceHold }
      else if (choiceCheck?.status === 'repair') source = { pages, mapping: choiceCheck.mapping, reasons: [] }
      else {
        const result = mapBookProfile(pages, unit, sourceMode)
        source = { pages, mapping: result.mapping, reasons: result.reasons }
      }
      await context?.write(key, source)
    }
    sources.set(unit.key, source)
  })))
  const eligible = manifest.units.filter(u => !sources.get(u.key)?.sourceHold)
  if (!eligible.length) return { sources, plan: null }
  const ambiguous = eligible.filter(u => !sources.get(u.key)?.mapping)
  const mappingReview = ambiguous.length > Math.max(3, Math.ceil(manifest.units.length * .25))
  if (mappingReview) {
    // Jobs without a pinned route retain the exact old stop and plan. Only a
    // registered bundle can enforce both a bounded pilot and separate consent.
    if (job?.kind !== 'bank_book' || !job.payload.llmRoute || job.payload.bookProfile !== BOOK_PROFILE_VERSION || !isUuid(job.payload.bundleId)) {
      throw new PdfBatchStopped(`형식별 코드 연결을 확정하지 못한 지문이 ${ambiguous.length}/${manifest.units.length}개입니다. 범용 AI 전체 전환 없이 보류했습니다.`)
    }
    readPdfRoute(job)
    const refs = manifest.units.flatMap(u => u.questions)
    if (refs.length !== manifest.question_count || new Set(refs.map(q => q.key)).size !== refs.length
      || refs.some(q => !q.key || !Number.isSafeInteger(q.number) || q.number < 1 || !q.printed_answer
        || !Number.isInteger(q.printed_answer) || q.printed_answer < 1 || q.printed_answer > 5)) {
      throw new PdfBatchStopped('문항 식별표기·정답 목록이 불확실해 대표 구간 처리를 보류했습니다.')
    }
  }
  const pilotKeys = bookPilotKeys(eligible, sources, pdfHash, mappingReview)
  if (mappingReview && !ambiguous.some(u => pilotKeys.includes(u.key))) throw new PdfBatchStopped('확인이 필요한 형식을 대표 구간에 포함하지 못했습니다.')
  const plan = { version: BOOK_PROFILE_VERSION, pdf_hash: pdfHash, question_count: manifest.question_count,
    unit_count: manifest.units.length, pilot_keys: pilotKeys, ...(mappingReview ? { mapping_review: true } : {}),
    pilot_labels: Object.fromEntries(pilotKeys.map(key => [key, manifest.units.find(u => u.key === key)!.questions.map(q => q.label)])),
    ambiguous_units: ambiguous.map(u => u.key), snapshot_hash: bookFingerprint(manifest.units.map(u => [u.key, sources.get(u.key)])) }
  return { sources, plan }
}
export async function saveBookProfilePlan(db: SupabaseClient, job: PdfImportJob, plan: Parameters<typeof validateProfilePlan>[0] & { mapping_review?: boolean }) {
  const { data, error } = await db.rpc('book_pdf_profile_plan', { p_job: job.id, p_token: job.lease_token, p_plan: plan, p_unit_count: validateProfilePlan(plan) })
  if (error || !data) throw new PdfBatchServiceFailure('묶음 교재 사전 검사 저장에 실패했습니다. 묶음 등록 SQL을 확인해주세요.')
  if (data.waiting) throw new PdfBundleDeferred()
  if (data.phase === 'pilot_review') throw new PdfBatchStopped('대표 구간 확인 대기 중입니다. 범위 승인 후 별도로 전체 처리를 재개해주세요.')
  if (data.phase === 'held') throw new PdfBatchStopped(data.reason || '교재 준비 구간 검사에서 보류했습니다.')
  if (plan.mapping_review) {
    if ((data.phase !== 'pilot' && data.phase !== 'bulk') || !plan.pilot_keys?.length || !Array.isArray(data.pilot_keys)
      || data.pilot_keys.length !== plan.pilot_keys.length || plan.pilot_keys.some((key, i) => data.pilot_keys[i] !== key)) {
      throw new PdfBatchStopped('대표 구간 범위를 확인하지 못해 새 요청을 중지했습니다.')
    }
    if (data.phase === 'bulk') {
      const { data: info, error: reviewError } = await readPilotReview(db, job.target_id, job.teacher_id)
      if (reviewError || info?.phase !== 'bulk' || info.approved !== true || !info.review?.snapshot || info.review.snapshot !== info.snapshot_current) {
        throw new PdfBatchStopped('대표 구간과 전체 처리 승인 기록을 확인하지 못해 새 요청을 중지했습니다.')
      }
    }
  }
  return data as { phase: 'pilot' | 'bulk'; pilot_keys: string[] }
}
