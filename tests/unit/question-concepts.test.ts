import { describe, expect, it } from 'vitest'
import {
  gateQuestionConcept, isQuestionConceptId, normalizeConceptQuote,
  QUESTION_CONCEPT_IDS, QUESTION_CONCEPT_VERSION, QUESTION_CONCEPTS,
  type QuestionConceptAssessment, type QuestionConceptSource,
} from '@/lib/question-concepts'

const sentence = 'The list of books are on the desk.'

function source(overrides: Partial<QuestionConceptSource> = {}): QuestionConceptSource {
  return {
    question_text: '다음 문장의 밑줄 친 부분 중 어법상 틀린 것은?',
    passage: sentence, choices: ['The list', 'of books', 'are', 'on', 'the desk'],
    question_style: 'objective', sub_label: null, sibling_count: 1,
    correct_answer: 3, correct_answer_text: null, ...overrides,
  }
}

function assessment(overrides: Partial<QuestionConceptAssessment> = {}): QuestionConceptAssessment {
  return {
    concept_id: 'subject_verb_agreement', scope: 'single_concept', answer_consistent: true,
    target: { field: 'passage', text: 'are' }, evidence: { field: 'passage', text: sentence },
    solved_answer: 3, reasoning: '중심 주어 list와 동사 are의 수 일치를 확인하는 문항이다.',
    ...overrides,
  }
}

