import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_MODELS, PROVIDER_TIMEOUT_MS, runDecisionProvider,
  type DecisionInput, type ProviderName,
} from '../../scripts/concept-eval/providers'

const input: DecisionInput = {
  input: 'Original problem and candidate source spans only.',
  questions: [{ name: 'concept', instructions: 'Choose the required concept.', choices: [
    { value: 'agreement', description: 'Subject and verb agreement.' },
    { value: 'none', description: 'No single supported concept.' },
  ] }],
}
const options = (provider: ProviderName) => ({ apiKey: 'test-secret-never-log', model: DEFAULT_MODELS[provider] })
const answer = () => ({
  type: 'choice', name: 'concept', choice: 'agreement', confidence: 0.8,
  probabilities: [{ value: 'agreement', probability: 0.9 }, { value: 'none', probability: 0.1 }],
})
const openai = () => ({ model: DEFAULT_MODELS.openai, answers: [answer()], usage: { input_tokens: 123, output_tokens: 0 } })
const jev = () => ({
  model: DEFAULT_MODELS.jev,
  answers: { concept: { type: 'choice', choice: 'agreement', confidence: 0.8, probabilities: { agreement: 0.9, none: 0.1 } } },
  usage: { input_tokens: 125, output_tokens: 31 },
})
const claude = () => ({
  id: 'msg_test', type: 'message', role: 'assistant', model: DEFAULT_MODELS.claude,
  content: [{ type: 'text', text: JSON.stringify({ answers: [{ name: 'concept', choice: 'agreement' }] }) }],
  stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 135, output_tokens: 23 },
})
const fetchMock = vi.fn<typeof fetch>()
function respond(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }))
}

beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset() })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers() })

describe('decision provider wire contracts', () => {
  it('uses the OpenAI Decisions endpoint and validates the full distribution', async () => {
    respond(openai())
    const result = await runDecisionProvider('openai', input, options('openai'))
    const [url, request] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/decisions')
    expect(request?.redirect).toBe('error')
    expect(JSON.parse(request!.body as string)).toEqual({
      model: DEFAULT_MODELS.openai, input: input.input, questions: [{ type: 'choice', ...input.questions[0] }],
    })
    expect(result.answers.concept).toEqual({ choice: 'agreement', confidence: 0.8, probabilities: { agreement: 0.9, none: 0.1 } })
    expect(result.usage).toEqual({ inputTokens: 123, outputTokens: 0 })
    expect(result.raw).toEqual(openai())
  })

  it('translates the same questions to Jev state and criteria maps', async () => {
    respond(jev())
    const result = await runDecisionProvider('jev', input, options('jev'))
    const [url, request] = fetchMock.mock.calls[0]
    expect(url).toBe('https://api.typesafe.ai/v1/systemone')
    expect(JSON.parse(request!.body as string)).toEqual({
      model: DEFAULT_MODELS.jev, state: input.input, questions: { concept: {
        type: 'choice', instructions: input.questions[0].instructions,
        criteria: { agreement: input.questions[0].choices[0].description, none: input.questions[0].choices[1].description },
      } },
    })
    expect(result.answers.concept.probabilities).toEqual({ agreement: 0.9, none: 0.1 })
    expect(result.usage.outputTokens).toBe(31)
  })

  it('uses Claude structured outputs without inventing confidence or following env endpoint overrides', async () => {
    vi.stubEnv('ANTHROPIC_BASE_URL', 'https://wrong-provider.invalid')
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'wrong-auth-secret')
    respond(claude())
    const result = await runDecisionProvider('claude', input, options('claude'))
    const [url, request] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('https://api.anthropic.com/v1/messages')
    const body = JSON.parse(request!.body as string)
    expect(JSON.parse(body.messages[0].content)).toEqual(input)
    expect(body.output_config.format.type).toBe('json_schema')
    expect(body.output_config.format.schema.required).toEqual(['answers'])
    const headers = new Headers(request?.headers)
    expect(headers.get('x-api-key')).toBe(options('claude').apiKey)
    expect(headers.get('authorization')).toBeNull()
    expect(result.answers.concept).toEqual({ choice: 'agreement', probabilities: null, confidence: null })
  })
})

