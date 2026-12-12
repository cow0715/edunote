import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const sdk = vi.hoisted(() => ({ create: vi.fn(), stream: vi.fn(), construct: vi.fn() }))
vi.mock('@anthropic-ai/sdk', () => ({
  default: class {
    constructor() { sdk.construct() }
    messages = { create: sdk.create, stream: sdk.stream }
  },
}))

import { buildFileBlock, callLlmText, callLlmTextDetailed, createLlmExecution, isContentFilterError, isTaskConfigured, llmCallKey, LlmError } from '../../src/lib/llm/client'
import { checkpointKey } from '@/lib/pdf-import/context'
import * as models from '../../src/lib/llm/models'
import { parseJsonObjectResponse } from '../../src/lib/llm/json'
import { createCallLimiter, withPdfWorkerContext, type PdfWorkerContext } from '../../src/lib/pdf-import/context'
import { BookBatchPending } from '@/lib/book-pdf/batch-policy'
import type { CallLlmOptions, LlmDetailedResult } from '@/lib/llm/types'

const response = (overrides: Record<string, unknown> = {}) => ({
  model: 'provider-resolved-snapshot', stop_reason: 'end_turn',
  content: [{ type: 'text', text: 'first' }, { type: 'thinking', thinking: 'private' }, { type: 'text', text: 'second' }],
  usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 200, cache_creation_input_tokens: 300 },
  ...overrides,
})

function workerContext() {
  const saved = new Map<string, unknown>()
  const controller = new AbortController()
  const context: PdfWorkerContext = { signal: controller.signal, concurrency: 2, execute: createCallLimiter(2),
    read: async <T>(key: string) => (saved.get(key) ?? null) as T | null,
    write: async (key, value) => { saved.set(key, value) }, stage: vi.fn() }
  return { context, saved, controller }
}

