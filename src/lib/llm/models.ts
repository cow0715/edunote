import type { LlmProvider, LlmUsage } from './types'

/** Stable application references; actual provider IDs are maintained only here. */
export const MODEL_IDS = Object.freeze({
  luna: 'gpt-6-luna',
  terra: 'gpt-6.1-terra',
  sol: 'gpt-6.2-sol',
  astra: 'gpt-6.3-astra',
  haiku: 'claude-haiku-4-5-20251001',
  haiku55: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5',
  opus: 'claude-opus-5',
  sonnet55: 'claude-sonnet-5-5',
  opus55: 'claude-opus-5-5',
  sonnet46: 'claude-sonnet-4-6',
  opus46: 'claude-opus-4-6',
} as const)

export type LlmModel = {
  id: string
  label: string
  provider: LlmProvider
  capabilities: {
    image: boolean
    pdf: boolean
    prefixCache: boolean
    prewarm: boolean
    streaming: boolean
    temperature: boolean
    /** Application-supported output ceiling, preserving all existing requests. */
    maxOutputTokens: number
    /** Unknown context size is not treated as an unlimited verified capability. */
    contextWindowTokens: number | null
  }
  pricing: {
    input: number
    output: number
    cacheRead: number
    cacheWrite: number
    checkedAt: string | null
    source: string
    longContext?: { aboveInputTokens: number; multiplier: number; outputMultiplier?: number }
  } | null
}

function model(id: string, label: string, temperature: boolean, rates?: { input: number; output: number }): LlmModel {
  return Object.freeze({
    id, label, provider: 'anthropic',
    capabilities: Object.freeze({ image: true, pdf: true, prefixCache: true, prewarm: true, streaming: true, temperature, maxOutputTokens: 32768, contextWindowTokens: null }),
    pricing: rates ? Object.freeze({ ...rates, cacheRead: rates.input * 0.1, cacheWrite: rates.input * 1.25,
      ...(id === MODEL_IDS.haiku55 ? { longContext: { aboveInputTokens: 100_000, multiplier: 5 } } : {}),
      checkedAt: id === MODEL_IDS.haiku55 ? '2026-11-01' : '2026-10-06', source: 'https://platform.claude.com/docs/en/about-claude/pricing' }) : null,
  })
}

function openai(id: string, label: string, input: number, cacheRead: number): LlmModel {
  return Object.freeze({
    id, label, provider: 'openai',
    capabilities: Object.freeze({ image: true, pdf: true, prefixCache: true, prewarm: true, streaming: true,
      temperature: false, maxOutputTokens: 128000, contextWindowTokens: 1050000 }),
    pricing: Object.freeze({ input, output: input * 5, cacheRead, cacheWrite: input * 1.25,
      longContext: { aboveInputTokens: 272000, multiplier: 2, outputMultiplier: 1.5 },
      checkedAt: '2026-12-15', source: 'https://developers.openai.com/api/docs/models/' + id }),
  })
}

/** Public metadata only: safe for comparison UI imports, with no SDK or keys. */
const MODEL_CATALOG: readonly LlmModel[] = Object.freeze([
  model(MODEL_IDS.haiku, 'Haiku 4.5', true, { input: 1, output: 5 }),
  model(MODEL_IDS.haiku55, 'Haiku 5.5', false, { input: 0.1, output: 0.5 }),
  model(MODEL_IDS.sonnet, 'Sonnet 5', false, { input: 2, output: 10 }),
  model(MODEL_IDS.opus, 'Opus 5', false, { input: 5, output: 25 }),
  model(MODEL_IDS.sonnet55, 'Sonnet 5.5', false),
  model(MODEL_IDS.opus55, 'Opus 5.5', false),
  model(MODEL_IDS.sonnet46, 'Sonnet 4.6', true, { input: 3, output: 15 }),
  model(MODEL_IDS.opus46, 'Opus 4.6', true, { input: 5, output: 25 }),
  openai(MODEL_IDS.luna, 'GPT-6 Luna', 0.10, 0.01),
  openai(MODEL_IDS.terra, 'GPT-6.1 Terra', 1, 0.05),
  openai(MODEL_IDS.sol, 'GPT-6.2 Sol', 2, 0.10),
  openai(MODEL_IDS.astra, 'GPT-6.3 Astra', 8, 0.40),
])

export function getModelCatalog(): readonly LlmModel[] { return MODEL_CATALOG }
export function getModel(modelId: string): LlmModel | undefined { return MODEL_CATALOG.find((entry) => entry.id === modelId) }

export function bookVerificationModel(reader: string) {
  return getModel(reader)?.provider === 'openai'
    ? (reader === MODEL_IDS.astra ? MODEL_IDS.sol : MODEL_IDS.astra)
    : (reader === MODEL_IDS.opus55 ? MODEL_IDS.sonnet55 : MODEL_IDS.opus55)
}

/** Provider adapters normalize billed tokens into disjoint buckets. */
export function estimateLlmCost(modelId: string, usage: LlmUsage): number | null {
  const entry = getModel(modelId)
  if (!entry?.pricing || Object.values(usage).some((tokens) => tokens === null || !Number.isFinite(tokens) || tokens < 0)) return null
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = usage
  if (inputTokens === null || outputTokens === null || cacheReadTokens === null || cacheWriteTokens === null) return null
  const rates = entry.pricing
  const factor = rates.longContext && inputTokens + cacheReadTokens + cacheWriteTokens > rates.longContext.aboveInputTokens ? rates.longContext.multiplier : 1
  const outputFactor = factor === 1 ? 1 : rates.longContext?.outputMultiplier ?? factor
  return ((inputTokens * rates.input + cacheReadTokens * rates.cacheRead + cacheWriteTokens * rates.cacheWrite) * factor
    + outputTokens * rates.output * outputFactor) / 1_000_000
}
