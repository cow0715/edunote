import { toFile } from 'openai'
import type { Batch } from 'openai/resources/batches'
import type { Response, ResponseCreateParamsNonStreaming } from 'openai/resources/responses/responses'
import type { InputTokenCountParams } from 'openai/resources/responses/input-tokens'
import { normalizeOpenAIResponse, createOpenAIClient } from '../llm/providers/openai'
import type { ProviderResult } from '../llm/types'
import { PdfBatchServiceFailure } from './batch-policy'
import type { PdfBatchProvider } from './batch-provider'

export type OpenAIBatchRequest = { custom_id: string; method: 'POST'; url: '/v1/responses'; body: ResponseCreateParamsNonStreaming }
export type OpenAIBatchResult = { custom_id: string; result: { type: 'normalized'; value: ProviderResult } | { type: 'failed'; reason: string } }
type Line = { custom_id: string; response?: { status_code: number; body?: Response }; error?: { code?: string } }

// A Batch file is one model, one endpoint. Do not use an unbounded per-request
// retry when a connection fails after the provider may have accepted the file.
export function createOpenAIPdfBatchProvider(signal: AbortSignal, sdk = createOpenAIClient()): PdfBatchProvider {
  const request = { signal, timeout: 60_000, maxRetries: 0 }
  const expires = { anchor: 'created_at' as const, seconds: 48 * 3600 }
  const completed = new Map<string, Batch>()
  return {
    name: 'openai',
    async countTokens(line) {
      if (!('body' in line)) throw new PdfBatchServiceFailure('OpenAI 입력 형식 오류')
      const { model, input } = line.body
      const count = await sdk.responses.inputTokens.count({ model, input: input as InputTokenCountParams['input'] }, request)
      return count.input_tokens
    },
    async create(lines) {
      const first = lines[0]
      if (!first || !('body' in first) || lines.some(line => !('body' in line) || line.body.model !== first.body.model)) {
        throw new PdfBatchServiceFailure('OpenAI 배치 모델이 일치하지 않습니다.')
      }
      const file = await toFile(Buffer.from(lines.map(line => JSON.stringify(line)).join('\n') + '\n'), 'requests.jsonl')
      const upload = await sdk.files.create({ file, purpose: 'batch', expires_after: expires }, request)
      return sdk.batches.create({ input_file_id: upload.id, endpoint: '/v1/responses', completion_window: '24h',
        output_expires_after: expires }, request)
    },
    async retrieve(id) {
      if (!/^batch_[a-zA-Z0-9_-]+$/.test(id)) throw new PdfBatchServiceFailure('OpenAI 배치 ID 확인이 필요합니다.')
      const batch = await sdk.batches.retrieve(id, request)
      if (batch.id !== id) throw new PdfBatchServiceFailure('조회한 배치가 일치하지 않습니다.')
      const ended = ['completed', 'expired', 'cancelled', 'failed'].includes(batch.status)
      if (ended) completed.set(id, batch)
      return { processing_status: ended ? 'ended' : 'in_progress' }
    },
    async results(id) {
      const batch = completed.get(id)
      if (!batch || (!batch.output_file_id && !batch.error_file_id)) throw new PdfBatchServiceFailure('배치 결과 파일이 없어 자동 재접수를 중단했습니다.')
      return (async function* (): AsyncGenerator<OpenAIBatchResult> {
        for (const file of [batch.output_file_id, batch.error_file_id]) {
          if (!file) continue
          const data = await (await sdk.files.content(file, request)).text()
          for (const line of data.split('\n')) {
            if (!line.trim()) continue
            let entry: Line
            try { entry = JSON.parse(line) } catch { throw new PdfBatchServiceFailure('배치 결과 파일을 읽을 수 없습니다.') }
            const { custom_id, response } = entry
            if (!custom_id) throw new PdfBatchServiceFailure('배치 요청 ID가 없습니다.')
            if (response?.status_code === 200 && response.body) {
              yield { custom_id, result: { type: 'normalized', value: normalizeOpenAIResponse(response.body) } }
            } else {
              if (response?.body?.usage || response?.status_code === 200) throw new PdfBatchServiceFailure('배치 정산에 필요한 응답을 확인해주세요.')
              const reason = entry.error?.code === 'batch_expired' ? 'expired' : response?.status_code === 429 ? 'rate_limit_error' : 'request_failed'
              yield { custom_id, result: { type: 'failed', reason } }
            }
          }
        }
      })()
    },
  }
}
