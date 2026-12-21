import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ call: vi.fn() }))
vi.mock('@/lib/llm/client', () => ({ callLlmTextDetailed: mocks.call,
  MODELS: { parse: 'parser-model', explanation: 'verifier-model' }, parseJsonArrayResponse: JSON.parse }))
import { assessQuestionConcepts } from '@/lib/llm/question-concepts'
import { buildConceptAnchors, normalizeConceptAssessment } from '@/lib/question-concept-anchors'
import { gateQuestionConcept } from '@/lib/question-concepts'

const source = { question_text: 'Which phrase is correct?', passage: 'The list of books are on the desk.', question_style: 'objective', sibling_count: 1,
  correct_answer: 3, correct_answer_text: 'PRIVATE_ANSWER', choices: ['The list', 'of books', 'are', 'on', 'the desk'] }
const assessment = { concept_id: 'subject_verb_agreement', scope: 'single_concept', answer_consistent: true,
  anchor_id: buildConceptAnchors(source).find(anchor => anchor.target.field === 'passage' && anchor.target.text === 'are')!.id,
  solved_answer: 3, reasoning: 'FIRST_REASONING' }
const normalized = (value = assessment) => normalizeConceptAssessment(value, buildConceptAnchors(source))
beforeEach(() => vi.clearAllMocks())

describe('독립 개념 분석 입력', () => {
  it('정답·생성 해설·학생 정보와 이전 모델 판단을 검증자에게 보내지 않는다', async () => {
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment }]) })
      .mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment: { ...assessment, reasoning: 'INDEPENDENT_REASONING' } }]) })
    await assessQuestionConcepts([{ ...source, explanation: 'GENERATED_EXPLANATION', student_name: 'PRIVATE_NAME' } as typeof source])
    const first = mocks.call.mock.calls[0][0]
    const second = mocks.call.mock.calls[1][0]
    expect(first.task).not.toBe(second.task)
    for (const secret of ['PRIVATE_ANSWER', 'GENERATED_EXPLANATION', 'PRIVATE_NAME', 'FIRST_REASONING', 'correct_answer']) {
      expect(second.content).not.toContain(secret)
    }
    expect(second.content).toContain('Which phrase is correct?')
  })
  it('응답 순서가 바뀌어도 문항 idx로 연결한다', async () => {
    const second = { ...assessment, reasoning: 'Second candidate' }
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 1, assessment: second }, { idx: 0, assessment }]) })
      .mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment }, { idx: 1, assessment: second }]) })
    expect(await assessQuestionConcepts([source, source])).toEqual([
      { candidate: normalized(), verification: normalized() }, { candidate: normalized(second), verification: normalized(second) },
    ])
  })
  it('근거·정답이 맞지 않는 후보는 고비용 검증을 생략하되 승인하지 않는다', async () => {
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment: { ...assessment, solved_answer: 2 } }]) })
    const result = await assessQuestionConcepts([source])
    expect(result[0].verification).toBeNull()
    expect(gateQuestionConcept(source, result[0].candidate, result[0].verification).reason).toBe('answer_conflict')
    expect(mocks.call).toHaveBeenCalledTimes(1)
  })
  it('중복 idx와 잘린 응답은 통과시키지 않는다', async () => {
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: '[{"idx":0},{"idx":0}]' })
    await expect(assessQuestionConcepts([source])).rejects.toThrow('문항 연결')
    mocks.call.mockResolvedValueOnce({ stopReason: 'max_tokens', text: '[]' })
    await expect(assessQuestionConcepts([source])).rejects.toThrow('완료되지')
  })
  it('일부 문항만 반환한 응답은 누락을 정상 보류로 확정하지 않는다', async () => {
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: '[]' })
    await expect(assessQuestionConcepts([source])).rejects.toThrow('누락')
  })
  it.each([undefined, null, {}, 'unsupported', { ...assessment, anchor_id: undefined },
    { ...assessment, scope: undefined }, { ...assessment, anchor_id: 'made-up' }, { ...assessment, solved_answer: {} }])(
    'idx가 있어도 assessment 누락·형식 오류는 재시도 가능한 실패로 처리한다: %j', async invalid => {
      mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment: invalid }]) })
      await expect(assessQuestionConcepts([source])).rejects.toThrow('assessment')
      expect(mocks.call).toHaveBeenCalledTimes(1)
    },
  )
  it('검증자 응답도 같은 필수 필드 검사를 통과해야 한다', async () => {
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment }]) })
      .mockResolvedValueOnce({ stopReason: 'end_turn', text: '[{"idx":0,"assessment":null}]' })
    await expect(assessQuestionConcepts([source])).rejects.toThrow('assessment')
  })
  it('명시적 미지원은 검증을 생략하고 그 이유를 보존한다', async () => {
    const unsupported = { ...assessment, scope: 'unsupported', concept_id: null, anchor_id: null, solved_answer: null, answer_consistent: false }
    mocks.call.mockResolvedValueOnce({ stopReason: 'end_turn', text: JSON.stringify([{ idx: 0, assessment: unsupported }]) })
    const [pair] = await assessQuestionConcepts([source])
    expect(gateQuestionConcept(source, pair.candidate, pair.verification).reason).toBe('compound_or_unsupported')
    expect(mocks.call).toHaveBeenCalledTimes(1)
  })
  it('선택 가능한 원문 구간이 없으면 API 호출 없이 명시적으로 보류한다', async () => {
    const question = { ...source, question_text: '그림을 보세요.', passage: null, choices: null }
    const [pair] = await assessQuestionConcepts([question])
    expect(pair.candidate).toMatchObject({ scope: 'unsupported', target: null, evidence: null })
    expect(pair.candidate.reasoning).toContain('선택 가능한')
    expect(pair.verification).toBeNull()
    expect(mocks.call).not.toHaveBeenCalled()
    expect(await assessQuestionConcepts([])).toEqual([])
  })
})