describe('invalid responses remain failures rather than broad fallback decisions', () => {
  it.each([
    ['missing question', (raw: ReturnType<typeof openai>) => { raw.answers = [] }],
    ['duplicate question', (raw: ReturnType<typeof openai>) => { raw.answers.push(answer()) }],
    ['unexpected question', (raw: ReturnType<typeof openai>) => { raw.answers[0].name = 'other' }],
    ['unknown choice', (raw: ReturnType<typeof openai>) => { raw.answers[0].choice = 'invented' }],
    ['missing probability', (raw: ReturnType<typeof openai>) => { raw.answers[0].probabilities.pop() }],
    ['duplicate probability', (raw: ReturnType<typeof openai>) => { raw.answers[0].probabilities[1].value = 'agreement' }],
    ['out of range', (raw: ReturnType<typeof openai>) => { raw.answers[0].probabilities[0].probability = 1.1 }],
    ['bad sum', (raw: ReturnType<typeof openai>) => { raw.answers[0].probabilities[0].probability = 0.8 }],
    ['bad confidence', (raw: ReturnType<typeof openai>) => { raw.answers[0].confidence = -0.1 }],
    ['choice disagrees with distribution', (raw: ReturnType<typeof openai>) => { raw.answers[0].choice = 'none' }],
    ['bad usage', (raw: ReturnType<typeof openai>) => { raw.usage.input_tokens = -1 }],
  ])('rejects %s', async (_, change) => {
    const raw = openai(); change(raw); respond(raw)
    await expect(runDecisionProvider('openai', input, options('openai'))).rejects.toMatchObject({ code: 'invalid_response' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects a missing Jev answer', async () => {
    const raw = { ...jev(), answers: {} }
    respond(raw)
    const error = await runDecisionProvider('jev', input, options('jev')).catch((caught: Error) => caught)
    expect(error).toMatchObject({ code: 'invalid_response', auditResponse: raw })
    expect(JSON.stringify(error)).not.toContain('input_tokens')
  })

  it.each(['max_tokens', 'refusal'])('rejects Claude stop reason %s before parsing partial text', async (stop) => {
    respond({ ...claude(), stop_reason: stop })
    await expect(runDecisionProvider('claude', input, options('claude'))).rejects.toMatchObject({ code: stop === 'refusal' ? 'refusal' : 'truncated' })
  })

  it('rejects a structured Claude answer for a choice belonging only to another question', async () => {
    const otherInput = { ...input, questions: [...input.questions, { name: 'anchor', instructions: 'Select source.', choices: [
      { value: 's1', description: 'First source.' }, { value: 's2', description: 'Second source.' },
    ] }] }
    respond({ ...claude(), content: [{ type: 'text', text: JSON.stringify({ answers: [
      { name: 'concept', choice: 's1' }, { name: 'anchor', choice: 's2' },
    ] }) }] })
    await expect(runDecisionProvider('claude', otherInput, options('claude'))).rejects.toMatchObject({ code: 'invalid_response' })
  })

  it('distinguishes an OpenAI refusal', async () => {
    respond({ ...openai(), answers: [{ name: 'concept', type: 'refusal' }] })
    await expect(runDecisionProvider('openai', input, options('openai'))).rejects.toMatchObject({ code: 'refusal' })
  })

  it('retains malformed successful HTTP text for a local audit', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{"answers":', { status: 200 }))
    const error = await runDecisionProvider('openai', input, options('openai')).catch((caught: Error) => caught)
    expect(error).toMatchObject({ code: 'invalid_response', auditResponse: '{"answers":' })
    expect(JSON.stringify(error)).not.toContain('answers')
  })
})

describe('bounded calls and credential-safe errors', () => {
  it.each([
    [401, 'authentication'], [403, 'forbidden'], [429, 'rate_limit'], [500, 'http'],
  ])('reports HTTP %i without raw body or automatic retry', async (status, code) => {
    respond({ error: 'test-secret-never-log should not escape' }, status)
    const error = await runDecisionProvider('openai', input, options('openai')).catch((caught: Error) => caught)
    expect(error).toMatchObject({ code, status })
    expect(error).not.toHaveProperty('auditResponse')
    expect(String(error)).not.toContain('test-secret')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sanitizes Anthropic HTTP errors and disables SDK retries', async () => {
    respond({ type: 'error', error: { type: 'rate_limit_error', message: 'test-secret-never-log' } }, 429)
    const error = await runDecisionProvider('claude', input, options('claude')).catch((caught: Error) => caught)
    expect(error).toMatchObject({ code: 'rate_limit', status: 429 })
    expect(String(error)).not.toContain('test-secret')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('sanitizes network errors', async () => {
    fetchMock.mockRejectedValueOnce(new Error('Authorization Bearer test-secret-never-log'))
    await expect(runDecisionProvider('jev', input, options('jev'))).rejects.toThrow('jev: network')
  })

  it('does not send requests after cancellation', async () => {
    const controller = new AbortController(); controller.abort()
    await expect(runDecisionProvider('openai', input, { ...options('openai'), signal: controller.signal })).rejects.toMatchObject({ code: 'aborted' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('aborts at the time limit', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementationOnce(async (_, request) => new Promise<Response>((_, reject) => {
      request?.signal?.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    }))
    const pending = expect(runDecisionProvider('openai', input, options('openai'))).rejects.toMatchObject({ code: 'timeout' })
    await vi.advanceTimersByTimeAsync(PROVIDER_TIMEOUT_MS)
    await pending
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects duplicate question names before a paid request', async () => {
    await expect(runDecisionProvider('jev', { ...input, questions: [input.questions[0], input.questions[0]] }, options('jev'))).rejects.toMatchObject({ code: 'invalid_input' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
