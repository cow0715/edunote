import OpenAI from 'openai'
import type { Response, ResponseCreateParamsNonStreaming, ResponseInputContent } from 'openai/resources/responses/responses'
import { LlmError } from '../errors'
import { MODEL_IDS, type LlmModel } from '../models'
import type { CallLlmOptions, ProviderResult } from '../types'

export function isOpenAIConfigured() { return !!process.env.OPENAI_API_KEY?.trim() }

export function createOpenAIClient() {
  if (!isOpenAIConfigured()) throw new LlmError('configuration', 'OPENAI_API_KEY가 설정되지 않았습니다.')
  // Keep credentials and requests on the intended endpoint. Batch POSTs must never be replayed.
  return new OpenAI({ baseURL: 'https://api.openai.com/v1', apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 180_000 })
}

export function buildOpenAIRequest(options: CallLlmOptions, model: LlmModel): ResponseCreateParamsNonStreaming {
  if (model.provider !== 'openai') throw new LlmError('configuration', 'OpenAI 모델 설정을 확인해주세요.')
  const prewarm = options.phase === 'prewarm'
  if (options.reasoning && (options.task !== 'book.auditSource' || prewarm || options.reasoning.effort !== 'high' || options.reasoning.type !== 'between_tools')) {
    throw new LlmError('unsupported', '교재 대조 전용 추론 설정을 확인해주세요.')
  }
  const content: ResponseInputContent[] = typeof options.content === 'string' ? [{ type: 'input_text', text: options.content }]
    : options.content.map((part, i): ResponseInputContent => {
      const boundary = i === options.cacheBoundary ? { prompt_cache_breakpoint: { mode: 'explicit' as const } } : {}
      if (part.type === 'text') return { type: 'input_text', text: part.text, ...boundary }
      const data = 'data:' + part.mimeType + ';base64,' + part.data
      if (part.type === 'image') return { type: 'input_image', image_url: data, detail: 'high', ...boundary }
      return { type: 'input_file', filename: 'source-' + (i + 1) + '.pdf', file_data: data, ...boundary }
    })
  const effort = options.reasoning ? 'high' : model.id === MODEL_IDS.luna ? 'none'
    : ['week.gradeSubjective', 'textCompare.analyze', 'vocab.gradeMeaning'].includes(options.task) ? 'medium' : 'low'
  // The total includes hidden reasoning. Reserve exactly this same ceiling in Batch.
  const extra = { none: 0, low: 2048, medium: 4096, high: 8192 }[effort]
  return {
    model: model.id, store: false, input: [{ role: 'user', content }],
    reasoning: { effort },
    prompt_cache_options: { mode: 'explicit', ...(prewarm ? { prewarm: true } : {}) },
    ...(!prewarm ? { max_output_tokens: Math.min(model.capabilities.maxOutputTokens, Math.max(16, options.maxTokens + extra)) } : {}),
  }
}

export function normalizeOpenAIResponse(res: Response, prewarm = false): ProviderResult {
  const u = res.usage
  const read = u?.input_tokens_details?.cached_tokens ?? 0
  const write = u?.input_tokens_details?.cache_write_tokens ?? 0
  if (!u || ![u.input_tokens, u.output_tokens, read, write].every(n => Number.isSafeInteger(n) && n >= 0)
    || read + write > u.input_tokens) throw new LlmError('provider', 'OpenAI 사용량을 확인할 수 없습니다.')
  const usage = { inputTokens: u.input_tokens - read - write, outputTokens: u.output_tokens, cacheReadTokens: read, cacheWriteTokens: write }
  const parts = (res.output ?? []).flatMap(item => item.type === 'message' ? item.content : [])
  const refused = parts.some(p => p.type === 'refusal') || res.incomplete_details?.reason === 'content_filter'
  const length = res.status === 'incomplete' && res.incomplete_details?.reason === 'max_output_tokens'
  const text = refused || length ? '' : parts.filter(p => p.type === 'output_text').map(p => p.text).join('\n')
  if (!refused && !length && (res.status !== 'completed' || (!prewarm && !text.trim()))) {
    throw new LlmError('provider', 'OpenAI 응답을 완료하지 못했습니다.', { usage })
  }
  return { text, usage, responseModel: res.model ?? null,
    finishReason: refused ? 'refusal' : length ? 'length' : 'complete',
    stopReason: refused ? 'refusal' : length ? 'max_tokens' : 'end_turn' }
}

export async function callOpenAI(options: CallLlmOptions, model: LlmModel): Promise<ProviderResult> {
  const sdk = createOpenAIClient()
  const body = buildOpenAIRequest(options, model)
  const request = { signal: options.signal, maxRetries: options.maxRetries ?? 0 }
  try {
    if (!options.stream) return normalizeOpenAIResponse(await sdk.responses.create(body, request), options.phase === 'prewarm')
    // No partial JSON is exposed to callers. An interrupted stream has no usable final response.
    const events = await sdk.responses.create({ ...body, stream: true }, request)
    for await (const event of events) {
      if (event.type === 'response.completed' || event.type === 'response.incomplete' || event.type === 'response.failed') {
        return normalizeOpenAIResponse(event.response, options.phase === 'prewarm')
      }
      if (event.type === 'error') throw new LlmError('provider', 'OpenAI 응답 스트림 오류입니다.')
    }
    throw new LlmError('network', 'OpenAI 응답 스트림이 중단됐습니다.')
  } catch (error) {
    if (error instanceof LlmError) throw error
    const status = error instanceof OpenAI.APIError ? error.status : undefined
    const kind = options.signal?.aborted || error instanceof OpenAI.APIUserAbortError ? 'cancelled'
      : error instanceof OpenAI.APIConnectionTimeoutError || status === 408 ? 'timeout'
      : error instanceof OpenAI.APIConnectionError ? 'network'
      : status === 401 || status === 403 ? 'authentication' : status === 429 ? 'rate_limit'
      : status === 413 || (error instanceof OpenAI.APIError && error.code === 'context_length_exceeded') ? 'input_limit' : 'provider'
    // Never include an upstream message in logs or responses. It can quote the input.
    throw new LlmError(kind, 'OpenAI 요청 실패 (' + (status ?? kind) + ')')
  }
}
