import { Buffer } from 'node:buffer'
import {
  CLAUDE_MAX_OUTPUT_TOKENS, DEFAULT_MODELS, PROVIDER_PRICING, PROVIDER_TIMEOUT_MS,
  type DecisionInput, type DecisionResult, type ProviderName,
} from './providers'

export const DATASETS = ['smoke', 'calibration', 'holdout', 'repeat'] as const
export type DatasetName = typeof DATASETS[number]
export type RunnerOptions = {
  provider: ProviderName; dataset: DatasetName; order: 'normal' | 'reverse'; runId: string
  live: boolean; budgetUsd: number | null; frozenConfig: string | null
}

export class RunnerError extends Error {
  constructor(public readonly code: string) { super(code); this.name = 'RunnerError' }
}

export function parseRunnerOptions(args: string[]): RunnerOptions {
  const values = new Map<string, string>()
  const flags = new Set<string>()
  const named = new Set(['--provider', '--dataset', '--order', '--run-id', '--budget-usd', '--frozen-config'])
  for (let index = 0; index < args.length; index++) {
    const name = args[index]
    if (name === '--live' || name === '--dry-run') {
      if (flags.has(name)) throw new RunnerError('duplicate_argument')
      flags.add(name)
    } else if (named.has(name)) {
      if (values.has(name) || !args[index + 1] || args[index + 1].startsWith('--')) throw new RunnerError('invalid_argument')
      values.set(name, args[++index])
    } else throw new RunnerError('unknown_argument')
  }
  if (flags.has('--live') && flags.has('--dry-run')) throw new RunnerError('conflicting_mode')
  const provider = values.get('--provider')
  const dataset = values.get('--dataset') ?? 'smoke'
  const order = values.get('--order') ?? 'normal'
  const runId = values.get('--run-id') ?? 'baseline'
  if (!provider || !Object.hasOwn(DEFAULT_MODELS, provider)) throw new RunnerError('invalid_provider')
  if (!(DATASETS as readonly string[]).includes(dataset)) throw new RunnerError('invalid_dataset')
  if (order !== 'normal' && order !== 'reverse') throw new RunnerError('invalid_order')
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(runId)) throw new RunnerError('invalid_run_id')
  const budgetText = values.get('--budget-usd')
  const budgetUsd = budgetText === undefined ? null : Number(budgetText)
  if (budgetUsd !== null && (!Number.isFinite(budgetUsd) || budgetUsd <= 0)) throw new RunnerError('invalid_budget')
  if (flags.has('--live') && budgetUsd === null) throw new RunnerError('live_budget_required')
  if (dataset === 'holdout' && !values.get('--frozen-config')) throw new RunnerError('holdout_frozen_config_required')
  return {
    provider: provider as ProviderName, dataset: dataset as DatasetName, order, runId,
    live: flags.has('--live'), budgetUsd, frozenConfig: values.get('--frozen-config') ?? null,
  }
}

/** Round upward to a nano-dollar so summation never understates a reservation. */
export function roundCost(value: number): number { return Math.ceil(value * 1e9) / 1e9 }

export function usageCost(provider: ProviderName, usage: DecisionResult['usage']): number {
  const price = PROVIDER_PRICING[provider]
  return roundCost((usage.inputTokens * price.inputUsdPerMillion + usage.outputTokens * price.outputUsdPerMillion) / 1e6)
}

export function reserveCost(provider: ProviderName, input: DecisionInput): {
  inputTokenUpperBound: number; outputTokenUpperBound: number; usd: number
} {
  // UTF-8 bytes substantially exceed normal tokenizer counts. Double them and
  // reserve another 16k tokens for provider envelopes/schema/system instructions.
  const inputTokenUpperBound = Buffer.byteLength(JSON.stringify(input), 'utf8') * 2 + 16_384
  const outputTokenUpperBound = provider === 'claude' ? CLAUDE_MAX_OUTPUT_TOKENS : 0
  return {
    inputTokenUpperBound, outputTokenUpperBound,
    usd: usageCost(provider, { inputTokens: inputTokenUpperBound, outputTokens: outputTokenUpperBound }),
  }
}

export function canReserve(spent: number, reserve: number, budget: number): boolean {
  return roundCost(spent + reserve) <= budget
}

export function providerSettings() {
  return Object.fromEntries((Object.keys(DEFAULT_MODELS) as ProviderName[]).map(provider => [provider, {
    model: DEFAULT_MODELS[provider], pricing: PROVIDER_PRICING[provider],
    timeoutMs: PROVIDER_TIMEOUT_MS, maxOutputTokens: provider === 'claude' ? CLAUDE_MAX_OUTPUT_TOKENS : 0,
  }]))
}

export function configuredKey(provider: ProviderName, env: NodeJS.ProcessEnv): string {
  const names = provider === 'claude' ? ['ANTHROPIC_API_KEY']
    : provider === 'openai' ? ['OPENAI_API_KEY'] : ['TYPESAFE_API_KEY', 'JEV_API_KEY']
  return names.map(name => env[name]?.trim() ?? '').find(Boolean) ?? ''
}

/** Invalid successful responses may still carry billable usage. */
export function auditUsage(raw: unknown): DecisionResult['usage'] | null {
  if (!raw || typeof raw !== 'object' || !('usage' in raw)) return null
  const usage = raw.usage
  if (!usage || typeof usage !== 'object' || !('input_tokens' in usage) || !('output_tokens' in usage)) return null
  if (typeof usage.input_tokens !== 'number' || typeof usage.output_tokens !== 'number'
    || !Number.isSafeInteger(usage.input_tokens) || !Number.isSafeInteger(usage.output_tokens)
    || usage.input_tokens < 0 || usage.output_tokens < 0) return null
  return { inputTokens: usage.input_tokens, outputTokens: usage.output_tokens }
}
