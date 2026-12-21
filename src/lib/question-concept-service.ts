import { createHash, randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { QUESTION_CONCEPTS, QUESTION_CONCEPT_VERSION, gateQuestionConcept, type QuestionConceptSource } from './question-concepts'
import type { assessQuestionConcepts } from './llm/question-concepts'
import { getPdfWorkerContext } from './pdf-import/context'

export type ConceptQuestionRow = {
  id: string; week_id: string; question_number: number; exam_type: string | null; question_style: string | null; sub_label: string | null
  question_text: string | null; question_stem?: string | null; passage?: string | null; choices?: string[] | null
  correct_answer: number | null; correct_answer_text: string | null; needs_source_image?: boolean | null
  source_page?: number | null; is_void?: boolean; all_correct?: boolean; extra_correct_answers?: number[] | null
  concept_analysis?: unknown
}
type StoredConceptAnalysis = {
  version: string; input_hash: string; candidate: unknown; verification: unknown
  status: 'accepted' | 'fallback'; reason: string; generated_at: string
  models: { candidate: string; verification: string | null } | null
  attempts?: number; retry_after?: string
}
type ConceptClaim = { status: 'processing'; version: string; input_hash: string; claim_id: string; owner: string | null; lease_until: number }
function processing(value: unknown): ConceptClaim | null {
  if (!value || typeof value !== 'object') return null
  const claim = value as Partial<ConceptClaim>
  return claim.status === 'processing' && typeof claim.claim_id === 'string' && typeof claim.lease_until === 'number'
    ? claim as ConceptClaim : null
}

const QUESTION_FIELDS = 'id,week_id,question_number,exam_type,question_style,sub_label,question_text,question_stem,passage,choices,correct_answer,correct_answer_text,needs_source_image,source_page,is_void,all_correct,extra_correct_answers,concept_analysis'

export function conceptSource(row: ConceptQuestionRow, siblingCount: number): QuestionConceptSource {
  return { question_text: row.question_text, question_stem: row.question_stem ?? null, passage: row.passage ?? null,
    choices: row.choices ?? null, question_style: row.question_style ?? '', sub_label: row.sub_label,
    sibling_count: siblingCount, correct_answer: row.correct_answer, correct_answer_text: row.correct_answer_text,
    needs_source_image: row.needs_source_image === true }
}

export function conceptInputHash(row: ConceptQuestionRow, siblingCount: number): string {
  return createHash('sha256').update(JSON.stringify({ version: QUESTION_CONCEPT_VERSION,
    week_id: row.week_id, question_number: row.question_number, exam_type: row.exam_type,
    source: conceptSource(row, siblingCount), is_void: row.is_void === true, all_correct: row.all_correct === true,
    extra_correct_answers: row.extra_correct_answers ?? [], source_page: row.source_page ?? null })).digest('hex')
}

function stored(value: unknown): StoredConceptAnalysis | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const row = value as Partial<StoredConceptAnalysis>
  return row.version === QUESTION_CONCEPT_VERSION && typeof row.input_hash === 'string'
    && (row.status === 'accepted' || row.status === 'fallback') ? row as StoredConceptAnalysis : null
}

function blocked(row: ConceptQuestionRow, siblings: number) {
  return row.exam_type !== 'reading' || row.is_void || row.all_correct || !!row.extra_correct_answers?.length || siblings !== 1 || !!row.sub_label
    || !['objective', 'ox'].includes(row.question_style ?? '') || row.needs_source_image
    || !row.question_text?.trim()
}

export function readConceptReview(row: ConceptQuestionRow, siblingCount: number) {
  const analysis = stored(row.concept_analysis)
  if (blocked(row, siblingCount) || !analysis || analysis.status !== 'accepted'
    || analysis.input_hash !== conceptInputHash(row, siblingCount)) return null
  const decision = gateQuestionConcept(conceptSource(row, siblingCount), analysis.candidate, analysis.verification)
  if (decision.status !== 'accepted' || !decision.concept_id) return null
  const concept = QUESTION_CONCEPTS[decision.concept_id]
  return { concept_id: decision.concept_id, label: concept.label, review_steps: concept.review_steps }
}

export type ConceptDrainResult = { processed: number; accepted: number; remaining: number; available: boolean }

