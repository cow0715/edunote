import { PDFDocument } from 'pdf-lib'
import { callLlmText, createLlmExecution, estimateLlmCost, isTaskConfigured, type LlmExecution } from '../src/lib/llm/client'
import { getDefaultTaskBindings, type LlmTask } from '../src/lib/llm/tasks'
import { gradeVocabItemsDetailed } from '../src/lib/llm/vocab'
import { gradeSubjectiveAnswers } from '../src/lib/llm/week'
import { CASES } from './vocab-grading-cases'

const checks = {
  smoke: { task: 'sms.write', inputTokens: 100, outputTokens: 32 },
  vocab: { task: 'vocab.gradeMeaning', inputTokens: 5000, outputTokens: 3000 },
  pdf: { task: 'pdf.extractText', inputTokens: 2000, outputTokens: 256 },
  grading: { task: 'week.gradeSubjective', inputTokens: 4000, outputTokens: 1000 },
} satisfies Record<string, { task: LlmTask; inputTokens: number; outputTokens: number }>
type Check = keyof typeof checks

async function verify(check: Check, execution: LlmExecution) {
  if (check === 'vocab') {
    const items = CASES.map(({ number, english_word, correct_answer, student_answer }) =>
      ({ number, english_word, correct_answer, student_answer }))
    const { results } = await gradeVocabItemsDetailed(items, undefined, { execution })
    const grades = new Map(results.map(row => [row.number, row.is_correct]))
    if (results.length !== items.length || grades.size !== items.length ||
      items.some(item => typeof grades.get(item.number) !== 'boolean')) return false
    // These labels are provisional. Report disagreements separately from malformed results.
    const differences = CASES.filter(row => row.expected !== grades.get(row.number)).map(row => row.number)
    console.log({ cases: items.length, provisionalDisagreements: differences })
    return true
  }
  if (check === 'grading') {
    const question = { question_number: 1, sub_label: null, correct_answer_text: 'blue',
      grading_criteria: 'blue만 정답으로 인정', question_text: 'Write the English word for 파란색.' }
    const results = await gradeSubjectiveAnswers([question], ['blue', 'red'].map((answer, i) => ({
      question_number: 1, sub_label: null, week_score_id: String(i), exam_question_id: 'q1',
      student_name: 'Sample' + i, student_answer_text: answer,
    })), { execution })
    return results.length === 2 && ['0', '1'].every(id => results.some(row =>
      row.week_score_id === id && !row.grading_failure && !row.needs_review && row.is_correct === (id === '0')))
  }
  if (check === 'pdf') {
    const pdf = await PDFDocument.create()
    pdf.addPage().drawText('EDUNOTE-7391', { x: 50, y: 700 })
    const data = await pdf.saveAsBase64()
    const text = await callLlmText({ task: 'pdf.extractText', execution, maxTokens: 256,
      content: [{ type: 'pdf', data, mimeType: 'application/pdf' }, { type: 'text', text: 'Return only the code printed on this page.' }] })
    return text.trim() === 'EDUNOTE-7391'
  }
  return (await callLlmText({ task: 'sms.write', execution, maxTokens: 32, content: 'Reply with only EDUNOTE_OK' })).trim() === 'EDUNOTE_OK'
}

export async function runLlmCheck(args: string[]) {
  const [name, flag] = args
  if (!Object.hasOwn(checks, name) || args.length > 2 || (flag !== undefined && flag !== '--live')) {
    throw new Error('Invalid check or flag')
  }
  const check = name as Check
  const { task, inputTokens, outputTokens } = checks[check]
  const model = getDefaultTaskBindings('openai')[task]
  const estimatedUSD = estimateLlmCost(model, { inputTokens, outputTokens, cacheReadTokens: 0, cacheWriteTokens: 0 })
  const live = flag === '--live'
  console.log({ check, task, model, inputTokens, outputTokens, estimatedUSD, maxRequests: live ? 1 : 0 })
  if (!live) {
    console.log('무료 미리보기. 실제 유료 호출은 --live 옵션이 필요합니다.')
    return
  }
  if (process.env.EDUNOTE_LLM_PROVIDER !== 'openai' || estimatedUSD === null || estimatedUSD > 0.10) {
    throw new Error('Provider or estimate rejected')
  }
  const execution = createLlmExecution()
  if (!isTaskConfigured(task, execution) || execution.taskBindings[task] !== model) throw new Error('Invalid configuration')
  // Standalone CLI only. Bound actual HTTP attempts even if an SDK adds retries.
  const send = globalThis.fetch
  let attempts = 0
  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (++attempts > 1 || url !== 'https://api.openai.com/v1/responses') throw new Error('Request blocked')
    return send(input, { ...init, redirect: 'error' })
  }
  try {
    const passed = await verify(check, execution)
    const call = execution.calls[0]
    if (!passed || execution.calls.length !== 1 || call.finishReason !== 'complete' || !call.usage ||
        estimateLlmCost(model, call.usage) === null) throw new Error('Invalid result')
    console.log('검증 통과')
  } finally {
    globalThis.fetch = send
    const usage = execution.calls[0]?.usage
    console.log({ attempts, usage, usageBasedUSD: usage ? estimateLlmCost(model, usage) : null })
  }
}
