import { describe, expect, it } from 'vitest'
import { buildDecisionCase, classifyDecision } from '../../scripts/concept-eval/protocol'
import { QUESTION_CONCEPTS } from '../../src/lib/question-concepts'

const source = {
  question_text: '어법상 잘못된 부분을 고르시오.', passage: 'The list of books <u>are</u> on the desk.',
  choices: ['The list', 'of books', 'are', 'on', 'the desk'], question_style: 'objective', sibling_count: 1,
  correct_answer: 3, correct_answer_text: 'ANSWER_NOT_FOR_MODEL',
}

describe('모델 공통 결정 비교 계약', () => {
  it('공식 정답과 학생 데이터·기존 태그를 모델 요청에 넣지 않는다', () => {
    const result = buildDecisionCase({ ...source, tags: ['PRIVATE_TAG'], student_name: 'PRIVATE_STUDENT' } as typeof source)
    const serialized = JSON.stringify(result.request)
    for (const withheld of ['correct_answer', 'ANSWER_NOT_FOR_MODEL', 'PRIVATE_TAG', 'PRIVATE_STUDENT']) expect(serialized).not.toContain(withheld)
    expect(serialized).toContain('The list of books')
    expect(result.request.questions.map(question => question.name)).toEqual(['scope', 'concept', 'anchor'])
  })
  it('독립 평가되는 범위·근거 질문도 공통 입력에서 전체 개념 정의를 읽을 수 있다', () => {
    const { request } = buildDecisionCase(source)
    const input = JSON.parse(request.input)
    expect(input.available_concepts).toEqual(Object.entries(QUESTION_CONCEPTS).map(([id, concept]) => ({
      id, label: concept.label, description: concept.description,
    })))
  })
  it('분류 선택지 순서만 뒤집고 영어 문제 선지 순서는 유지한다', () => {
    const forward = buildDecisionCase(source)
    const reverse = buildDecisionCase(source, true)
    expect(reverse.request.input).toBe(forward.request.input)
    expect(reverse.anchors).toEqual(forward.anchors)
    for (let i = 0; i < forward.request.questions.length; i++) {
      expect(reverse.request.questions[i].choices).toEqual([...forward.request.questions[i].choices].reverse())
    }
  })
  it('복합 판정과 구체 개념 주장이 충돌하면 일반 보류와 구분한다', () => {
    const { anchors } = buildDecisionCase(source)
    expect(classifyDecision({ scope: { choice: 'compound' }, concept: { choice: 'subject_verb_agreement' }, anchor: { choice: anchors[0].id } }, anchors).status)
      .toBe('inconsistent_decision')
    expect(classifyDecision({ scope: { choice: 'compound' }, concept: { choice: 'none' }, anchor: { choice: 'none' } }, anchors).status).toBe('fallback')
  })
  it('형식상 유효한 결과를 운영 채택이나 정답 인증으로 표시하지 않는다', () => {
    const { anchors } = buildDecisionCase(source)
    expect(classifyDecision({ scope: { choice: 'single_concept' }, concept: { choice: 'subject_verb_agreement' }, anchor: { choice: anchors[0].id } }, anchors))
      .toMatchObject({ status: 'single_candidate', reason: 'requires_independent_review' })
    expect(classifyDecision({ scope: { choice: 'single_concept' }, concept: { choice: 'subject_verb_agreement' }, anchor: { choice: 'invented' } }, anchors).status)
      .toBe('inconsistent_decision')
    expect(classifyDecision({}, anchors).status).toBe('inconsistent_decision')
  })
})