describe('worker integration with task routing', () => {
  it('keeps a manual retry identity stable across restarts and applies it only to its selected failed stage', async () => {
    const { context, saved } = workerContext(), execution = createLlmExecution(), id = '11111111-1111-4111-8111-111111111111'
    const options = { task: 'book.enrichMaterial', maxTokens: 1000, content: 'same verified source', execution } as const
    context.bookResume = { id, stage: 'enrichment' }
    context.batchCall = vi.fn(async (o: CallLlmOptions, key: string) => ({ text: '{"questions":[]}', finishReason: 'complete', stopReason: 'end_turn', usage: {},
      execution: { task: o.task, requestedModel: execution.taskBindings[o.task], configVersion: execution.configVersion, callKey: key } }) as LlmDetailedResult)
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    await withPdfWorkerContext({ ...context }, () => callLlmTextDetailed(options))
    expect(context.batchCall).toHaveBeenCalledOnce()
    const [actual, key] = vi.mocked(context.batchCall).mock.calls[0]
    expect(actual.bookAttempt).toBe(id); expect(key).not.toBe(llmCallKey(options, execution))
    expect(saved.has(key)).toBe(true)
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'book.mapSource' }))
    expect(vi.mocked(context.batchCall).mock.calls[1][0]).not.toHaveProperty('bookAttempt')
  })
  it('retains initial request keys when adding internal recovery metadata and never sends it to Anthropic', async () => {
    const execution = createLlmExecution()
    const options = { task: 'examBank.parseQuestions', maxTokens: 8192, content: 'source' } as const
    const oldKey = checkpointKey({ version: 2, ...options, execution: undefined, signal: undefined, configVersion: 'routing-v1:4aed6b2450f3', model: execution.taskBindings[options.task] })
    expect(llmCallKey(options, execution)).toBe(oldKey)
    expect(llmCallKey({ ...options, batchRetryGroup: oldKey }, execution)).toBe(oldKey)
    await callLlmTextDetailed({ ...options, execution, batchRetryGroup: oldKey })
    expect(sdk.create.mock.calls[0][0]).not.toHaveProperty('batchRetryGroup')
  })
  it('uses batch deliveries for books, exam parsing, explanations and vocabulary while leaving weekly and grading calls synchronous', async () => {
    sdk.create.mockResolvedValue(response({ content: [{ type: 'text', text: '{"groups":[]}' }] }))
    const options = { task: 'book.mapSource', maxTokens: 1000, content: 'source' } as const
    const delivery = await callLlmTextDetailed(options)
    sdk.create.mockClear()
    const { context } = workerContext()
    context.batchCall = vi.fn().mockResolvedValue(delivery)
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    expect(context.batchCall).toHaveBeenCalledTimes(1)
    expect(sdk.create).not.toHaveBeenCalled()
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'examBank.parseQuestions' }))
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'examBank.extractExplanations' }))
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'vocab.enrich' }))
    expect(context.batchCall).toHaveBeenCalledTimes(4)
    expect(sdk.create).not.toHaveBeenCalled()
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'week.parseAnswers' }))
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options, task: 'week.gradeSubjective' }))
    expect(sdk.create).toHaveBeenCalledTimes(2)
    expect(context.batchCall).toHaveBeenCalledTimes(4)
  })
  it('propagates batch suspension without making or caching a synchronous call', async () => {
    const { context, saved } = workerContext()
    context.batchCall = vi.fn().mockRejectedValue(new BookBatchPending())
    await expect(withPdfWorkerContext(context, () => callLlmTextDetailed({ task: 'book.auditSource', maxTokens: 4000, content: 'source' }))).rejects.toBeInstanceOf(BookBatchPending)
    expect(sdk.create).not.toHaveBeenCalled()
    expect(saved.size).toBe(0)
  })
  it('reuses complete JSON across executions but separates model changes', async () => {
    sdk.create.mockResolvedValue(response({ content: [{ type: 'text', text: '{"items":[1]}' }] }))
    const { context } = workerContext()
    const options = { task: 'book.mapSource', maxTokens: 1000, content: 'source' } as const
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    expect(sdk.create).toHaveBeenCalledTimes(1)
    expect(sdk.create.mock.calls[0][0].model).toBe(models.MODEL_IDS.haiku55)
    expect(sdk.create.mock.calls[0][1]).toEqual(expect.objectContaining({ timeout: 180_000, maxRetries: 0, signal: context.signal }))
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...options,
      execution: createLlmExecution({ 'book.mapSource': models.MODEL_IDS.opus55 }) }))
    expect(sdk.create).toHaveBeenCalledTimes(2)
  })

  it('does not reuse truncated output or cache warmups and respects lease loss', async () => {
    const { context, saved, controller } = workerContext()
    sdk.create.mockResolvedValue(response({ stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"items":[1]}' }] }))
    const options = { task: 'book.mapSource', maxTokens: 1000, content: 'source' } as const
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    await withPdfWorkerContext(context, () => callLlmTextDetailed(options))
    expect(saved.size).toBe(0)
    const warmup = { task: 'week.parseAnswers', phase: 'prewarm', maxTokens: 0, cacheBoundary: 0,
      content: [buildFileBlock('pdf', 'application/pdf')] } as const
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...warmup, content: [...warmup.content] }))
    await withPdfWorkerContext(context, () => callLlmTextDetailed({ ...warmup, content: [...warmup.content] }))
    expect(sdk.create).toHaveBeenCalledTimes(4)
    controller.abort(Error('lease lost'))
    await expect(withPdfWorkerContext(context, () => callLlmTextDetailed(options))).rejects.toThrow('lease lost')
    expect(sdk.create).toHaveBeenCalledTimes(4)
  })
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('ANTHROPIC_API_KEY', 'mock-key')
  sdk.create.mockResolvedValue(response())
  sdk.stream.mockReturnValue({ finalMessage: vi.fn().mockResolvedValue(response()) })
  vi.spyOn(console, 'log').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('task routing and isolation', () => {
  it('changes only textbook mapping/supplements and preserves deployed exam/weekly cache keys', () => {
    const execution = createLlmExecution()
    expect(execution.taskBindings['book.mapSource']).toBe(models.MODEL_IDS.haiku55)
    expect(execution.taskBindings['book.enrichMaterial']).toBe(models.MODEL_IDS.haiku55)
    expect(execution.taskBindings['book.auditSource']).toBe(models.MODEL_IDS.sonnet55)
    for (const task of ['week.parseAnswers','examBank.parseQuestions','examBank.extractExplanations'] as const) {
      expect(execution.taskBindings[task]).toBe(models.MODEL_IDS.sonnet)
      const options = { task, maxTokens: 1000, content: 'unchanged source' }
      expect(llmCallKey(options, execution)).toBe(checkpointKey({ version: 2, ...options, configVersion: 'routing-v1:4aed6b2450f3', model: models.MODEL_IDS.sonnet }))
    }
  })
  it('keeps legacy weekly checkpoints stable across concept-model overrides', () => {
    const original = createLlmExecution()
    const changed = createLlmExecution({ 'week.conceptVerify': models.MODEL_IDS.sonnet })
    const weekly = { task: 'week.parseAnswers', maxTokens: 1000, content: 'source' } as const
    const concept = { ...weekly, task: 'week.conceptVerify' } as const
    expect(llmCallKey(weekly, changed)).toBe(llmCallKey(weekly, original))
    expect(llmCallKey(concept, changed)).not.toBe(llmCallKey(concept, original))
  })
  it('prices Haiku prompt tiers using the sum of uncached and cached input', () => {
    const short = { inputTokens: 60_000, outputTokens: 1000, cacheReadTokens: 30_000, cacheWriteTokens: 10_000 }
    expect(models.estimateLlmCost(models.MODEL_IDS.haiku55, short)).toBeCloseTo(0.00805)
    expect(models.estimateLlmCost(models.MODEL_IDS.haiku55, { ...short, cacheReadTokens: 30_001 })).toBeCloseTo(0.04025005)
    expect(models.getModel(models.MODEL_IDS.haiku55)?.capabilities.temperature).toBe(false)
  })
  it('imports and checks pure helpers without creating a client or requiring a key', () => {
    vi.stubEnv('ANTHROPIC_API_KEY', '')
    expect(isTaskConfigured('vocab.gradeMeaning')).toBe(false)
    expect(parseJsonObjectResponse('{"ok":true}')).toEqual({ ok: true })
    expect(createLlmExecution().taskBindings['examBank.extractExplanations']).toBe('claude-sonnet-5')
    expect(sdk.construct).not.toHaveBeenCalled()
  })

  it('freezes each task binding and applies an override only to that execution', async () => {
    const override = { 'vocab.gradeMeaning': 'claude-sonnet-4-6' } as const
    const selected = createLlmExecution(override)
    const normal = createLlmExecution()
    expect(Object.isFrozen(selected)).toBe(true)
    expect(Object.isFrozen(selected.taskBindings)).toBe(true)
    expect(selected.taskBindings['vocab.answerOcr']).toBe('claude-sonnet-5')
    expect(normal.taskBindings['vocab.gradeMeaning']).toBe('claude-haiku-4-5-20251001')
    expect(selected.configVersion).not.toBe(normal.configVersion)
    await Promise.all([
      callLlmText({ task: 'vocab.gradeMeaning', execution: selected, maxTokens: 8192, content: 'grade' }),
      callLlmText({ task: 'vocab.gradeMeaning', execution: normal, maxTokens: 8192, content: 'grade' }),
    ])
    expect(sdk.create.mock.calls.map(([params]) => params.model)).toEqual(['claude-sonnet-4-6', 'claude-haiku-4-5-20251001'])
    expect(selected.calls).toHaveLength(1)
    expect(normal.calls).toHaveLength(1)
  })

  it('rejects unknown task and model overrides before any request', () => {
    expect(() => createLlmExecution({ 'vocab.gradeMeaning': 'made-up-model' })).toThrow(LlmError)
    expect(() => createLlmExecution({ unknown: 'claude-sonnet-5' } as never)).toThrow(LlmError)
    expect(sdk.create).not.toHaveBeenCalled()
  })
})

