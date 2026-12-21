import { describe, expect, it } from 'vitest'
import { buildConceptReview } from '@/lib/concept-review'
import type { ConceptReview } from '@/app/share/[token]/share-types'
import { analysisAnswer, analysisWeek } from '../fixtures/share-analysis'

const relation: ConceptReview = {
  concept_id: 'relative-pronoun-vs-adverb',
  label: '관계대명사와 관계부사 구분',
  review_steps: ['관계사 뒤 절에서 주어·목적어가 빠졌는지 확인해요.', '문장 성분이 모두 있으면 시간·장소를 잇는 표현인지 확인해요.'],
}
function conceptAnswer(id: string, weekId: string, correct = false, concept = relation) {
  const answer = analysisAnswer(id, weekId, correct)
  answer.exam_question!.concept_review = concept
  return answer
}

describe('검증된 세부 개념의 최근 시험 복습 안내', () => {
  it('선택 기간의 최근 시험만 집계하고 맞힌 관련 문항도 분모에 포함한다', () => {
    const answers = [
      conceptAnswer('old', 'old'), conceptAnswer('wrong', 'recent'),
      conceptAnswer('correct', 'recent', true), conceptAnswer('outside', 'future'),
    ]
    const result = buildConceptReview(answers, [analysisWeek('old', 1), analysisWeek('recent', 2)])
    expect(result.week?.id).toBe('recent')
    expect(result.items).toEqual([{
      conceptId: relation.concept_id, label: relation.label, reviewSteps: relation.review_steps, total: 2, wrong: 1,
    }])
  })

  it('메타데이터가 없는 최신 시험 때문에 과거 세부 개념으로 거슬러 올라가지 않는다', () => {
    const result = buildConceptReview([conceptAnswer('old', 'old'), analysisAnswer('recent', 'recent', false)],
      [analysisWeek('old', 1), analysisWeek('recent', 2)])
    expect(result.week?.id).toBe('recent')
    expect(result.items).toEqual([])
  })

  it('최신 시험을 전부 맞혔으면 과거 오답 개념을 추천하지 않는다', () => {
    expect(buildConceptReview([conceptAnswer('old', 'old'), conceptAnswer('recent', 'recent', true)],
      [analysisWeek('old', 1), analysisWeek('recent', 2)]).items).toEqual([])
  })

  it('채점 확인 중인 결과는 분자와 분모에서 제외하며 과거 결과로 대체하지 않는다', () => {
    const pending = { ...conceptAnswer('pending', 'recent'), needs_review: true }
    const weeks = [analysisWeek('old', 1), analysisWeek('recent', 2)]
    expect(buildConceptReview([conceptAnswer('old', 'old'), pending], weeks)).toEqual({ week: weeks[1], items: [] })
    expect(buildConceptReview([pending, conceptAnswer('wrong', 'recent'), conceptAnswer('correct', 'recent', true)], weeks)
      .items[0]).toMatchObject({ total: 2, wrong: 1 })
  })

  it('동일 문항의 중복 기록은 한 번만 집계한다', () => {
    const answer = conceptAnswer('question', 'week')
    const duplicate = { ...answer, id: 'another-answer-row' }
    expect(buildConceptReview([answer, duplicate], [analysisWeek('week')]).items[0]).toMatchObject({ total: 1, wrong: 1 })
  })

  it('중복 기록의 채점 또는 개념이 충돌하면 임의의 결과를 사용하지 않는다', () => {
    const answer = conceptAnswer('question', 'week')
    const conflictingGrade = { ...answer, id: 'newer', is_correct: true }
    const conflictingConcept = conceptAnswer('question', 'week', false, { ...relation, concept_id: 'another-concept' })
    const pendingDuplicate = { ...answer, needs_review: true }
    for (const duplicate of [conflictingGrade, conflictingConcept, pendingDuplicate]) {
      expect(buildConceptReview([answer, duplicate], [analysisWeek('week')]).items).toEqual([])
      expect(buildConceptReview([duplicate, answer], [analysisWeek('week')]).items).toEqual([])
    }
  })

  it('단어 문제, 빈 복습 설명, 메타데이터 없는 문제는 세부 추천에 포함하지 않는다', () => {
    const vocab = conceptAnswer('vocab', 'week')
    vocab.exam_question!.exam_type = 'vocab'
    expect(buildConceptReview([
      vocab, conceptAnswer('empty-steps', 'week', false, { ...relation, review_steps: [] }),
      conceptAnswer('blank-step', 'week', false, { ...relation, review_steps: [' '] }),
      analysisAnswer('broad', 'week', false),
    ], [analysisWeek('week')]).items).toEqual([])
  })

  it('복습 후보를 최대 세 개로 제한하고 입력을 변경하지 않는다', () => {
    const answers = Array.from({ length: 4 }, (_, index) => conceptAnswer(`q${index}`, 'week', false, {
      ...relation, concept_id: `concept-${index}`, label: `복습 내용 ${index}`,
    }))
    const before = JSON.stringify(answers)
    const items = buildConceptReview(answers, [analysisWeek('week')]).items
    expect(items).toHaveLength(3)
    expect(new Set(items.map(item => item.conceptId)).size).toBe(3)
    expect(JSON.stringify(answers)).toBe(before)
  })

  it('주차 번호보다 실제 날짜를 우선해 최근 시험을 선택한다', () => {
    const result = buildConceptReview([conceptAnswer('a', 'old'), conceptAnswer('b', 'recent')], [
      analysisWeek('old', 12, '2026-09-01'), analysisWeek('recent', 1, '2026-10-01'),
    ])
    expect(result.week?.id).toBe('recent')
  })
})
