import { buildFileBlock, callLlmTextDetailed, createLlmExecution, llmCallKey } from './client'
import { isContentFilterError, LlmError } from './errors'
import type { ExamRecoveryOptions } from './exam-bank-recovery'
import type { RangedCallStats } from './ranged'
import type { CallLlmOptions, LlmExecution } from './types'
import { checkpointKey, getPdfWorkerContext, reportPdfStage } from '../pdf-import/context'
import { settlePdfBatchCalls } from '../pdf-import/batch-policy'
import type { ExamImportExclusion, ExamImportIssue } from '../pdf-import/exam-completeness'

type Stage = ExamImportIssue['stage']
type Problem = Pick<ExamImportIssue, 'code' | 'reason'>
type FailedGroup = { problem: Problem; call?: RangedCallStats }
type Entry = Record<string, unknown>
const MAX_ATTEMPTS = 3

// 41–42 and 43–45 each share one source passage. Keep these sets intact
// initially, even if a larger range could accommodate an extra question.
function planGroups(stage: Stage, numbers: number[]) {
  const wanted = new Set(numbers)
  const ends = stage === 'questions' ? [23, 29, 35, 40, 42, 45] : [21, 25, 29, 33, 37, 40, 42, 45]
  let start = 18
  return ends.map((end) => {
    const group = []
    for (; start <= end; start++) if (wanted.has(start)) group.push(start)
    return group
  }).filter((group) => group.length)
}

function readEntries(text: string): unknown[] | null {
  // Repairing a partial array could publish a fragment of the final question.
  try {
    const value: unknown = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''))
    return Array.isArray(value) ? value : null
  } catch { return null }
}

function matches(entry: unknown, number: number): entry is Entry {
  if (!entry || typeof entry !== 'object' || !('question_number' in entry)) return false
  return entry.question_number === number || (typeof entry.question_number === 'string' && entry.question_number.trim() === String(number))
}

// The client already checkpoints complete, nonempty responses. A small failure
// receipt also makes the split/repair tree reproducible after a worker restart.
async function requestGroup(
  request: CallLlmOptions, execution: LlmExecution, range: [number, number],
): Promise<FailedGroup | { entries: unknown[]; call: RangedCallStats }> {
  const context = getPdfWorkerContext()
  const key = context && checkpointKey({ examGroupFailure: 1, call: llmCallKey(request, execution) })
  if (context && key) {
    context.signal.throwIfAborted()
    const saved = await context.read<FailedGroup>(key)
    context.signal.throwIfAborted()
    if (saved) return saved
  }

  let failure: FailedGroup
  try {
    const response = await callLlmTextDetailed(request)
    const call = { ...response.usage, stopReason: response.stopReason, ms: response.execution.durationMs, range }
    if (response.finishReason !== 'complete') {
      failure = { call, problem: { code: 'truncated', reason: '출력이 끝까지 완료되지 않았습니다.' } }
    } else {
      const entries = readEntries(response.text)
      if (entries?.length) return { entries, call }
      failure = { call, problem: entries
        ? { code: 'missing', reason: '응답에 요청한 문항 번호가 없습니다.' }
        : { code: 'invalid_json', reason: '응답을 완전한 JSON 배열로 읽을 수 없습니다.' } }
    }
  } catch (error) {
    // Cancellation, lease loss and transport errors must stop dispatch.
    if (!isContentFilterError(error)) throw error
    failure = { problem: { code: 'refusal', reason: 'AI가 콘텐츠 필터로 응답을 거절했습니다.' } }
    if (error instanceof LlmError && error.usage) {
      failure.call = { ...error.usage, ms: error.execution?.durationMs ?? 0, stopReason: 'refusal', range }
    }
  }
  if (context && key && !context.cacheOnly) {
    context.signal.throwIfAborted()
    await context.write(key, failure)
  }
  return failure
}