async function loadWeekConceptQuestions(client: SupabaseClient, weekId: string): Promise<ConceptQuestionRow[] | null> {
  const rows: ConceptQuestionRow[] = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('exam_question').select(QUESTION_FIELDS)
      .eq('week_id', weekId).eq('exam_type', 'reading').order('question_number').order('id').range(offset, offset + 999)
    if (error) {
      if (['42703', 'PGRST204'].includes(error.code) || error.message?.includes('concept_analysis')) {
        return null
      }
      throw new Error('문항 분석 데이터를 읽지 못했습니다.')
    }
    rows.push(...(data ?? []) as unknown as ConceptQuestionRow[])
    if ((data?.length ?? 0) < 1000) break
  }
  return rows
}

function questionCounts(rows: ConceptQuestionRow[]) {
  const counts = new Map<number, number>()
  for (const row of rows) counts.set(row.question_number, (counts.get(row.question_number) ?? 0) + 1)
  return counts
}

/** Each bounded call can run after a legacy import; workers drain it before finishing. Never changes scores/tags. */
export async function drainWeekQuestionConcepts(client: SupabaseClient, weekId: string, limit = 4): Promise<ConceptDrainResult> {
  const rows = await loadWeekConceptQuestions(client, weekId)
  if (!rows) return { processed: 0, accepted: 0, remaining: 0, available: false }
  const owner = getPdfWorkerContext() ? process.env.PDF_IMPORT_JOB_ID ?? null : null
  const counts = questionCounts(rows)
  const pending = rows.filter(row => {
    const claim = processing(row.concept_analysis)
    if (claim && claim.lease_until > Date.now() && !(owner && claim.owner === owner)
      && claim.input_hash === conceptInputHash(row, counts.get(row.question_number)!)) return false
    const previous = stored(row.concept_analysis)
    if (previous?.input_hash !== conceptInputHash(row, counts.get(row.question_number)!)) return true
    // Retry on a later import/drain, not on report views. There is no periodic background scheduler.
    return previous.reason === 'analysis_unavailable' && (previous.attempts ?? 1) < 3
      && !!previous.retry_after && Date.parse(previous.retry_after) <= Date.now()
  })
  const selected = pending.slice(0, Math.max(1, Math.min(limit, 4)))
  const batch: ConceptQuestionRow[] = []
  const claims = new Map<string, string>()
  for (const row of selected) {
    const claim: ConceptClaim = { status: 'processing', version: QUESTION_CONCEPT_VERSION,
      input_hash: conceptInputHash(row, counts.get(row.question_number)!), claim_id: randomUUID(), owner, lease_until: Date.now() + 10 * 60_000 }
    let query = client.from('exam_question').update({ concept_analysis: claim }).eq('id', row.id).eq('week_id', weekId)
    const previousClaim = processing(row.concept_analysis)
    const previous = stored(row.concept_analysis)
    if (previousClaim) query = query.eq('concept_analysis->>claim_id', previousClaim.claim_id)
    else if (previous && typeof previous.generated_at === 'string') {
      query = query.eq('concept_analysis->>status', previous.status).eq('concept_analysis->>input_hash', previous.input_hash)
        .eq('concept_analysis->>generated_at', previous.generated_at)
    } else if (row.concept_analysis == null) query = query.is('concept_analysis', null)
    else query = query.eq('concept_analysis', JSON.stringify(row.concept_analysis))
    const { data: claimed, error: claimError } = await query.select('id').maybeSingle()
    if (claimError) throw new Error('문항 분석 작업을 시작하지 못했습니다.')
    if (claimed) { batch.push(row); claims.set(row.id, claim.claim_id) }
  }
  const eligible = batch.filter(row => !blocked(row, counts.get(row.question_number)!))
  let assessments: Awaited<ReturnType<typeof assessQuestionConcepts>> = []
  let models: { candidate: string; verification: string } | null = null
  let failed = false
  if (eligible.length) {
    try {
      // Report reads must work even when this host has no LLM credentials.
      const llm = await import('./llm/question-concepts')
      models = llm.QUESTION_CONCEPT_MODELS
      assessments = await llm.assessQuestionConcepts(eligible.map(row => conceptSource(row, counts.get(row.question_number)!)))
      if (assessments.length !== eligible.length || assessments.some(pair => !pair?.candidate || !('verification' in pair))) {
        throw new Error('세부 개념 분석 결과가 누락되었습니다.')
      }
    }
    catch {
      // An interrupted worker must stop, not persist a transient cancellation as a final classification.
      getPdfWorkerContext()?.signal.throwIfAborted()
      // Completeness checks can fail after assignment. Never publish the valid-looking
      // prefix of a malformed batch as an accepted result.
      assessments = []
      models = null
      failed = true
      console.warn('[question-concepts] 자동 분석을 완료하지 못해 기존 유형 안내를 유지합니다.')
    }
  }
  // No DB triggers: re-read the source and siblings after the slow model call.
  // Read-time hash checks remain necessary for edits that happen after this snapshot.
  const currentRows = batch.length ? await loadWeekConceptQuestions(client, weekId) : rows
  if (!currentRows) return { processed: batch.length, accepted: 0, remaining: 0, available: false }
  const currentById = new Map(currentRows.map(row => [row.id, row]))
  const currentCounts = questionCounts(currentRows)
  let accepted = 0
  for (const row of batch) {
    getPdfWorkerContext()?.signal.throwIfAborted()
    const inputHash = conceptInputHash(row, counts.get(row.question_number)!)
    const current = currentById.get(row.id)
    if (!current || conceptInputHash(current, currentCounts.get(current.question_number)!) !== inputHash) {
      // Only release this request's claim, including a question moved to another week/type.
      const { error } = await client.from('exam_question').update({ concept_analysis: null })
        .eq('id', row.id).eq('concept_analysis->>claim_id', claims.get(row.id)!)
      if (error) throw new Error('변경된 문항의 분석 작업을 해제하지 못했습니다.')
      continue
    }
    const idx = eligible.findIndex(item => item.id === row.id)
    const pair = idx >= 0 ? assessments[idx] : null
    const decision = gateQuestionConcept(conceptSource(row, counts.get(row.question_number)!), pair?.candidate ?? null, pair?.verification ?? null)
    const previous = stored(row.concept_analysis)
    const analysis: StoredConceptAnalysis = {
      version: QUESTION_CONCEPT_VERSION, input_hash: inputHash,
      candidate: pair?.candidate ?? null, verification: pair?.verification ?? null,
      status: decision.status, reason: blocked(row, counts.get(row.question_number)!) ? 'unsupported_scoring_unit' : failed ? 'analysis_unavailable' : decision.reason,
      generated_at: new Date().toISOString(), models: pair && models ? { candidate: models.candidate, verification: pair.verification ? models.verification : null } : null,
      attempts: previous?.input_hash === inputHash ? (previous.attempts ?? 0) + 1 : 1,
      ...(failed && idx >= 0 ? { retry_after: new Date(Date.now() + 15 * 60_000).toISOString() } : {}),
    }
    const { data: saved, error: saveError } = await client.from('exam_question').update({ concept_analysis: analysis })
      .eq('id', row.id).eq('week_id', weekId).eq('concept_analysis->>claim_id', claims.get(row.id)!).select('id').maybeSingle()
    if (saveError) throw new Error('문항 분석 결과를 저장하지 못했습니다.')
    if (saved && analysis.status === 'accepted') accepted++
  }
  return { processed: batch.length, accepted, remaining: pending.length - selected.length, available: true }
}