describe('Anthropic request preservation', () => {
  it('sends high-effort no-upfront thinking only for an explicitly controlled Sonnet 5.5 book image audit', async () => {
    await callLlmTextDetailed({ task: 'book.auditSource', maxTokens: 6000, content: 'original image comparison',
      reasoning: { type: 'between_tools', effort: 'high' } })
    expect(sdk.create.mock.calls[0][0]).toMatchObject({ model: models.MODEL_IDS.sonnet55, max_tokens: 6000,
      thinking: { type: 'between_tools' }, output_config: { effort: 'high' } })
    for (const task of ['book.mapSource', 'book.enrichMaterial', 'examBank.parseQuestions', 'week.parseAnswers'] as const) {
      await callLlmTextDetailed({ task, maxTokens: 6000, content: 'unchanged task' })
      expect(sdk.create.mock.lastCall![0]).not.toHaveProperty('thinking')
      expect(sdk.create.mock.lastCall![0]).not.toHaveProperty('output_config')
    }
  })
  it('separates controlled request identities without changing old identities and rejects unsupported reasoning routes before network', async () => {
    const execution = createLlmExecution(), old = { task: 'book.auditSource', maxTokens: 6000, content: 'same original evidence' } as const
    const controlled = { ...old, reasoning: { type: 'between_tools', effort: 'high' } } as const
    expect(llmCallKey(old, execution)).not.toBe(llmCallKey(controlled, execution))
    await expect(callLlmTextDetailed({ ...controlled, task: 'week.parseAnswers' })).rejects.toMatchObject({ kind: 'unsupported' })
    await expect(callLlmTextDetailed({ ...controlled, execution: createLlmExecution({ 'book.auditSource': models.MODEL_IDS.haiku55 }) }))
      .rejects.toMatchObject({ kind: 'unsupported' })
    expect(sdk.create).not.toHaveBeenCalled()
    expect(sdk.stream).not.toHaveBeenCalled()
  })
  it('preserves file order, cached prefix, output limit and omission of unsupported temperature', async () => {
    await callLlmText({
      task: 'week.parseAnswers', maxTokens: 8192, temperature: 0, cacheBoundary: 1,
      content: [buildFileBlock('pdf-data', 'application/pdf'), { type: 'text', text: 'rules' }, { type: 'text', text: 'only 3' }],
    })
    expect(sdk.create.mock.calls[0][0]).toEqual({
      model: 'claude-sonnet-5', max_tokens: 8192,
      messages: [{ role: 'user', content: [
        { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'pdf-data' } },
        { type: 'text', text: 'rules', cache_control: { type: 'ephemeral' } },
        { type: 'text', text: 'only 3' },
      ] }],
    })
  })

  it('uses the same task binding for zero-output prewarm and generated ranges', async () => {
    const execution = createLlmExecution({ 'examBank.parseQuestions': 'claude-sonnet-4-6' })
    const prefix = [buildFileBlock('pdf-data', 'application/pdf'), { type: 'text' as const, text: 'rules' }]
    await callLlmTextDetailed({ task: 'examBank.parseQuestions', execution, phase: 'prewarm', maxTokens: 0, cacheBoundary: 1, content: prefix })
    await callLlmText({ task: 'examBank.parseQuestions', execution, maxTokens: 8192, cacheBoundary: 1, content: [...prefix, { type: 'text', text: 'question 18' }] })
    const calls = sdk.create.mock.calls.map(([params]) => params)
    expect(calls.map((params) => params.model)).toEqual(['claude-sonnet-4-6', 'claude-sonnet-4-6'])
    expect(calls.map((params) => params.max_tokens)).toEqual([0, 8192])
    expect(calls[1].messages[0].content.slice(0, 2)).toEqual(calls[0].messages[0].content)
    expect(execution.calls.map((call) => call.phase)).toEqual(['prewarm', 'generate'])
  })

  it('preserves image serialization, supported sampling and buffered streaming with cancellation', async () => {
    const signal = new AbortController().signal
    const result = await callLlmTextDetailed({ task: 'vocab.sheetName', maxTokens: 512, temperature: 0, stream: true, signal, content: [buildFileBlock('image-data', 'image/png')] })
    expect(sdk.create).not.toHaveBeenCalled()
    expect(sdk.stream.mock.calls[0]).toEqual([{
      model: 'claude-haiku-4-5-20251001', max_tokens: 512, temperature: 0,
      messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'image-data' } }] }],
    }, { signal }])
    expect(result.text).toBe('first\nsecond')
    expect(result.execution.responseModel).toBe('provider-resolved-snapshot')
  })

  it('rejects incompatible capabilities and invalid limits before the SDK request', async () => {
    const original = models.getModel
    vi.spyOn(models, 'getModel').mockImplementation((id) => {
      const entry = original(id)
      return entry ? { ...entry, capabilities: { ...entry.capabilities, pdf: false } } : undefined
    })
    await expect(callLlmText({ task: 'week.parseAnswers', maxTokens: 8192, content: [buildFileBlock('pdf', 'application/pdf')] })).rejects.toMatchObject({ kind: 'unsupported' })
    await expect(callLlmText({ task: 'sms.write', maxTokens: 0, content: 'sms' })).rejects.toMatchObject({ kind: 'input_limit' })
    await expect(callLlmText({ task: 'sms.write', maxTokens: 32769, content: 'sms' })).rejects.toMatchObject({ kind: 'input_limit' })
    await expect(callLlmText({ task: 'sms.write', maxTokens: 20, content: 'sms', cacheBoundary: 0 })).rejects.toMatchObject({ kind: 'unsupported' })
    expect(() => buildFileBlock('svg', 'image/svg+xml')).toThrow(LlmError)
    expect(sdk.create).not.toHaveBeenCalled()
  })
})