export async function recoverGroupedExamEntries<T>(options: ExamRecoveryOptions<T>) {
  const stage: Stage = options.task === 'examBank.parseQuestions' ? 'questions' : 'explanations'
  const groups = planGroups(stage, options.numbers)
  const execution = options.execution ?? createLlmExecution()
  const files = options.files.map((file) => buildFileBlock(file.fileData, file.mimeType))
  const sharedField = stage === 'questions' ? 'passage' : 'translation'
  const prompt = options.prompt + `\n41~42번, 43~45번은 각 세트의 공통 ${sharedField} 전문을 각 번호에 동일하게 넣으세요. 한 번호만 요청해도 생략하지 마세요.`
  const items = new Map<number, T>()
  const issues = new Map<number, ExamImportIssue>()
  const exclusions = new Map<number, ExamImportExclusion>()
  const calls: RangedCallStats[][] = groups.map(() => [])
  let stopped = false

  async function runGroup(index: number) {
    const group = groups[index]
    const shared = new Map<number, string>()
    const attempts = new Map<number, number>()
    let pending = [group]
    for (let round = 1; pending.length && round <= MAX_ATTEMPTS; round++) {
      const next: number[][] = []
      for (const numbers of pending) {
        if (stopped) return
        const scope = numbers.join(', ')
        const repair = round === 1 ? '' : `\n[복구 ${round - 1}/${MAX_ATTEMPTS - 1}] 해당 번호와 공유 지문을 원본에서 다시 확인하세요. 필드를 빠뜨리지 말고 JSON 배열만 출력하세요. 원본에 없는 내용은 만들지 마세요.`
        if (repair) await reportPdfStage(`${stage === 'questions' ? '문제' : '해설'} ${scope}번 복구 중 (${round}/${MAX_ATTEMPTS})`)
        const result = await requestGroup({
          task: options.task, execution, maxRetries: 0, stream: true, cacheBoundary: files.length,
          maxTokens: numbers.length === 1 ? options.maxTokens : stage === 'questions' ? 16384 : 24576,
          content: [...files, { type: 'text', text: prompt }, { type: 'text',
            text: `[범위 지시] 이번 호출에서는 다음 번호의 문항만 추출해 출력하세요: ${scope}번. 각 번호를 한 번씩만 반환하세요.${repair}` }],
        }, execution, [numbers[0], numbers[numbers.length - 1]])
        if (result.call) calls[index].push(result.call)
        for (const n of numbers) attempts.set(n, (attempts.get(n) ?? 0) + 1)

        if ('problem' in result) {
          for (const n of numbers) fail(n, result.problem)
          const middle = Math.ceil(numbers.length / 2)
          next.push(numbers.slice(0, middle))
          if (middle < numbers.length) next.push(numbers.slice(middle))
          continue
        }

        for (const n of numbers) {
          const entries = result.entries.filter((entry): entry is Entry => matches(entry, n))
          if (entries.length !== 1) {
            fail(n, { code: 'missing', reason: entries.length ? '같은 번호의 결과가 중복됐습니다.' : '응답에 요청한 문항 번호가 없습니다.' })
            continue
          }
          const entry = entries[0]
          const inspected = options.inspect(entry)
          if ('reason' in inspected) {
            fail(n, { code: 'invalid_fields', reason: inspected.reason })
            continue
          }
          issues.delete(n)
          if ('exclusion' in inspected) exclusions.set(n, { question_number: n, reason: inspected.exclusion })
          else {
            items.set(n, inspected.item)
            if (n >= 41) shared.set(n, String(entry[sharedField]).replace(/\s+/g, ' ').trim())
          }
        }
        const missing = numbers.filter((n) => issues.has(n))
        if (missing.length) next.push(missing)
      }

      // Compare across all split responses as well as within one response.
      if (shared.size && (new Set(shared.values()).size > 1 || [...shared.values()].includes(''))) {
        for (const n of group) fail(n, { code: 'invalid_fields', reason: '장문 문항의 공유 지문 또는 해석이 비어 있거나 서로 다릅니다.' })
        pending = [group]
      } else pending = next
    }

    function fail(n: number, problem: Problem) {
      items.delete(n)
      shared.delete(n)
      exclusions.delete(n)
      issues.set(n, { ...problem, stage, question_number: n, attempts: attempts.get(n) ?? 0 })
    }
  }

  // The first real request primes the shared prefix. Drain started calls on
  // failure and leave the worker limiter free for the client's checkpointCall.
  if (groups.length) await runGroup(0)
  let cursor = 1
  const concurrency = Math.min(4, getPdfWorkerContext()?.concurrency ?? 3)
  await settlePdfBatchCalls(Array.from({ length: concurrency }, async () => {
    try {
      while (!stopped && cursor < groups.length) await runGroup(cursor++)
    } catch (error) {
      stopped = true
      throw error
    }
  }))

  const ordered = groups.flat()
  const skippedNumbers = ordered.filter((n) => issues.has(n))
  return {
    items: ordered.filter((n) => items.has(n)).map((n) => items.get(n)!),
    calls: calls.flat(), issues: skippedNumbers.map((n) => issues.get(n)!),
    excludedQuestions: ordered.filter((n) => exclusions.has(n)).map((n) => exclusions.get(n)!),
    skippedNumbers,
  }
}