/** Optional enrichment: missing migration must not break the existing shared report. */
export async function loadConceptReviews(client: SupabaseClient, questionIds: string[]) {
  const reviews = new Map<string, NonNullable<ReturnType<typeof readConceptReview>>>()
  const rows: ConceptQuestionRow[] = []
  for (let offset = 0; offset < questionIds.length; offset += 300) {
    const { data, error } = await client.from('exam_question').select(QUESTION_FIELDS).in('id', questionIds.slice(offset, offset + 300))
    if (error) return reviews
    rows.push(...(data ?? []) as unknown as ConceptQuestionRow[])
  }
  const accepted = rows.filter(row => stored(row.concept_analysis)?.status === 'accepted')
  if (!accepted.length) return reviews
  const weekIds = [...new Set(accepted.map(row => row.week_id))]
  const groups = new Map<string, number>()
  // Check current siblings too: a new sibling may have been inserted while the model was running.
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await client.from('exam_question').select('week_id,question_number')
      .in('week_id', weekIds).eq('exam_type', 'reading').order('id').range(offset, offset + 999)
    if (error) return reviews
    for (const row of data ?? []) {
      const key = `${row.week_id}|${row.question_number}`
      groups.set(key, (groups.get(key) ?? 0) + 1)
    }
    if ((data?.length ?? 0) < 1000) break
  }
  for (const row of accepted) {
    const review = readConceptReview(row, groups.get(`${row.week_id}|${row.question_number}`) ?? 0)
    if (review) reviews.set(row.id, review)
  }
  return reviews
}
