import type { LlmProvider } from './types'
import { MODEL_IDS } from './models'

/** Change an individual task's model here; business prompts and limits stay at their call sites. */
const TASK_DEFINITIONS = {
  'week.conceptCandidate': { label: '문항 개념 분석', model: MODEL_IDS.sonnet, promptVersion: 'concept-candidate-v1', schemaVersion: 'concept-v1' },
  'week.conceptVerify': { label: '문항 개념 독립 검증', model: MODEL_IDS.opus, promptVersion: 'concept-verify-v1', schemaVersion: 'concept-v1' },
  'book.mapSource': { label: '교재 원문 연결', model: MODEL_IDS.haiku55, promptVersion: 'book-map-v1', schemaVersion: 'book-map-v1' },
  'book.auditSource': { label: '교재 이미지 검증과 복구', model: MODEL_IDS.sonnet55, promptVersion: 'book-audit-v2', schemaVersion: 'book-audit-v1' },
  'book.enrichMaterial': { label: '검증된 교재 풀이와 어휘 보완', model: MODEL_IDS.haiku55, promptVersion: 'book-enrich-v1', schemaVersion: 'book-enrich-v1' },
  'book.verifyLegacy': { label: '기존 교재 검증 호환', model: MODEL_IDS.sonnet55, promptVersion: 'book-legacy-v1', schemaVersion: 'book-legacy-v1' },
  'vocab.gradeMeaning': { label: '단어 뜻 채점', model: MODEL_IDS.haiku, promptVersion: 'vocab-grade-v2', schemaVersion: 'vocab-grade-v1' },
  'week.gradeSubjective': { label: '서술형 채점', model: MODEL_IDS.sonnet, promptVersion: 'subjective-grade-v1', schemaVersion: 'subjective-grade-v1' },
  'vocab.answerOcr': { label: '단어 답안 판독', model: MODEL_IDS.sonnet, promptVersion: 'vocab-ocr-v1', schemaVersion: 'vocab-ocr-v1' },
  'vocab.sheetName': { label: '단어 시험지 이름 판독', model: MODEL_IDS.haiku, promptVersion: 'vocab-name-v1', schemaVersion: 'vocab-name-v1' },
  'vocab.parsePdf': { label: '단어장 추출', model: MODEL_IDS.sonnet, promptVersion: 'vocab-pdf-v1', schemaVersion: 'vocab-pdf-v1' },
  'vocab.generateExamples': { label: '단어 예문 생성', model: MODEL_IDS.haiku, promptVersion: 'vocab-examples-v2', schemaVersion: 'vocab-examples-v1' },
  'vocab.verifyExamples': { label: '단어 예문 검수', model: MODEL_IDS.sonnet, promptVersion: 'vocab-example-review-v1', schemaVersion: 'vocab-example-review-v1' },
  'vocab.hint': { label: '단어 힌트 생성', model: MODEL_IDS.haiku, promptVersion: 'vocab-hint-v1', schemaVersion: 'vocab-hint-v1' },
  'vocab.enrich': { label: '어휘 자료 보강', model: MODEL_IDS.haiku, promptVersion: 'vocab-enrich-v1', schemaVersion: 'vocab-enrich-v1' },
  'week.parseAnswers': { label: '진단평가 자료 파싱', model: MODEL_IDS.sonnet, promptVersion: 'week-parse-review-v2', schemaVersion: 'week-review-v2' },
  'examBank.parseQuestions': { label: '기출 시험지 파싱', model: MODEL_IDS.sonnet, promptVersion: 'exam-bank-parse-v1', schemaVersion: 'exam-bank-parse-v1' },
  'examBank.extractExplanations': { label: '기출 해설 추출과 보완', model: MODEL_IDS.sonnet, promptVersion: 'exam-bank-explain-v1', schemaVersion: 'exam-bank-explain-v1' },
  'mockExam.parseMetadata': { label: '모의고사 정보 추출', model: MODEL_IDS.sonnet, promptVersion: 'mock-exam-meta-v1', schemaVersion: 'mock-exam-meta-v1' },
  'mockExam.answerOcr': { label: '시험 답안과 OMR 판독', model: MODEL_IDS.sonnet, promptVersion: 'exam-ocr-v1', schemaVersion: 'exam-ocr-v1' },
  'sms.write': { label: '학부모 문자 작성', model: MODEL_IDS.haiku, promptVersion: 'sms-v1', schemaVersion: 'sms-v1' },
  'textCompare.analyze': { label: '시험 변형 분석', model: MODEL_IDS.opus, promptVersion: 'text-compare-v1', schemaVersion: 'text-compare-v1' },
  'pdf.extractText': { label: 'PDF 텍스트 복원', model: MODEL_IDS.sonnet, promptVersion: 'pdf-extract-v1', schemaVersion: 'pdf-extract-v1' },
} as const

export type LlmTask = keyof typeof TASK_DEFINITIONS
export const LLM_CONFIG_VERSION = 'routing-v1'
export const TASK_IDS = Object.freeze(Object.keys(TASK_DEFINITIONS) as LlmTask[])
export function isLlmTask(value: string): value is LlmTask { return Object.hasOwn(TASK_DEFINITIONS, value) }
export function getTask(task: LlmTask) { return TASK_DEFINITIONS[task] }
export function getTaskCatalog() {
  return TASK_IDS.map((id) => Object.freeze({ id, ...TASK_DEFINITIONS[id] }))
}
// A complete task map makes adding an unbound task a type error. Never select
// a provider by guessing from the keys present in a deployment.
const OPENAI_MODELS = {
  'week.conceptCandidate': MODEL_IDS.sol,
  'week.conceptVerify': MODEL_IDS.sol,
  'book.mapSource': MODEL_IDS.luna, 'book.auditSource': MODEL_IDS.sol,
  'book.enrichMaterial': MODEL_IDS.luna, 'book.verifyLegacy': MODEL_IDS.sol,
  'vocab.gradeMeaning': MODEL_IDS.sol, 'week.gradeSubjective': MODEL_IDS.sol,
  'vocab.answerOcr': MODEL_IDS.sol, 'vocab.sheetName': MODEL_IDS.sol,
  'vocab.parsePdf': MODEL_IDS.sol, 'vocab.generateExamples': MODEL_IDS.luna, 'vocab.verifyExamples': MODEL_IDS.sol,
  'vocab.hint': MODEL_IDS.luna, 'vocab.enrich': MODEL_IDS.luna,
  'week.parseAnswers': MODEL_IDS.sol, 'examBank.parseQuestions': MODEL_IDS.sol,
  'examBank.extractExplanations': MODEL_IDS.sol, 'mockExam.parseMetadata': MODEL_IDS.sol,
  'mockExam.answerOcr': MODEL_IDS.sol, 'sms.write': MODEL_IDS.luna,
  'textCompare.analyze': MODEL_IDS.sol, 'pdf.extractText': MODEL_IDS.sol,
} satisfies Record<LlmTask, string>

export function configuredProvider(): LlmProvider {
  const provider = process.env.EDUNOTE_LLM_PROVIDER ?? 'anthropic'
  if (provider === 'anthropic' || provider === 'openai') return provider
  throw new Error('EDUNOTE_LLM_PROVIDER 설정을 확인해주세요.')
}
export function getDefaultTaskBindings(provider = configuredProvider()): Record<LlmTask, string> {
  if (provider === 'openai') return { ...OPENAI_MODELS }
  return Object.fromEntries(TASK_IDS.map((task) => [task, TASK_DEFINITIONS[task].model])) as Record<LlmTask, string>
}
