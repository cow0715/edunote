import { runLlmCheck } from '../../scripts/llm-check'
import { CASES } from '../../scripts/vocab-grading-cases'
import { createPdfBatchProvider } from '@/lib/pdf-import/batch-provider'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callLlmText, callLlmTextDetailed, createLlmExecution, isTaskConfigured, llmCallKey } from '@/lib/llm/client'
import { getModel, MODEL_IDS, estimateLlmCost } from '@/lib/llm/models'
import { TASK_IDS } from '@/lib/llm/tasks'
import { buildOpenAIRequest } from '@/lib/llm/providers/openai'
import { recordUsage } from '@/lib/costs/record'
import { newPdfRoute, readPdfRoute } from '@/lib/pdf-import/routing'
import { withPdfWorkerContext, type PdfWorkerContext } from '@/lib/pdf-import/context'
import { createOpenAIPdfBatchProvider, type OpenAIBatchRequest } from '@/lib/pdf-import/openai-batch'
import { batchCostReservation } from '@/lib/pdf-import/cost-policy'

vi.mock('@/lib/costs/record', () => ({ recordUsage: vi.fn() }))

const http = vi.fn<typeof fetch>()
const task = 'week.parseAnswers'
const request = { task, maxTokens: 2000, content: 'source' } as const
const response = {
  id: 'resp_mock', object: 'response', model: 'gpt-6.2-sol', status: 'completed',
  output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '{"ok":true}' }] }],
  usage: { input_tokens: 12000, input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 7000 },
    output_tokens: 500, output_tokens_details: { reasoning_tokens: 400 } },
}
const normalized = { inputTokens: 1000, outputTokens: 500, cacheReadTokens: 4000, cacheWriteTokens: 7000 }
beforeEach(() => {
  vi.clearAllMocks()
  http.mockReset()
  vi.stubEnv('EDUNOTE_LLM_PROVIDER', 'openai')
  vi.stubEnv('OPENAI_API_KEY', 'unit-test')
  vi.stubEnv('ANTHROPIC_API_KEY', '')
  vi.stubGlobal('fetch', Object.assign(http, { Response }))
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
describe('OpenAI Responses via SDK, with HTTP intercepted', () => {
  it('routes the complete task catalog to Responses, with no cross-provider retry', async () => {
    http.mockImplementation(async () => Response.json(response))
    for (const id of TASK_IDS) {
      expect(isTaskConfigured(id)).toBe(true)
      await callLlmText({ ...request, task: id })
    }
    expect(http).toHaveBeenCalledTimes(TASK_IDS.length)
    expect(TASK_IDS).toEqual(expect.arrayContaining(['week.conceptCandidate', 'week.conceptVerify']))
    for (const [url, init] of http.mock.calls) {
      expect(String(url)).toBe('https://api.openai.com/v1/responses')
      expect(JSON.parse(String(init?.body))).toMatchObject({ store: false, model: expect.stringMatching(/^gpt-6/) })
    }
    vi.stubEnv('OPENAI_API_KEY', '')
    vi.stubEnv('ANTHROPIC_API_KEY', 'test')
    await expect(callLlmText(request)).rejects.toMatchObject({ kind: 'configuration' })
    expect(http).toHaveBeenCalledTimes(TASK_IDS.length)
  })
  it('preserves PDF/image order, marks the stable prefix and counts cache and reasoning exactly once', async () => {
    http.mockResolvedValueOnce(Response.json(response))
    const result = await callLlmTextDetailed({ ...request, temperature: 0.2, content: [
      { type: 'pdf', mimeType: 'application/pdf', data: 'UERG' },
      { type: 'image', mimeType: 'image/png', data: 'SU1H' },
      { type: 'text', text: 'fixed' }, { type: 'text', text: 'varying' },
    ], cacheBoundary: 2 })
    const body = JSON.parse(String(http.mock.calls[0][1]?.body))
    expect(body.input[0].content).toEqual([
      { type: 'input_file', filename: 'source-1.pdf', file_data: 'data:application/pdf;base64,UERG' },
      { type: 'input_image', image_url: 'data:image/png;base64,SU1H', detail: 'high' },
      { type: 'input_text', text: 'fixed', prompt_cache_breakpoint: { mode: 'explicit' } },
      { type: 'input_text', text: 'varying' },
    ])
    expect(body).not.toHaveProperty('temperature')
    expect(body).toMatchObject({ max_output_tokens: 4048, prompt_cache_options: { mode: 'explicit' } })
    expect(result).toMatchObject({ text: '{"ok":true}', finishReason: 'complete', usage: normalized, execution: { provider: 'openai' } })
    expect(recordUsage).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai', ...normalized }))
    expect(estimateLlmCost(MODEL_IDS.sol, normalized)).toBeCloseTo(.0249, 7)
    expect(estimateLlmCost(MODEL_IDS.sol, { ...normalized, inputTokens: 300000 })).toBeCloseTo(1.2433, 7)
  })
  it('keeps cutoffs, refusals and invalid responses out of domain parsers', async () => {
    const partial = { ...response, status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }
    http.mockResolvedValueOnce(Response.json(partial)).mockResolvedValueOnce(Response.json(partial))
      .mockResolvedValueOnce(Response.json({ ...response, output: [{ type: 'message', content: [{ type: 'refusal' }] }] }))
      .mockResolvedValueOnce(Response.json({ ...response, usage: null }))
    await expect(callLlmTextDetailed(request)).resolves.toMatchObject({ finishReason: 'length', stopReason: 'max_tokens', text: '' })
    await expect(callLlmText(request)).rejects.toMatchObject({ kind: 'input_limit' })
    await expect(callLlmText(request)).rejects.toMatchObject({ kind: 'refusal' })
    await expect(callLlmText(request)).rejects.toMatchObject({ kind: 'provider' })
    expect(recordUsage).toHaveBeenCalledTimes(3)
  })
  it('handles final stream events and rejects a lost terminal event', async () => {
    const stream = (event: unknown) => new Response('data: ' + JSON.stringify(event) + '\n\n', { headers: { 'Content-Type': 'text/event-stream' } })
    http.mockResolvedValueOnce(stream({ type: 'response.completed', response }))
      .mockResolvedValueOnce(stream({ type: 'response.output_text.delta', delta: 'partial' }))
    await expect(callLlmText({ ...request, stream: true })).resolves.toBe('{"ok":true}')
    await expect(callLlmText({ ...request, stream: true })).rejects.toMatchObject({ kind: 'network' })
  })
  it('maps rate limits and cancellation without leaking content or replaying', async () => {
    http.mockResolvedValueOnce(Response.json({ error: { message: 'private' } }, { status: 429 }))
    await expect(callLlmText(request)).rejects.toMatchObject({ kind: 'rate_limit', message: expect.not.stringContaining('private') })
    await expect(callLlmText({ ...request, signal: AbortSignal.abort() })).rejects.toMatchObject({ kind: 'cancelled' })
    expect(http).toHaveBeenCalledOnce()
  })
  it('pins the worker route, preserves legacy jobs, scopes the checkpoint and rejects invalid bindings', async () => {
    const kind = 'bank_questions', route = newPdfRoute(kind)
    expect(route.grouped).toBe(true)
    expect(readPdfRoute({ kind, payload: {} })).toMatchObject({ grouped: false, provider: 'anthropic' })
    const initial = createLlmExecution()
    expect(llmCallKey(request, initial)).toBe(llmCallKey(request, createLlmExecution({ 'sms.write': MODEL_IDS.terra })))
    expect(llmCallKey(request, initial)).not.toBe(llmCallKey(request, createLlmExecution({ [task]: MODEL_IDS.terra })))
    vi.stubEnv('EDUNOTE_LLM_PROVIDER', 'anthropic')
    const context = { route: readPdfRoute({ kind, payload: { llmRoute: JSON.parse(JSON.stringify(route)) } }) } as PdfWorkerContext
    expect(await withPdfWorkerContext(context, async () => createLlmExecution().taskBindings['examBank.parseQuestions'])).toBe(MODEL_IDS.sol)
    expect(() => readPdfRoute({ kind, payload: { llmRoute: { ...route, provider: 'anthropic' } } })).toThrow()
  })
  it('blocks foreign executions, model overrides and unrelated tasks before worker I/O', async () => {
    const route = newPdfRoute('week_answers', 'openai')
    const context = { route, signal: new AbortController().signal } as PdfWorkerContext
    for (const model of [MODEL_IDS.sonnet55, MODEL_IDS.terra]) {
      const execution = createLlmExecution({ [task]: model })
      await expect(withPdfWorkerContext(context, () => callLlmTextDetailed({ ...request, execution }))).rejects.toThrow(/PDF/)
    }
    await expect(withPdfWorkerContext(context, () => callLlmTextDetailed({ ...request, task: 'sms.write' }))).rejects.toThrow(/PDF/)
    expect(http).not.toHaveBeenCalled()
  })
  it('uploads a nonstreaming JSONL request after counting, and reads the result and error files by custom ID', async () => {
    const provider = createOpenAIPdfBatchProvider(new AbortController().signal)
    const body = buildOpenAIRequest({ ...request, task: 'book.auditSource', stream: true,
      reasoning: { type: 'between_tools', effort: 'high' } }, getModel(MODEL_IDS.sol)!)
    const line: OpenAIBatchRequest = { custom_id: 'key', method: 'POST', url: '/v1/responses', body }
    http.mockResolvedValueOnce(Response.json({ input_tokens: 1000 }))
      .mockResolvedValueOnce(Response.json({ id: 'file_1' }))
      .mockResolvedValueOnce(Response.json({ id: 'batch_1' }))
      .mockResolvedValueOnce(Response.json({ id: 'batch_1', status: 'completed', output_file_id: 'file_2', error_file_id: 'file_3' }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ custom_id: 'key2', response: { status_code: 200, body: response } })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ custom_id: 'key', error: { code: 'batch_expired' } })))
    expect(await provider.countTokens!(line)).toBe(1000)
    expect(batchCostReservation(MODEL_IDS.sol, 1000, body.max_output_tokens!)).toMatchObject({ maxOutputTokens: 10192, inputLimit: 1356 })
    const batch = await provider.create([line, { ...line, custom_id: 'key2' }])
    const form = http.mock.calls[1][1]!.body as FormData
    const rows = (await (form.get('file') as File).text()).trim().split('\n')
    expect(JSON.parse(rows[0])).toEqual(line)
    expect(body).not.toHaveProperty('stream')
    expect(body).not.toHaveProperty('thinking')
    expect(JSON.parse(String(http.mock.calls[2][1]?.body))).toMatchObject({ input_file_id: 'file_1', completion_window: '24h', endpoint: '/v1/responses' })
    expect(await provider.retrieve(batch.id)).toMatchObject({ processing_status: 'ended' })
    const results = []
    for await (const result of await provider.results(batch.id)) results.push(result)
    expect(results).toMatchObject([{ custom_id: 'key2', result: { type: 'normalized', value: { usage: normalized } } },
      { custom_id: 'key', result: { type: 'failed', reason: 'expired' } }])
    expect(http.mock.calls.map(([url]) => new URL(String(url)).pathname)).toEqual(['/v1/responses/input_tokens', '/v1/files',
      '/v1/batches', '/v1/batches/batch_1', '/v1/files/file_2/content', '/v1/files/file_3/content'])
  })
})

