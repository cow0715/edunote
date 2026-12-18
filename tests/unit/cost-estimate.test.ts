import { describe, expect, it } from 'vitest'
import { claudeTokenCost, estimateUsage, estimateUsageRow, estimateMoney } from '@/lib/costs/estimate'
import { MODEL_IDS } from '@/lib/llm/models'
import type { UsageGroup } from '@/lib/costs/model'

const usage = (changes: Partial<UsageGroup> = {}): UsageGroup => ({ provider: 'claude', feature: 'week.parseAnswers', model: 'claude-sonnet-5', calls: 1, units: 1, input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_tokens: 1_000_000, cache_write_tokens: 1_000_000, ...changes })
describe('recorded usage cost estimates', () => {
  it('prices individual OpenAI prompts at the correct tier, including cached input and Batch', () => {
    const row = usage({ provider: 'openai', model: MODEL_IDS.sol, input_tokens: 271_000, cache_read_tokens: 1_000, output_tokens: 1000, cache_write_tokens: 0 })
    expect(estimateUsageRow(row)?.amount).toBeCloseTo(0.5521, 7)
    expect(estimateUsageRow({ ...row, input_tokens: 271_001 })?.amount).toBeCloseTo(1.099204, 7)
    expect(estimateUsageRow({ ...row, service_tier: 'batch', input_tokens: 271_001 })?.amount).toBeCloseTo(0.549602, 7)
    expect(estimateUsageRow({ ...row, model: MODEL_IDS.haiku })?.amount).toBeNull()
    expect(estimateUsageRow({ ...row, model: 'unregistered' })?.amount).toBeNull()
    expect(estimateUsageRow({ ...row, input_tokens: -1 })?.amount).toBeNull()
  })

  it('prefers per-request OpenAI sums, excludes unavailable amounts and leaves Claude totals alone', () => {
    const grouped = usage({ provider: 'openai', model: MODEL_IDS.sol, service_tier: 'batch', calls: 5 })
    expect(estimateUsageRow(grouped)?.amount).toBeNull()
    for (const amount of [null, NaN, -0.01]) expect(estimateUsageRow({ ...grouped, estimated_usd: amount })?.amount).toBeNull()
    const rows = [usage(), grouped, { ...grouped, estimated_usd: 0.45 }, { ...grouped, estimated_usd: 0 }]
    expect(estimateUsage(rows, 'openai')).toMatchObject({ amount: 0.45, currency: 'USD', calls: 15, excludedCalls: 5 })
    expect(estimateUsage(rows, 'claude').amount).toBeCloseTo(14.7)
  })

  it('prices Haiku per-request tiers and prefers exact event sums over aggregate prompt lengths', () => {
    expect(claudeTokenCost('claude-haiku-5-5', { input: 100_000, output: 1000, read: 0, write: 0 }, { tier: 'batch' })).toBeCloseTo(0.00525)
    expect(claudeTokenCost('claude-haiku-5-5-20261007', { input: 100_001, output: 1000, read: 0, write: 0 }, { tier: 'batch' })).toBeCloseTo(0.02625025)
    const aggregate = usage({ model: 'claude-haiku-5-5', calls: 20 })
    expect(estimateUsageRow(aggregate)?.amount).toBeNull()
    expect(estimateUsageRow({ ...aggregate, estimated_usd: 0.123 })?.amount).toBe(0.123)
    expect(estimateUsageRow({ ...aggregate, estimated_usd: -1 })?.amount).toBeNull()
  })
  it('prices four disjoint token buckets without charging cached input twice', () => {
    expect(estimateUsageRow(usage())?.amount).toBeCloseTo(14.7)
    expect(estimateUsageRow(usage({ model: 'claude-sonnet-5-5' }))?.amount).toBeCloseTo(14.6)
    expect(estimateUsageRow(usage({ model: 'claude-opus-5-5' }))?.amount).toBeCloseTo(29.2)
    expect(estimateUsageRow(usage({ model: 'claude-haiku-4-5-20251001' }))?.amount).toBeCloseTo(7.35)
  })
  it('never treats unknown model versions or missing and invalid tokens as free', () => {
    for (const row of [usage({ model: 'claude-sonnet-6' }), usage({ model: 'claude-sonnet-5-5-future' }), usage({ input_tokens: NaN }), usage({ output_tokens: -1 }), usage({ cache_read_tokens: undefined as unknown as number })]) expect(estimateUsageRow(row)?.amount).toBeNull()
    const result = estimateUsage([usage(), usage({ model: 'future', calls: 5 })], 'claude')
    expect(result.amount).toBeCloseTo(14.7)
    expect(result.excludedCalls).toBe(5)
    expect(estimateUsage([], 'claude').amount).toBeNull()
  })
  it('calculates gross General text request cost without inventing remaining free account quota', () => {
    const result = estimateUsage([usage({ provider: 'naver', feature: '단어시험 사진 OCR 요청', units: 120 })], 'naver')
    expect(result.amount).toBe(360)
    expect(result.currency).toBe('KRW')
    expect(estimateUsageRow(usage({ provider: 'naver', feature: '표 OCR' }))?.amount).toBeNull()
    expect(estimateUsageRow(usage({ provider: 'gcp' }))).toBeNull()
  })
  it('preserves measured zero tokens and tiny positive costs', () => {
    expect(estimateUsageRow(usage({ input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0 }))?.amount).toBe(0)
    expect(estimateMoney(0.0032, 'USD')).toContain('0.0032')
    expect(estimateMoney(0.000002, 'USD')).toBe('< US$0.0001')
  })
})
