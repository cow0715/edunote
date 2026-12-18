import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseExamBankPageRanged, parsePdfExplanationsHakpyungRanged, parsePdfExplanationsWithClaudeRanged } from '@/lib/llm/exam-bank'
import { createCallLimiter, withPdfWorkerContext, type PdfWorkerContext } from '@/lib/pdf-import/context'
import type { CallLlmOptions, ProviderResult } from '@/lib/llm/types'
import { LlmError } from '@/lib/llm/errors'

const mock = vi.hoisted(() => ({
  call: vi.fn<(options: CallLlmOptions) => Promise<ProviderResult>>(),
  usage: vi.fn(),
}))
vi.mock('@/lib/llm/providers/anthropic', () => ({ callAnthropic: mock.call, isAnthropicConfigured: () => true }))
vi.mock('@/lib/llm/providers/openai', () => ({ callOpenAI: mock.call, isOpenAIConfigured: () => true }))
vi.mock('@/lib/costs/record', () => ({ recordUsage: mock.usage }))

function scope(options: CallLlmOptions) {
  const instruction = Array.isArray(options.content) && options.content.at(-1)
  if (!instruction || instruction.type !== 'text') throw Error('Missing final scope')
  return instruction.text.match(/출력하세요: ([\d, ]+)번/)![1].split(', ').map(Number)
}
function scopes() { return mock.call.mock.calls.map(([options]) => scope(options)) }
function question(n: number) {
  return { question_number: n, question_type: 'purpose', question_text: `질문 ${n}`, passage: n >= 41 ? 'Shared text' : `Text ${n}`,
    choices: ['① one', '② two', '③ three', '④ four', '⑤ five'], answer: 'ignored' }
}
function explanation(n: number) {
  return { question_number: n, intent: '의도', translation: '해석', solution: `풀이 ${n}`, vocabulary: 'word 뜻' }
}
function response(data: unknown, finishReason: ProviderResult['finishReason'] = 'complete'): ProviderResult {
  return {
    text: typeof data === 'string' ? data : JSON.stringify(data),
    usage: { inputTokens: 10, outputTokens: 20, cacheReadTokens: 0, cacheWriteTokens: 0 },
    finishReason, stopReason: finishReason, responseModel: null,
  }
}
function success(options: CallLlmOptions) {
  const numbers = scope(options)
  return response(options.task === 'examBank.parseQuestions' ? numbers.map(question) : numbers.map(explanation))
}
function worker(concurrency = 2): PdfWorkerContext {
  const saved = new Map<string, unknown>()
  return {
    signal: new AbortController().signal, concurrency, execute: createCallLimiter(concurrency),
    read: async <T>(key: string) => (saved.get(key) as T | undefined) ?? null,
    write: async (key, value) => { saved.set(key, value) }, stage: async () => {},
  }
}
const questions = () => parseExamBankPageRanged('encoded-pdf', 'application/pdf', { grouped: true })
const explanations = (expectedNumbers?: number[]) =>
  parsePdfExplanationsWithClaudeRanged(new ArrayBuffer(2), { grouped: true, expectedNumbers })

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  mock.call.mockReset().mockImplementation(async (options) => success(options))
  mock.usage.mockClear()
})
afterEach(() => { vi.restoreAllMocks() })