describe('PDF provider factory and validation commands', () => {
  it('selects only the requested adapter and never submits on construction', () => {
    const signal = new AbortController().signal
    expect(createPdfBatchProvider('openai', signal).name).toBe('openai')
    expect(() => createPdfBatchProvider('anthropic', signal)).toThrow(/ANTHROPIC_API_KEY/)
    vi.stubEnv('ANTHROPIC_API_KEY', 'test')
    expect(createPdfBatchProvider('anthropic', signal).name).toBe('anthropic')
    expect(() => createPdfBatchProvider('invalid' as never, signal)).toThrow()
    expect(http).not.toHaveBeenCalled()
  })
  it('previews without a key and rejects implicit provider changes and unknown flags', async () => {
    vi.stubEnv('OPENAI_API_KEY', '')
    for (const task of ['smoke', 'pdf', 'vocab', 'grading']) await runLlmCheck([task])
    await expect(runLlmCheck(['pdf', '--live'])).rejects.toThrow()
    await expect(runLlmCheck(['pdf', '--live', '--runs'])).rejects.toThrow()
    vi.stubEnv('EDUNOTE_LLM_PROVIDER', 'anthropic')
    await expect(runLlmCheck(['grading', '--live'])).rejects.toThrow()
    expect(http).not.toHaveBeenCalled()
  })
  it.each([
    ['smoke', 'EDUNOTE_OK'],
    ['pdf', 'EDUNOTE-7391'],
    ['grading', JSON.stringify([true, false].map((is_correct, idx) => ({ idx, is_correct, confidence: 'high' })))],
    ['vocab', JSON.stringify(CASES.map(row => ({ number: row.number, is_correct: row.expected })))],
  ])('checks %s using one mocked HTTP request', async (name, text) => {
    http.mockResolvedValueOnce(Response.json({ ...response,
      model: name === 'smoke' ? MODEL_IDS.luna : MODEL_IDS.sol,
      output: [{ type: 'message', content: [{ type: 'output_text', text }] }],
    }))
    await runLlmCheck([name, '--live'])
    expect(http).toHaveBeenCalledTimes(1)
    expect(globalThis.fetch).toBe(http)
  })
  it('fails on incomplete grades without replaying the request', async () => {
    http.mockResolvedValueOnce(Response.json({ ...response,
      output: [{ type: 'message', content: [{ type: 'output_text', text: '[]' }] }],
    }))
    await expect(runLlmCheck(['vocab', '--live'])).rejects.toThrow()
    expect(http).toHaveBeenCalledTimes(1)
  })
})
