import { describe, expect, it } from 'vitest'
import { buildConceptAnchors, buildConceptProblemPayload, normalizeConceptAssessment } from '@/lib/question-concept-anchors'
import { gateQuestionConcept, normalizeConceptQuote, type QuestionConceptSource } from '@/lib/question-concepts'

const source = (changes: Partial<QuestionConceptSource> = {}): QuestionConceptSource => ({
  question_text: '밑줄 친 부분의 어법을 판단하세요.', question_style: 'ox', sibling_count: 1,
  passage: 'The list of books <u>are</u> on the desk.', choices: null,
  correct_answer: null, correct_answer_text: 'X (is)', ...changes,
})
const response = (anchor_id: string | null) => ({ concept_id: 'subject_verb_agreement', anchor_id,
  scope: 'single_concept', answer_consistent: true, solved_answer: 'X (is)', reasoning: '중심 주어 list는 단수다.' })

describe('고정 원문 위치 후보', () => {
  it('HTML 밑줄을 제거하지 않고 정확한 원문으로 복원해 기존 인용 검사를 통과한다', () => {
    const question = source()
    const anchors = buildConceptAnchors(question)
    const marked = anchors.find(anchor => anchor.target.text === '<u>are</u>')!
    expect(marked.kind).toBe('marked')
    const normalized = normalizeConceptAssessment(response(marked.id), anchors)
    expect(normalized.target).toEqual({ field: 'passage', text: '<u>are</u>' })
    expect(gateQuestionConcept(question, normalized, normalized).status).toBe('accepted')
    expect(buildConceptAnchors(question)).toEqual(anchors)
  })

  it.each(['The list of books _are_ on the desk.', 'The list of books __are__ on the desk.'])(
    'underscore로 표시한 원문도 그대로 유지한다: %s', passage => {
      const anchors = buildConceptAnchors(source({ passage }))
      const marked = anchors.find(anchor => anchor.kind === 'marked')!
      expect(marked.target.text).toMatch(/^_+are_+$/)
      expect(marked.evidence.text).toBe(passage)
    },
  )

  it('빈칸과 선택한 선지의 근거를 혼동하지 않는다', () => {
    const question = source({ passage: 'The list of books ___ on the desk.', question_style: 'objective', choices: ['are', 'is', 'were'], correct_answer: 2 })
    const anchors = buildConceptAnchors(question)
    const blank = anchors.find(anchor => anchor.kind === 'blank')!
    expect(blank.target).toEqual({ field: 'passage', text: '___' })
    const normalized = normalizeConceptAssessment({ ...response(blank.id), solved_answer: 2 }, anchors)
    expect(gateQuestionConcept(question, normalized, normalized).status).toBe('accepted')
  })

  it('표시번호를 원문 대상에 유지하고 줄바꿈은 문맥 안에 보존한다', () => {
    const passage = 'The list of\nbooks ③ are on the desk.'
    const anchors = buildConceptAnchors(source({ passage }))
    const marked = anchors.find(anchor => anchor.kind === 'marked')!
    expect(marked.target.text).toBe('③ are on the desk')
    expect(marked.evidence.text).toBe(passage)
    const normalized = normalizeConceptAssessment(response(marked.id), anchors)
    expect(gateQuestionConcept(source({ passage }), normalized, normalized).status).toBe('accepted')
  })

  it('표시가 없는 OX 문장도 문장 전체 위치를 제공한다', () => {
    const passage = 'The list of books are on the desk.'
    const anchors = buildConceptAnchors(source({ passage }))
    expect(anchors).toHaveLength(1)
    expect(anchors[0]).toMatchObject({ kind: 'sentence', target: { field: 'passage', text: passage } })
  })

  it('명시적 밑줄이 있으면 같은 문맥의 표시번호·선지 표현·문장 전체 후보를 함께 내보내지 않는다', () => {
    const anchors = buildConceptAnchors(source({ passage: 'The list of books ③ <u>are</u> on the desk.', choices: ['are'] }))
      .filter(anchor => anchor.target.field === 'passage')
    expect(anchors.map(anchor => [anchor.kind, anchor.target.text])).toEqual([['marked', '<u>are</u>']])
  })

  it('실제로 서로 다른 여러 밑줄은 모두 유지한다', () => {
    const anchors = buildConceptAnchors(source({ passage: 'The <u>list</u> of books <u>are</u> on the desk.' }))
    expect(anchors.map(anchor => anchor.target.text)).toEqual(['<u>list</u>', '<u>are</u>'])
  })

  it('빈칸이 있으면 해당 문맥의 다른 선지 표현이나 문장 전체로 범위를 바꿀 수 없다', () => {
    const anchors = buildConceptAnchors(source({ passage: 'The books ___ on the desk.', choices: ['books', 'are'] }))
      .filter(anchor => anchor.target.field === 'passage')
    expect(anchors.map(anchor => [anchor.kind, anchor.target.text])).toEqual([['blank', '___']])
  })

  it('표시번호가 있으면 더 넓은 문장이나 중첩되는 선지 표현 대신 표시 범위를 고정한다', () => {
    const anchors = buildConceptAnchors(source({ passage: 'The list of books ③ are on the desk.', choices: ['are'] }))
      .filter(anchor => anchor.target.field === 'passage')
    expect(anchors.map(anchor => [anchor.kind, anchor.target.text])).toEqual([['marked', '③ are on the desk']])
  })

  it('원문 표시가 없는 경우 선지 표현이 문장 전체보다 우선한다', () => {
    const anchors = buildConceptAnchors(source({ passage: 'The list of books are on the desk.', choices: ['are'] }))
      .filter(anchor => anchor.target.field === 'passage')
    expect(anchors.map(anchor => [anchor.kind, anchor.target.text])).toEqual([['option_phrase', 'are']])
  })

  it('선지 표현을 원문에서 찾되 다른 단어 안의 부분 문자열은 후보로 만들지 않는다', () => {
    const question = source({ passage: 'The list of books are on the desk.', choices: ['are', 'he'] })
    const phrases = buildConceptAnchors(question).filter(anchor => anchor.kind === 'option_phrase')
    expect(phrases.map(anchor => anchor.target.text)).toEqual(['are'])
  })

  it('동일한 문맥과 반복 대상의 모호성을 ID 도입으로 우회하지 않는다', () => {
    const repeated = 'The books are here.'
    expect(buildConceptAnchors(source({ passage: `${repeated} ${repeated}` }))).toEqual([])
    const anchors = buildConceptAnchors(source({ passage: 'The books are here and the pens are there.', choices: ['are'] }))
    expect(anchors.some(anchor => anchor.target.text === 'are')).toBe(false)
  })

  it('정답·해설·학생 정보는 후보와 외부 전송 payload에 영향을 주지 않는다', () => {
    const question = source()
    const withPrivateFields = { ...question, correct_answer: 999, correct_answer_text: 'PRIVATE_KEY',
      explanation: 'PRIVATE_EXPLANATION', student_name: 'PRIVATE_NAME' }
    expect(buildConceptAnchors(withPrivateFields)).toEqual(buildConceptAnchors(question))
    const payload = JSON.stringify(buildConceptProblemPayload(withPrivateFields))
    for (const hidden of ['PRIVATE_', 'correct_answer', 'student_name', 'explanation']) expect(payload).not.toContain(hidden)
  })

  it('원문을 자르거나 근거 길이 제한을 완화하지 않는다', () => {
    expect(buildConceptAnchors(source({ passage: `${'word '.repeat(160)}.` }))).toEqual([])
    for (const anchor of buildConceptAnchors(source())) {
      expect(normalizeConceptQuote(anchor.evidence.text).length).toBeLessThanOrEqual(600)
      expect(anchor.evidence.text).toContain(anchor.target.text)
    }
  })

  it('선지의 위치 번호를 보존하고 다른 선지에 같은 문장이 있어도 구분한다', () => {
    const sentence = 'The list of books are on the desk.'
    const anchors = buildConceptAnchors(source({ passage: null, choices: [sentence, sentence] }))
    expect(anchors.map(anchor => anchor.target.choice_index)).toEqual([0, 1])
    expect(anchors[0].id).not.toBe(anchors[1].id)
  })
})