describe('개념 분류의 코드 관문', () => {
  it('원문에 있는 근거와 동일 대상, 정답을 확인한 단일 문항만 복습 용도로 통과시킨다', () => {
    const result = gateQuestionConcept(source(), assessment(), assessment())
    expect(result).toMatchObject({
      status: 'accepted', concept_id: 'subject_verb_agreement', usage: 'review_only',
      reason: 'verified_evidence', version: QUESTION_CONCEPT_VERSION,
    })
    expect(result.evidence?.text).toBe(sentence)
    expect(result.verification_evidence?.text).toBe(sentence)
    expect(result).not.toHaveProperty('student_weakness')
  })

  it('PDF의 줄바꿈·연속 공백·유니코드 표현만 정규화한다', () => {
    expect(normalizeConceptQuote('  Ａ\n B\tC ')).toBe('A B C')
    expect(gateQuestionConcept(source({ passage: 'The list\n of books  are on the desk.' }), assessment(), assessment()).status).toBe('accepted')
  })

  it('같은 주장을 반복해도 실제 원문에 없는 근거면 제외한다', () => {
    const invented = assessment({ evidence: { field: 'passage', text: 'The students are on the desk.' } })
    expect(gateQuestionConcept(source(), invented, invented).reason).toBe('invalid_evidence')
  })

  it('생성 해설은 문자열이 맞아도 근거 필드가 될 수 없다', () => {
    const generated = { ...assessment(), evidence: { field: 'explanation', text: sentence } }
    expect(gateQuestionConcept(source(), generated, generated).reason).toBe('invalid_evidence')
  })

  it('인용에 생략 부호를 넣거나 표현을 바꾼 경우를 허용하지 않는다', () => {
    for (const text of ['The list ... are on the desk.', 'the list of books are on the desk.', 'The list of books is on the desk.']) {
      expect(gateQuestionConcept(source(), assessment({ evidence: { field: 'passage', text } }), assessment()).reason).toBe('invalid_evidence')
    }
  })

  it('원문 근거가 맞아도 평가 대상이 그 근거 안에 없으면 제외한다', () => {
    expect(gateQuestionConcept(source(), assessment({ target: { field: 'passage', text: 'students' } }), assessment()).reason).toBe('invalid_evidence')
  })

  it('평가 대상과 근거의 출처가 다르면 제외한다', () => {
    const candidate = assessment({ target: { field: 'choices', choice_index: 2, text: 'are' } })
    expect(gateQuestionConcept(source(), candidate, candidate).reason).toBe('invalid_evidence')
  })

  it('짧은 단어 하나만 근거로 제시하는 경우 제외한다', () => {
    const candidate = assessment({ evidence: { field: 'passage', text: 'are' } })
    expect(gateQuestionConcept(source(), candidate, candidate).reason).toBe('invalid_evidence')
  })

  it('원문에서 반복되는 근거 또는 한 근거에서 반복되는 대상은 위치가 불명확하다', () => {
    expect(gateQuestionConcept(source({ passage: `${sentence} ${sentence}` }), assessment(), assessment()).reason).toBe('invalid_evidence')
    const repeated = 'The books are here and the pens are there.'
    const candidate = assessment({ evidence: { field: 'passage', text: repeated } })
    expect(gateQuestionConcept(source({ passage: repeated }), candidate, candidate).reason).toBe('invalid_evidence')
  })

  it('단어가 같아도 서로 다른 필드의 대상을 검증한 경우 제외한다', () => {
    const verifier = assessment({ target: { field: 'question_text', text: 'are' }, evidence: { field: 'question_text', text: sentence } })
    expect(gateQuestionConcept(source({ question_text: sentence }), assessment(), verifier).reason).toBe('target_disagreement')
  })

  it('같은 지문에서 서로 다른 대상을 분류한 경우 제외한다', () => {
    expect(gateQuestionConcept(source(), assessment(), assessment({ target: { field: 'passage', text: 'books' } })).reason).toBe('target_disagreement')
  })

  it('선지 인덱스로 근거를 한정하고 다른 선지의 동일 문장으로 검증하지 않는다', () => {
    const candidate = assessment({ target: { field: 'choices', choice_index: 0, text: 'are' }, evidence: { field: 'choices', choice_index: 0, text: sentence } })
    const question = source({ choices: [sentence, sentence, 'other'], correct_answer: 1 })
    candidate.solved_answer = 1
    expect(gateQuestionConcept(question, candidate, candidate).status).toBe('accepted')
    const verifier = assessment({ target: { field: 'choices', choice_index: 1, text: 'are' }, evidence: { field: 'choices', choice_index: 1, text: sentence } })
    verifier.solved_answer = 1
    expect(gateQuestionConcept(question, candidate, verifier).reason).toBe('target_disagreement')
    expect(gateQuestionConcept(question, { ...candidate, evidence: { ...candidate.evidence, choice_index: 10 } }, candidate).reason).toBe('invalid_evidence')
  })

  it('정답은 맞혔어도 다른 선지의 개념을 추출한 경우 제외한다', () => {
    const candidate = assessment({ target: { field: 'choices', choice_index: 0, text: 'are' }, evidence: { field: 'choices', choice_index: 0, text: sentence } })
    expect(gateQuestionConcept(source({ choices: [sentence, 'other', 'correct'] }), candidate, candidate).reason).toBe('answer_target_mismatch')
  })

  it('빈칸 문맥의 대상은 선택한 답 문자열과 억지로 대조하지 않는다', () => {
    const passage = 'The list of books ___ on the desk.'
    const candidate = assessment({ target: { field: 'passage', text: '___' }, evidence: { field: 'passage', text: passage } })
    expect(gateQuestionConcept(source({ passage, choices: ['are', 'were', 'is'] }), candidate, candidate).status).toBe('accepted')
  })

  it.each(['subjective', 'multi_select', 'find_error', 'unknown'])('%s는 기존 넓은 유형으로 돌아간다', question_style => {
    expect(gateQuestionConcept(source({ question_style }), assessment(), assessment()).reason).toBe('unsupported_format')
  })

  it.each([{ sub_label: 'a' }, { sibling_count: 2 }, { sibling_count: 0 }, { sibling_count: NaN }])('분리·그룹 문항은 자동으로 세부 집계하지 않는다: %j', changes => {
    expect(gateQuestionConcept(source(changes), assessment(), assessment()).reason).toBe('ambiguous_scoring_unit')
  })

  it('그림이 필요하거나 원문이 없으면 모델 판단을 사용하지 않는다', () => {
    expect(gateQuestionConcept(source({ needs_source_image: true }), assessment(), assessment()).reason).toBe('source_incomplete')
    expect(gateQuestionConcept(source({ question_text: null, passage: null, choices: null }), assessment(), assessment()).reason).toBe('source_incomplete')
  })

  it('범위 밖 정답·빈 정답은 제외한다', () => {
    for (const correct_answer of [null, 0, -1, 6, 2.5, NaN]) {
      expect(gateQuestionConcept(source({ correct_answer }), assessment(), assessment()).reason).toBe('invalid_answer_key')
    }
    expect(gateQuestionConcept(source({ choices: ['a', 'b'] }), assessment(), assessment()).reason).toBe('invalid_answer_key')
  })

  it('정답 일치 플래그와 자신감이 높아도 실제 풀이 답이 다르면 제외한다', () => {
    const wrong = { ...assessment({ solved_answer: 2 }), confidence: 1 }
    expect(gateQuestionConcept(source(), wrong, wrong).reason).toBe('answer_conflict')
    expect(gateQuestionConcept(source(), assessment(), assessment({ solved_answer: null })).reason).toBe('answer_conflict')
    expect(gateQuestionConcept(source(), assessment(), assessment({ answer_consistent: false })).reason).toBe('answer_conflict')
    expect(gateQuestionConcept(source(), assessment({ solved_answer: '3' }), assessment()).status).toBe('accepted')
  })

  it('두 판단 중 하나라도 복합·미지원이거나 개념이 다르면 제외한다', () => {
    expect(gateQuestionConcept(source(), assessment(), assessment({ scope: 'compound' })).reason).toBe('compound_or_unsupported')
    expect(gateQuestionConcept(source(), assessment({ scope: 'unsupported' }), assessment()).reason).toBe('compound_or_unsupported')
    expect(gateQuestionConcept(source(), assessment(), assessment({ concept_id: 'passive_voice' })).reason).toBe('concept_disagreement')
    expect(gateQuestionConcept(source(), assessment(), { ...assessment(), concept_id: 'unknown' }).reason).toBe('unsupported_concept')
  })

  it('부분 응답·이상한 JSON·설명이 없는 결과는 실패해도 기존 유형으로 돌아간다', () => {
    for (const candidate of [null, [], 'accepted', {}, { ...assessment(), reasoning: '' }, { ...assessment(), solved_answer: undefined }]) {
      const result = gateQuestionConcept(source(), candidate, assessment())
      expect(result).toMatchObject({ status: 'fallback', reason: 'invalid_assessment', concept_id: null, evidence: null })
    }
  })
  it('사전 검사 탈락으로 독립 검증을 생략해도 실제 탈락 이유를 보존한다', () => {
    expect(gateQuestionConcept(source(), assessment({ scope: 'compound' }), null).reason).toBe('compound_or_unsupported')
    expect(gateQuestionConcept(source(), assessment({ solved_answer: 2 }), null).reason).toBe('answer_conflict')
    expect(gateQuestionConcept(source(), assessment({ evidence: { field: 'passage', text: 'Invented source.' } }), null).reason).toBe('invalid_evidence')
    expect(gateQuestionConcept(source(), assessment(), null).reason).toBe('invalid_assessment')
    expect(gateQuestionConcept(source(), assessment(), null).status).toBe('fallback')
  })
})

