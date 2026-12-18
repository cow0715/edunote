import OpenAI from 'openai'
import type { OpenAIBatchRequest, OpenAIBatchResult } from './openai-batch'
import { buildOpenAIRequest } from '../llm/providers/openai'
import Anthropic from '@anthropic-ai/sdk'
import type { BatchCreateParams, MessageBatch, MessageBatchIndividualResponse } from '@anthropic-ai/sdk/resources/messages/batches'
import { buildAnthropicRequest, createAnthropicClient } from '../llm/providers/anthropic'
import { createOpenAIPdfBatchProvider } from './openai-batch'
import type { LlmModel } from '../llm/models'
import type { CallLlmOptions, LlmProvider } from '../llm/types'
import { PdfBatchServiceFailure } from './batch-policy'

export type BatchRequest = BatchCreateParams.Request | OpenAIBatchRequest
export type PdfBatchProvider = {
  name?: LlmProvider
  countTokens?: (request: BatchRequest) => Promise<number>
  create: (requests: BatchRequest[]) => Promise<{ id: string }>
  retrieve: (id: string) => Promise<Pick<MessageBatch, 'processing_status'>>
  results: (id: string) => Promise<AsyncIterable<MessageBatchIndividualResponse | OpenAIBatchResult>>
}

export function createAnthropicPdfBatchProvider(signal: AbortSignal): PdfBatchProvider {
  const sdk = createAnthropicClient()
  return {
    name: 'anthropic',
    countTokens: async (request) => {
      if (!('params' in request)) throw new PdfBatchServiceFailure('Anthropic 입력 형식 오류')
      const { params } = request
      return (await sdk.messages.countTokens({ model: params.model, messages: params.messages,
        ...(params.system ? { system: params.system } : {}), ...(params.tools ? { tools: params.tools } : {}) }, { signal, maxRetries: 1, timeout: 30_000 })).input_tokens
    },
    // Batch creation has no documented idempotency key. Never let the SDK replay an uncertain POST.
    create: (requests) => {
      if (!requests.every(r => 'params' in r)) throw new PdfBatchServiceFailure('Anthropic 배치 형식 오류')
      return sdk.messages.batches.create({ requests }, { signal, maxRetries: 0, timeout: 60_000 })
    },
    retrieve: (id) => sdk.messages.batches.retrieve(id, { signal, maxRetries: 2, timeout: 30_000 }),
    results: (id) => sdk.messages.batches.results(id, { signal, maxRetries: 2, timeout: 60_000 }),
  }
}

function anthropicDelivery(message: Extract<MessageBatchIndividualResponse['result'], { type: 'succeeded' }>['message']): import('../llm/types').ProviderResult {
  return {
    text: message.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n'),
    usage: { inputTokens: message.usage.input_tokens, outputTokens: message.usage.output_tokens,
      cacheReadTokens: message.usage.cache_read_input_tokens ?? 0, cacheWriteTokens: message.usage.cache_creation_input_tokens ?? 0 },
    stopReason: message.stop_reason,
    finishReason: message.stop_reason === 'end_turn' || message.stop_reason === 'stop_sequence' ? 'complete'
      : message.stop_reason === 'max_tokens' ? 'length' : message.stop_reason === 'refusal' ? 'refusal' : 'other',
    responseModel: message.model,
  }
}

type Adapter = {
  create: (signal: AbortSignal) => PdfBatchProvider
  singleModel: boolean
  build: (key: string, options: CallLlmOptions, model: LlmModel) => BatchRequest
}

const adapters: Record<LlmProvider, Adapter> = {
  anthropic: {
    create: createAnthropicPdfBatchProvider,
    singleModel: false,
    build: (custom_id, options, model) => ({ custom_id, params: buildAnthropicRequest(options, model) }),
  },
  openai: {
    create: createOpenAIPdfBatchProvider,
    singleModel: true,
    build: (custom_id, options, model) => ({
      custom_id, method: 'POST', url: '/v1/responses', body: buildOpenAIRequest(options, model),
    }),
  },
}

export function pdfBatchAdapter(provider: LlmProvider) {
  if (!Object.hasOwn(adapters, provider)) throw new PdfBatchServiceFailure('Unsupported PDF batch provider')
  return adapters[provider]
}

export function createPdfBatchProvider(provider: LlmProvider, signal: AbortSignal) {
  return pdfBatchAdapter(provider).create(signal)
}

export function normalizeBatchResult(result: (MessageBatchIndividualResponse | OpenAIBatchResult)['result']) {
  if (result.type === 'normalized') return { value: result.value }
  if (result.type === 'succeeded') return { value: anthropicDelivery(result.message) }
  return { reason: result.type === 'errored' ? result.error.error.type : result.type === 'failed' ? result.reason : result.type }
}

export function batchRejectionStatus(error: unknown) {
  if (!(error instanceof Anthropic.APIError || error instanceof OpenAI.APIError)) return
  const status = error.status
  if (status && status >= 400 && status < 500 && status !== 408) return status
}
