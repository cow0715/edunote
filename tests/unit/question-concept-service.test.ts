import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { QUESTION_CONCEPT_VERSION } from '@/lib/question-concepts'

const mocks = vi.hoisted(() => ({ assess: vi.fn() }))
vi.mock('@/lib/llm/question-concepts', () => ({ assessQuestionConcepts: mocks.assess,
  QUESTION_CONCEPT_MODELS: { candidate: 'test-parser', verification: 'test-verifier' } }))
import { conceptInputHash, drainWeekQuestionConcepts, loadConceptReviews, readConceptReview, type ConceptQuestionRow } from '@/lib/question-concept-service'

const passage = 'The list of books are on the desk.'
const assessment = { concept_id: 'subject_verb_agreement', scope: 'single_concept', answer_consistent: true,
  target: { field: 'passage', text: 'are' }, evidence: { field: 'passage', text: passage },
  solved_answer: 3, reasoning: '주어 list와 동사 are의 수 일치를 묻는다.' }
const row = (overrides: Partial<ConceptQuestionRow> = {}): ConceptQuestionRow => ({
  id: 'q1', week_id: 'week', question_number: 1, exam_type: 'reading', question_style: 'objective', sub_label: null,
  question_text: '어법상 틀린 부분은?', passage, choices: ['The list', 'of books', 'are', 'on', 'the desk'],
  correct_answer: 3, correct_answer_text: null, ...overrides,
})
function storedRow(overrides: Partial<ConceptQuestionRow> = {}) {
  const question = row(overrides)
  return { ...question, concept_analysis: { version: QUESTION_CONCEPT_VERSION,
    input_hash: conceptInputHash(question, 1), status: 'accepted', candidate: assessment, verification: assessment } }
}

function database(rows: ConceptQuestionRow[], readError: { code: string; message: string } | null = null) {
  const saved: { id: string; value: unknown }[] = []
  return { rows, saved, client: { from: () => {
    let update: { concept_analysis: unknown } | undefined
    let id: string | undefined
    let range: [number, number] | null = null
    const filters: { key: string; value: unknown }[] = []
    const inclusions: { key: keyof ConceptQuestionRow; values: unknown[] }[] = []
    const matches = (item: ConceptQuestionRow) => (!id || item.id === id)
      && inclusions.every(({ key, values }) => values.includes(item[key]))
      && filters.every(({ key, value }) => {
        if (key.startsWith('concept_analysis->>')) return (item.concept_analysis as Record<string, unknown> | null)?.[key.split('->>')[1]] === value
        if (key === 'concept_analysis') return value === null ? item.concept_analysis == null : JSON.stringify(item.concept_analysis) === value
        return item[key as keyof ConceptQuestionRow] === value
      })
    const query = {
      select: () => query, order: () => query, maybeSingle: () => query,
      in: (key: keyof ConceptQuestionRow, values: unknown[]) => { inclusions.push({ key, values }); return query },
      range: (start: number, end: number) => { range = [start, end]; return query },
      is: (key: string, value: unknown) => { filters.push({ key, value }); return query },
      eq: (key: string, value: string) => { if (key === 'id') id = value; else filters.push({ key, value }); return query },
      update: (value: { concept_analysis: unknown }) => { update = value; return query },
      then: (resolve: (value: unknown) => void) => {
        if (update) {
          const question = rows.find(matches)
          if (!question) return Promise.resolve(resolve({ data: null, error: null }))
          question.concept_analysis = update.concept_analysis
          saved.push({ id: id!, value: update.concept_analysis })
          return Promise.resolve(resolve({ data: { id }, error: null }))
        }
        const matchingRows = rows.filter(matches)
        return Promise.resolve(resolve({ data: structuredClone(range ? matchingRows.slice(range[0], range[1] + 1) : matchingRows), error: readError }))
      },
    }
    return query
  } } as unknown as SupabaseClient }
}

beforeEach(() => { vi.clearAllMocks(); mocks.assess.mockResolvedValue([{ candidate: assessment, verification: assessment }]) })