describe('results, errors and telemetry', () => {
  it('retains raw truncation detection alongside its neutral finish reason', async () => {
    sdk.create.mockResolvedValue(response({ stop_reason: 'max_tokens' }))
    const result = await callLlmTextDetailed({ task: 'vocab.gradeMeaning', maxTokens: 8192, content: 'student private answer' })
    expect(result.stopReason).toBe('max_tokens')
    expect(result.finishReason).toBe('length')
    expect(result.usage).toEqual({ inputTokens: 100, outputTokens: 20, cacheReadTokens: 200, cacheWriteTokens: 300 })
    const log = vi.mocked(console.log).mock.calls[0][1] as string
    expect(log).not.toContain('student private answer')
    expect(JSON.parse(log).promptHash).toMatch(/^[a-f0-9]{64}$/)
    expect(JSON.parse(log)).toMatchObject({ promptVersion: 'vocab-grade-v1', schemaVersion: 'vocab-grade-v1' })
  })

  it('throws refusal for existing isolation paths and retains billed usage and actual model', async () => {
    const execution = createLlmExecution()
    sdk.create.mockResolvedValue(response({ stop_reason: 'refusal' }))
    const error = await callLlmText({ task: 'week.parseAnswers', execution, maxTokens: 8192, content: 'rules' }).catch((value: unknown) => value)
    expect(isContentFilterError(error)).toBe(true)
    expect(error).toMatchObject({ kind: 'refusal', usage: { inputTokens: 100 }, execution: { responseModel: 'provider-resolved-snapshot' } })
    expect(execution.calls).toHaveLength(1)
    expect(execution.calls[0]).toMatchObject({ finishReason: 'refusal', errorKind: 'refusal', usage: { outputTokens: 20 } })
    expect(isContentFilterError(new Error('Output blocked by content filtering'))).toBe(true)
  })

  it.each([
    [401, 'Error', 'authentication'], [429, 'Error', 'rate_limit'], [413, 'Error', 'input_limit'],
    [undefined, 'APIConnectionError', 'network'], [undefined, 'APIConnectionTimeoutError', 'timeout'], [undefined, 'APIUserAbortError', 'cancelled'],
  ])('classifies status %s / %s without adding retries', async (status, name, kind) => {
    const cause = Object.assign(new Error('provider failed'), { status, name })
    sdk.create.mockRejectedValue(cause)
    await expect(callLlmText({ task: 'sms.write', maxTokens: 512, content: 'rules' })).rejects.toMatchObject({ kind, usage: null })
    expect(sdk.create).toHaveBeenCalledTimes(1)
  })

  it('calculates cache pricing from distinct token buckets and keeps unavailable cost unknown', () => {
    expect(models.estimateLlmCost('claude-sonnet-5', { inputTokens: 1_000_000, outputTokens: 1_000_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 1_000_000 })).toBeCloseTo(14.7)
    expect(models.estimateLlmCost('unknown', { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 })).toBeNull()
    expect(models.estimateLlmCost('claude-sonnet-5', { inputTokens: 100, outputTokens: 20, cacheReadTokens: null, cacheWriteTokens: 0 })).toBeNull()
  })

  it('rejects browser imports before constructing a provider client', async () => {
    vi.resetModules()
    vi.stubGlobal('window', {})
    await expect(import('../../src/lib/llm/client')).rejects.toMatchObject({ kind: 'configuration' })
    expect(sdk.construct).not.toHaveBeenCalled()
  })
})
