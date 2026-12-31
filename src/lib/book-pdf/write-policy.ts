import type { SupabaseClient } from '@supabase/supabase-js'
import { BOOK_PROFILE_VERSION } from './profiles'
import type { BookDraftUnit } from './types'
import { PdfBatchServiceFailure } from '../pdf-import/batch-policy'

export function validateProfilePlan(plan: {
  version?: string; pilot_keys?: string[]; snapshot_hash?: string; unit_count?: number
}) {
  if (plan.version !== BOOK_PROFILE_VERSION || !/^[a-f0-9]{64}$/.test(plan.snapshot_hash ?? '')
    || !Array.isArray(plan.pilot_keys) || plan.pilot_keys.length < 1 || plan.pilot_keys.length > 6
    || !Number.isSafeInteger(plan.unit_count) || !plan.unit_count || plan.unit_count < 1) {
    throw new PdfBatchServiceFailure('교재 사전 검사 계획이 올바르지 않습니다.')
  }
  return plan.unit_count
}

export function stageComplete(unit: {verification: {status: string}; validation: {errors: unknown[]}} | null, key: string | null) {
  if ((unit === null) !== (key === null)) throw new Error('지문 단계와 식별 정보가 일치하지 않습니다.')
  if (unit?.verification.status === 'passed' && unit.validation.errors?.length !== 0) {
    throw new Error('검증 오류가 남은 지문은 확정할 수 없습니다.')
  }
  return unit === null
}

// Preserve manifest order and the original text. SQL still locks each source and
// checks revision, proof, source key, answer and counts before any rows are visible.
export function publicationText(units: BookDraftUnit[]) {
  return units.flatMap(unit => unit.manifest.questions.map(ref => {
    const q = unit.extraction?.questions.find(item => item.key === ref.key)
    if (!q || q.answer !== ref.printed_answer) throw new Error('원문 문항·정답 대응 오류')
    const extra = unit.verification.protocol === 2
      ? unit.enrichment?.questions.find(item => item.key === ref.key) : undefined
    const solution = [q.solution, extra?.solution == null ? null : '[AI 보완 풀이]\n' + extra.solution]
    const vocabulary = [unit.extraction?.vocabulary, extra?.vocabulary ? '[AI 보완 어휘]\n' + extra.vocabulary : null]
    return { unit: unit.unit_key, key: ref.key, answer: '①②③④⑤'[q.answer-1],
      solution: solution.filter(s => s != null).join('\n\n'),
      vocabulary: vocabulary.filter(s => s != null).join('\n') }
  }))
}

type Quality = Record<string, {failed?: boolean; repair?: boolean}>
type Signal = 'mapped' | 'repair' | 'failed' | 'passed'
export function qualityStop(previous: Quality, key: string, signal: Signal) {
  if (!/^unit-[0-9]+$/.test(key)) throw new Error('invalid quality signal')
  const units = Object.values({ ...previous, [key]: { ...previous[key], [signal]: true } })
  if (units.length < 10) return null
  if (units.filter(u => u.failed).length * 10 >= units.length * 3) return 'quality_failure_rate'
  if (units.filter(u => u.repair).length * 10 >= units.length * 4) return 'quality_repair_rate'
  return null
}

export function qualityWriter(db: SupabaseClient, document: string, job: string, token: string) {
  // Parallel units share one writer. A competing commit requires a fresh snapshot.
  let pending = Promise.resolve()
  return (unit: string, signal: Signal) => {
    pending = pending.then(async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const row = await db.from('book_pdf_cost_control').select('quality').eq('document_id', document).maybeSingle()
        if (row.error) break
        const expected = row.data?.quality ?? {}
        const result = await db.rpc('book_pdf_cost_quality', { p_job: job, p_token: token, p_unit: unit,
          p_status: signal, p_expected: expected, p_reason: qualityStop(expected, unit, signal) })
        if (result.error || result.data == null) break
        if (result.data === true) return
      }
      throw new PdfBatchServiceFailure('교재 이상률 기록 실패로 새 접수를 중지했습니다. 비용 관리 SQL을 확인해주세요.')
    })
    return pending
  }
}