describe('OX 답과 교정어 대조', () => {
  const ox = (correct_answer_text: string) => source({ question_style: 'ox', choices: null, correct_answer: 0, correct_answer_text })
  const both = (key: string, solved: string) => gateQuestionConcept(ox(key), assessment({ solved_answer: solved }), assessment({ solved_answer: solved }))

  it('O/T와 X/F 표기를 대조하되 정답 방향이 달라지면 제외한다', () => {
    expect(both('O', 'True').status).toBe('accepted')
    expect(both('T', 'O').status).toBe('accepted')
    expect(both('F', 'X').status).toBe('accepted')
    expect(both('O', 'X').reason).toBe('answer_conflict')
  })

  it('원래 X 정답에 교정어가 있으면 판단만 맞은 결과를 제외한다', () => {
    expect(both('X (is)', 'X').reason).toBe('answer_conflict')
    expect(both('X (is)', 'F').reason).toBe('answer_conflict')
    expect(both('X (is)', 'X (were)').reason).toBe('answer_conflict')
    expect(both('X (is)', 'X (are → is)').status).toBe('accepted')
    expect(both('X (is / was)', 'X (was)').status).toBe('accepted')
    expect(both('X (is)', 'X (is / were)').reason).toBe('answer_conflict')
  })

  it('교정어만 있거나 해석 불가능한 OX 키를 통과시키지 않는다', () => {
    expect(both('is', 'X (is)').reason).toBe('invalid_answer_key')
    expect(both('X', 'X').reason).toBe('invalid_answer_key')
    expect(both('O because it looks right', 'O').reason).toBe('invalid_answer_key')
    expect(both('O', 'O because it looks right').reason).toBe('answer_conflict')
  })
})

describe('고정 개념 목록과 공통 복습 방법', () => {
  it('모든 개념에 설명과 행동 가능한 복습 단계가 있다', () => {
    expect(QUESTION_CONCEPT_IDS.length).toBeGreaterThan(0)
    for (const id of QUESTION_CONCEPT_IDS) {
      const concept = QUESTION_CONCEPTS[id]
      expect(concept.label.length).toBeGreaterThan(0)
      expect(concept.broad_type.length).toBeGreaterThan(0)
      expect(concept.description.length).toBeGreaterThan(0)
      expect(concept.review_steps).toHaveLength(2)
    }
    expect(isQuestionConceptId('__proto__')).toBe(false)
    expect(isQuestionConceptId('toString')).toBe(false)
  })
})