describe('고정 ID 응답 정규화', () => {
  const anchors = buildConceptAnchors(source())
  const valid = response(anchors[0].id)
  it.each([null, undefined, [], {}, { ...valid, concept_id: 'invented_concept' },
    { ...valid, anchor_id: 'invented_location' }, { ...valid, answer_consistent: 'true' },
    { ...valid, scope: undefined }, { ...valid, solved_answer: NaN }, { ...valid, solved_answer: {} },
    { ...valid, reasoning: '' }, { ...valid, reasoning: 'x'.repeat(2001) },
    { ...valid, scope: 'unsupported' }])('잘못된 모델 응답을 정상 분류 불가로 위장하지 않는다: %j', invalid => {
    expect(() => normalizeConceptAssessment(invalid, anchors)).toThrow('assessment')
  })

  it('명시적 복합·미지원 응답만 null 개념과 null 위치를 허용한다', () => {
    for (const scope of ['compound', 'unsupported']) {
      const normalized = normalizeConceptAssessment({ ...valid, scope, concept_id: null, anchor_id: null, solved_answer: null, answer_consistent: false }, anchors)
      expect(normalized).toMatchObject({ scope, concept_id: null, target: null, evidence: null })
    }
  })

  it('모델이 자유 인용 필드를 덧붙여도 코드의 원문만 사용한다', () => {
    const normalized = normalizeConceptAssessment({ ...valid, target: { text: 'invented' }, evidence: { text: 'invented' } }, anchors)
    expect(normalized.target?.text).toBe(anchors[0].target.text)
    expect(normalized.evidence?.text).toBe(anchors[0].evidence.text)
  })
})