describe('자동 개념 분석 저장과 읽기', () => {
  it('검증된 개념만 공통 복습 안내로 제공하고 raw AI 응답은 공개하지 않는다', () => {
    const review = readConceptReview(storedRow(), 1)
    expect(review?.concept_id).toBe('subject_verb_agreement')
    expect(review?.review_steps.length).toBeGreaterThan(0)
    expect(review).not.toHaveProperty('candidate')
  })
  it('문항·정답·형식·소문항·무효 상태가 달라지면 기존 accepted 결과도 사용하지 않는다', () => {
    for (const change of [{ correct_answer: 2 }, { passage: 'A changed sentence.' }, { sub_label: 'a' },
      { question_style: 'subjective' }, { is_void: true }, { all_correct: true }, { extra_correct_answers: [2] },
      { week_id: 'another-week' }, { question_number: 2 }, { exam_type: 'vocab' }]) {
      expect(readConceptReview({ ...storedRow(), ...change }, 1)).toBeNull()
    }
    expect(readConceptReview(storedRow(), 2)).toBeNull()
    expect(readConceptReview(storedRow({ exam_type: 'vocab' }), 1)).toBeNull()
  })
  it('저장된 accepted 플래그만 믿지 않고 실제 근거를 재검사한다', () => {
    const question = storedRow()
    question.concept_analysis.candidate = { ...assessment, evidence: { field: 'passage', text: 'Invented evidence.' } }
    expect(readConceptReview(question, 1)).toBeNull()
  })
  it('문항별로 한 번 처리하고 같은 내용의 재시도에는 API를 호출하지 않는다', async () => {
    const db = database([row()])
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ processed: 1, accepted: 1, remaining: 0 })
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ processed: 0, accepted: 0 })
    expect(mocks.assess).toHaveBeenCalledTimes(1)
    expect(db.saved.filter(item => (item.value as { status: string }).status === 'accepted')).toHaveLength(1)
  })
  it('같은 번호의 여러 답안과 복합 형식은 AI 호출 없이 넓은 유형으로 돌아간다', async () => {
    const db = database([row(), row({ id: 'q2', sub_label: 'b' }), row({ id: 'q3', question_number: 2, question_style: 'subjective' })])
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ processed: 3, accepted: 0, remaining: 0 })
    expect(mocks.assess).not.toHaveBeenCalled()
    expect(db.rows.every(item => (item.concept_analysis as { status: string }).status === 'fallback')).toBe(true)
  })
  it('API 실패는 자동 보류로 저장하고 점수·유형을 변경하지 않는다', async () => {
    mocks.assess.mockRejectedValueOnce(Error('provider failure'))
    const db = database([row()])
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ processed: 1, accepted: 0 })
    expect(db.saved.at(-1)!.value).toMatchObject({ status: 'fallback', reason: 'analysis_unavailable' })
    expect(db.rows[0].correct_answer).toBe(3)
  })
  it('분석 결과 누락을 영구적인 내용 분류 실패로 저장하지 않는다', async () => {
    mocks.assess.mockResolvedValueOnce([])
    const db = database([row()])
    await drainWeekQuestionConcepts(db.client, 'week')
    expect(db.rows[0].concept_analysis).toMatchObject({ status: 'fallback', reason: 'analysis_unavailable', attempts: 1 })
    expect((db.rows[0].concept_analysis as { retry_after: string }).retry_after).toBeTruthy()
  })
  it.each([
    { result: [{ candidate: assessment, verification: assessment }] },
    { result: [{ candidate: assessment, verification: assessment }, { candidate: null, verification: null }] },
  ])('불완전한 배치의 유효한 앞부분도 승인하지 않고 전체를 재시도 대상으로 남긴다', async ({ result }) => {
    mocks.assess.mockResolvedValueOnce(result)
    const db = database([row(), row({ id: 'q2', question_number: 2 })])
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ processed: 2, accepted: 0 })
    for (const question of db.rows) {
      expect(question.concept_analysis).toMatchObject({ status: 'fallback', reason: 'analysis_unavailable',
        candidate: null, verification: null, models: null, attempts: 1 })
      expect((question.concept_analysis as { retry_after: string }).retry_after).toBeTruthy()
      expect(readConceptReview(question, 1)).toBeNull()
    }
  })
  it('검증 생략된 후보의 실제 탈락 이유를 저장하고 승인하지 않는다', async () => {
    mocks.assess.mockResolvedValueOnce([{ candidate: { ...assessment, solved_answer: 2 }, verification: null }])
    const db = database([row()])
    await drainWeekQuestionConcepts(db.client, 'week')
    expect(db.rows[0].concept_analysis).toMatchObject({ status: 'fallback', reason: 'answer_conflict' })
    expect(readConceptReview(db.rows[0], 1)).toBeNull()
  })
  it('마이그레이션 미적용은 호출 없이 기존 리포트를 유지한다', async () => {
    const db = database([], { code: '42703', message: 'column concept_analysis does not exist' })
    expect(await drainWeekQuestionConcepts(db.client, 'week')).toMatchObject({ available: false, processed: 0 })
    expect((await loadConceptReviews(db.client, ['q1'])).size).toBe(0)
    expect(mocks.assess).not.toHaveBeenCalled()
  })
  it('분류가 끝나기 전에 추가된 같은 번호 문항도 조회 시 재확인한다', async () => {
    const db = database([storedRow(), row({ id: 'q2', sub_label: 'b' })])
    expect((await loadConceptReviews(db.client, ['q1'])).size).toBe(0)
  })
  it('일시 실패는 즉시 반복하지 않고 이후 처리에서 제한적으로 재시도한다', async () => {
    mocks.assess.mockRejectedValueOnce(Error('temporary'))
    const db = database([row()])
    await drainWeekQuestionConcepts(db.client, 'week')
    expect((await drainWeekQuestionConcepts(db.client, 'week')).processed).toBe(0)
    const value = db.rows[0].concept_analysis as { retry_after: string; attempts: number }
    value.retry_after = new Date(Date.now() - 1).toISOString()
    expect((await drainWeekQuestionConcepts(db.client, 'week')).accepted).toBe(1)
    expect(mocks.assess).toHaveBeenCalledTimes(2)
  })
  it('동시에 같은 주차를 요청해도 같은 문항의 유료 호출은 한 번만 실행한다', async () => {
    const db = database([row()])
    await Promise.all([drainWeekQuestionConcepts(db.client, 'week'), drainWeekQuestionConcepts(db.client, 'week')])
    expect(mocks.assess).toHaveBeenCalledTimes(1)
    expect(db.rows[0].concept_analysis).toMatchObject({ status: 'accepted' })
  })
  it('DB 트리거 없이 본문이 변경되어도 이전 분석을 저장하지 않는다', async () => {
    const db = database([row()])
    mocks.assess.mockImplementationOnce(async () => {
      db.rows[0].question_text = 'Edited while the API was running'
      return [{ candidate: assessment, verification: assessment }]
    })
    expect((await drainWeekQuestionConcepts(db.client, 'week')).accepted).toBe(0)
    expect(db.rows[0].concept_analysis).toBeNull()
  })
  it.each([
    { correct_answer: 2 }, { week_id: 'another-week' }, { question_number: 2 }, { exam_type: 'vocab' },
  ])('분석 중 정답 또는 소속 변경을 저장 전에 감지한다: %j', async change => {
    const db = database([row()])
    mocks.assess.mockImplementationOnce(async () => {
      Object.assign(db.rows[0], change)
      return [{ candidate: assessment, verification: assessment }]
    })
    expect((await drainWeekQuestionConcepts(db.client, 'week')).accepted).toBe(0)
    expect(db.rows[0].concept_analysis).toBeNull()
  })
  it('분석 도중 소문항이 추가되면 단일 문항으로 판단한 결과를 버린다', async () => {
    const db = database([row()])
    mocks.assess.mockImplementationOnce(async () => {
      db.rows.push(row({ id: 'q2', sub_label: 'b' }))
      return [{ candidate: assessment, verification: assessment }]
    })
    expect((await drainWeekQuestionConcepts(db.client, 'week')).accepted).toBe(0)
    expect(db.rows[0].concept_analysis).toBeNull()
    expect((await loadConceptReviews(db.client, ['q1'])).size).toBe(0)
  })
  it('변경된 문항의 이전 작업을 해제할 때 다른 요청의 분석값은 보존한다', async () => {
    const db = database([row()])
    const replacement = { status: 'processing', claim_id: 'new-request', lease_until: Date.now() + 1000 }
    mocks.assess.mockImplementationOnce(async () => {
      db.rows[0].question_text = 'Changed source'
      db.rows[0].concept_analysis = replacement
      return [{ candidate: assessment, verification: assessment }]
    })
    expect((await drainWeekQuestionConcepts(db.client, 'week')).accepted).toBe(0)
    expect(db.rows[0].concept_analysis).toEqual(replacement)
  })
  it('DB에 이전 분석이 그대로 남아 있어도 변경된 문항은 리포트에서 제외한다', async () => {
    const db = database([storedRow()])
    expect((await loadConceptReviews(db.client, ['q1'])).size).toBe(1)
    db.rows[0].passage = 'Changed source after analysis'
    expect((await loadConceptReviews(db.client, ['q1'])).size).toBe(0)
    expect(db.rows[0].concept_analysis).toMatchObject({ status: 'accepted' })
  })
  it('기본 조회 제한 뒤의 소문항도 포함해 같은 번호 여부를 검사한다', async () => {
    const rows = Array.from({ length: 1001 }, (_, idx) => row({ id: `q${idx}`, question_number: idx + 1, question_style: 'subjective' }))
    rows[0].question_style = 'objective'
    rows[1000].question_number = 1
    const db = database(rows)
    expect(await drainWeekQuestionConcepts(db.client, 'week', 1)).toMatchObject({ processed: 1, accepted: 0, remaining: 1000 })
    expect(mocks.assess).not.toHaveBeenCalled()
  })
  it('잘못된 버전과 저장값은 세부 추천에 노출하지 않는다', () => {
    const question = storedRow()
    question.concept_analysis.version = 'unknown-version'
    expect(readConceptReview(question, 1)).toBeNull()
    expect(readConceptReview(row({ concept_analysis: 'broken' }), 1)).toBeNull()
  })
})