describe('기출 묶음 처리', () => {
  it('선지 번호가 뒤섞인 한 문항만 다시 읽는다', async () => {
    mock.call.mockImplementationOnce(async options => response(scope(options).map(n => {
      const item = question(n)
      if (n === 20) item.choices[2] = '② three'
      return item
    })))
    const parsed = await questions()
    expect(scopes().filter(group => group.length === 1)).toEqual([[20]])
    expect(parsed.items.find(item => item.question_number === 20)?.choices).toEqual(question(20).choices)
  })

  it('예열 없이 문제 6회와 해설 8회만 사용하고 실제 호출당 사용량을 한 번 기록한다', async () => {
    const parsed = await questions()
    expect(parsed.calls.map((call) => call.range)).toEqual([[18,23],[24,29],[30,35],[36,40],[41,42],[43,45]])
    expect(parsed.items.map((item) => item.question_number)).toEqual(Array.from({ length: 28 }, (_, i) => 18 + i))
    expect(parsed.items.every((item) => !item.answer)).toBe(true)
    const solved = await explanations()
    expect(solved.calls.map((call) => call.range)).toEqual([[18,21],[22,25],[26,29],[30,33],[34,37],[38,40],[41,42],[43,45]])
    expect(solved.items).toHaveLength(28)
    expect(mock.call).toHaveBeenCalledTimes(14)
    expect(mock.usage).toHaveBeenCalledTimes(14)
    const prefixes = new Map<string, unknown>()
    for (const [options] of mock.call.mock.calls) {
      expect(options.maxRetries).toBe(0)
      expect(options.phase).not.toBe('prewarm')
      expect(options.cacheBoundary).toBe(1)
      const prefix = options.content.slice(0, 2)
      if (!prefixes.has(options.task)) prefixes.set(options.task, prefix)
      expect(prefix).toEqual(prefixes.get(options.task))
    }
  })

  it('학평 해설은 연결할 번호만 요청하고 같은 번호를 한 번만 사용한다', async () => {
    expect((await explanations([])).items).toEqual([])
    const result = await parsePdfExplanationsHakpyungRanged(new ArrayBuffer(2), { grouped: true, expectedNumbers: [45,18,21,41,18] })
    expect(scopes()).toEqual([[18,21],[41],[45]])
    expect(result.items.map((item) => item.question_number)).toEqual([18,21,41,45])
  })

  it('누락·중복·불완전한 문항만 복구하고 다른 범위의 응답으로 정상 항목을 덮어쓰지 않는다', async () => {
    mock.call.mockImplementation(async (options) => {
      const numbers = scope(options)
      if (numbers[0] === 30) return response([question(30), question(31), question(31), { ...question(32), choices: [] }, question(34), question(35)])
      if (numbers[0] === 31) return response([...numbers.map(question), { ...question(30), passage: '오염' }])
      return success(options)
    })
    const result = await questions()
    expect(scopes()).toContainEqual([31,32,33])
    expect(mock.call).toHaveBeenCalledTimes(7)
    expect(result.items).toHaveLength(28)
    expect(result.items.find((item) => item.question_number === 30)?.passage).toBe('Text 30')
    expect(result.issues).toEqual([])
  })

  it('도표의 잘못된 영역만 재요청하고 원본 페이지와 빈 지문을 보존한다', async () => {
    const chart = { ...question(25), question_type: 'chart', needs_source_image: true, passage: '', source_page: 3 }
    mock.call.mockImplementation(async (options) => {
      const numbers = scope(options)
      if (numbers[0] === 24) return response(numbers.map((n) => n === 25 ? { ...chart, source_bbox: { x: 2 } } : question(n)))
      if (numbers[0] === 25) return response([{ ...chart, source_bbox: null }])
      return success(options)
    })
    const result = await questions()
    expect(scopes()).toContainEqual([25])
    expect(result.items.find((item) => item.question_number === 25)).toMatchObject({ ...chart, source_bbox: null, answer: '' })
  })

  it('공유 해석 불일치는 함께 복구하고, 공백만 다른 경우에는 그대로 사용한다', async () => {
    mock.call.mockResolvedValueOnce(response([explanation(41), { ...explanation(42), translation: '다른 해석' }]))
      .mockResolvedValueOnce(response([explanation(41), { ...explanation(42), translation: ' 해석\n' }]))
    const result = await explanations([41,42])
    expect(scopes()).toEqual([[41,42],[41,42]])
    expect(result.issues).toEqual([])
  })

  it.each(['length', 'invalid_json', 'refusal', 'empty'])('%s 응답은 쪼개고 재시작 시 유료 재요청을 막는다', async (kind) => {
    const context = worker(1)
    const full = [18,19,20,21].map(explanation)
    mock.call.mockResolvedValueOnce(kind === 'length' ? response(full, 'length') :
      kind === 'refusal' ? response('', 'refusal') : kind === 'empty' ? response([]) : response(JSON.stringify(full).slice(0, -1)))
    const parse = () => explanations([18,19,20,21])
    const result = await withPdfWorkerContext(context, parse)
    expect(scopes()).toEqual([[18,19,20,21],[18,19],[20,21]])
    expect(result.items).toEqual(full)
    expect(result.calls).toHaveLength(3)
    const replay = await withPdfWorkerContext({ ...context, cacheOnly: true }, parse)
    expect(replay).toEqual(result)
    expect(mock.call).toHaveBeenCalledTimes(3)
    expect(mock.usage).toHaveBeenCalledTimes(3)
  })

  it('세 번 뒤에도 불완전한 번호만 검토 대상으로 남긴다', async () => {
    mock.call.mockImplementation(async (options) => response(scope(options).map((n) =>
      n === 19 ? { ...explanation(n), solution: ' ' } : explanation(n))))
    const result = await explanations([18,19,20])
    expect(scopes()).toEqual([[18,19,20],[19],[19]])
    expect(result.items).toEqual([explanation(18), explanation(20)])
    expect(result.skippedNumbers).toEqual([19])
    expect(result.issues).toMatchObject([{ stage: 'explanations', code: 'invalid_fields', attempts: 3, question_number: 19 }])
  })

  it('관리자 키 오류는 문항 복구로 전환하지 않고 후속 전송을 중단한다', async () => {
    mock.call.mockRejectedValueOnce(new LlmError('authentication', 'bad credentials'))
    await expect(questions()).rejects.toMatchObject({ kind: 'authentication' })
    expect(mock.call).toHaveBeenCalledTimes(1)
  })

  it('전체 요청 수와 관계없이 동시에 최대 네 건만 처리한다', async () => {
    let active = 0, peak = 0
    mock.call.mockImplementation(async (options) => {
      peak = Math.max(peak, ++active)
      await new Promise((resolve) => setTimeout(resolve, 1))
      active--
      return success(options)
    })
    await withPdfWorkerContext(worker(12), () => explanations())
    expect(peak).toBe(4)
  })
})
