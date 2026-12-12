import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONCEPT_EVAL_DATASET_VERSION, contentHash, type ConceptEvalRow } from '../../src/lib/question-concept-eval-dataset'
import { runEvaluation } from '../../scripts/concept-eval/run'
import { DecisionProviderError, DEFAULT_MODELS, type DecisionInput, type DecisionResult } from '../../scripts/concept-eval/providers'
import { auditUsage, canReserve, configuredKey, DATASETS, parseRunnerOptions, reserveCost } from '../../scripts/concept-eval/runner-helpers'

const directories: string[] = []
afterEach(() => {
  for (const directory of directories.splice(0)) rmSync(directory, { recursive: true, force: true })
})
const row = (id: string, patch: Partial<ConceptEvalRow> = {}): ConceptEvalRow => ({
  id, week_id: `private-week-${id}`, question_number: 1, exam_type: 'reading',
  question_text: 'Choose the correct form. She <u>go</u> to school.', question_stem: null, passage: null,
  choices: ['go', 'goes'], question_style: 'objective', sibling_count: 1, sub_label: null,
  correct_answer: 2, correct_answer_text: null, start_date: '2026-03-01', grade_level: 1,
  ...patch,
})
function fixture(rows: ConceptEvalRow[]) {
  const root = mkdtempSync(resolve(tmpdir(), 'edunote-concept-runner-'))
  directories.push(root)
  const artifactHashes: Record<string, string> = {}
  for (const dataset of DATASETS) {
    const body = JSON.stringify(rows)
    writeFileSync(resolve(root, `${dataset}.json`), body)
    artifactHashes[`${dataset}.json`] = contentHash(body)
  }
  writeFileSync(resolve(root, 'manifest.json'), JSON.stringify({
    version: CONCEPT_EVAL_DATASET_VERSION, locked: true, artifactHashes,
    ids: Object.fromEntries(DATASETS.map(name => [name, rows.map(item => item.id)])),
  }))
  return root
}
function successful(input: DecisionInput): DecisionResult {
  const anchor = input.questions.find(question => question.name === 'anchor')!.choices.find(choice => choice.value !== 'none')!
  return {
    model: DEFAULT_MODELS.claude, answers: {
      scope: { choice: 'single_concept', confidence: null, probabilities: null },
      concept: { choice: 'subject_verb_agreement', confidence: null, probabilities: null },
      anchor: { choice: anchor.value, confidence: null, probabilities: null },
    }, usage: { inputTokens: 100, outputTokens: 20 }, latencyMs: 10, raw: { retained: 'audit only' },
  }
}
const args = ['--provider', 'claude', '--live', '--budget-usd', '1']
const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', ANTHROPIC_API_KEY: 'never-print-this-test-value' }

describe('concept evaluation runner safeguards', () => {
  it('requires an explicit live budget, refuses unsafe IDs, and locks holdout even for dry runs', () => {
    expect(parseRunnerOptions(['--provider', 'claude']).live).toBe(false)
    expect(() => parseRunnerOptions(['--provider', 'claude', '--live'])).toThrow('live_budget_required')
    expect(() => parseRunnerOptions(['--provider', 'claude', '--run-id', '../x'])).toThrow('invalid_run_id')
    expect(() => parseRunnerOptions(['--provider', 'claude', '--dataset', 'holdout'])).toThrow('holdout_frozen_config_required')
    expect(() => parseRunnerOptions(['--provider', 'claude', '--budget-usd', 'Infinity'])).toThrow('invalid_budget')
  })

  it('reserves input overhead and Claude output before a request and accepts the exact budget boundary', () => {
    const input: DecisionInput = { input: '한글', questions: [] }
    const estimate = reserveCost('claude', input)
    expect(estimate.inputTokenUpperBound).toBeGreaterThan(16_384)
    expect(estimate.outputTokenUpperBound).toBe(4096)
    expect(estimate.usd).toBeGreaterThan(0.04)
    expect(canReserve(0, estimate.usd, estimate.usd)).toBe(true)
    expect(canReserve(0, estimate.usd, estimate.usd - 0.000000001)).toBe(false)
    expect(reserveCost('jev', input).outputTokenUpperBound).toBe(0)
  })

  it('accepts only finite integer audit usage and trims configured credentials without logging them', () => {
    expect(auditUsage({ usage: { input_tokens: 100, output_tokens: 10 } })).toEqual({ inputTokens: 100, outputTokens: 10 })
    expect(auditUsage({ usage: { input_tokens: 100, output_tokens: -1 } })).toBeNull()
    expect(configuredKey('jev', { NODE_ENV: 'test', TYPESAFE_API_KEY: ' ', JEV_API_KEY: ' test ' })).toBe('test')
  })

  it('runs a keyless dry plan without calling a provider or leaking problem content', async () => {
    const root = fixture([row('private-id')])
    const log = vi.fn(); const providerCall = vi.fn()
    await runEvaluation(['--provider', 'claude'], { dataRoot: root, env: { NODE_ENV: 'test' }, providerCall, log })
    expect(providerCall).not.toHaveBeenCalled()
    expect(log.mock.calls[0][0]).toMatchObject({ mode: 'dry_run', configured: false, plannedRequests: 1 })
    expect(JSON.stringify(log.mock.calls)).not.toContain('private-id')
    expect(JSON.stringify(log.mock.calls)).not.toContain('She')
  })

  it('fails before calls when any locked artifact changed, including an unselected dataset', async () => {
    const root = fixture([row('one')]); const providerCall = vi.fn()
    writeFileSync(resolve(root, 'repeat.json'), '[]')
    await expect(runEvaluation(args, { dataRoot: root, env, providerCall, log: vi.fn() })).rejects.toThrow('artifact_hash_mismatch')
    expect(providerCall).not.toHaveBeenCalled()
  })

  it('records structural exclusions without calls, sends no identifiers or keys, and resumes without repeating calls', async () => {
    const root = fixture([row('blocked', { is_void: true }), row('private-id')]); const log = vi.fn()
    const providerCall = vi.fn(async (_provider, input: DecisionInput) => successful(input))
    await runEvaluation(args, { dataRoot: root, env, providerCall, log })
    expect(providerCall).toHaveBeenCalledTimes(1)
    const sent = JSON.stringify(providerCall.mock.calls[0][1])
    expect(sent).not.toContain('private-id'); expect(sent).not.toContain('correct_answer'); expect(sent).not.toContain('week_id')
    const path = resolve(root, 'results/claude-smoke-normal-baseline.json')
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    expect(saved.records[0]).toMatchObject({ status: 'excluded', chargedUsd: 0 })
    expect(saved.records[1]).toMatchObject({ status: 'completed', chargeBasis: 'reported_usage', response: { retained: 'audit only' } })
    expect(JSON.stringify(log.mock.calls)).not.toContain(env.ANTHROPIC_API_KEY)
    await runEvaluation(args, { dataRoot: root, env, providerCall, log })
    expect(providerCall).toHaveBeenCalledTimes(1)
    saved.records[1].inputHash = 'changed'
    writeFileSync(path, JSON.stringify(saved))
    await expect(runEvaluation(args, { dataRoot: root, env, providerCall, log })).rejects.toThrow('resume_input_mismatch')
  })

  it('stops before a request that cannot fit the budget', async () => {
    const root = fixture([row('one')]); const providerCall = vi.fn()
    await runEvaluation(['--provider', 'claude', '--live', '--budget-usd', '0.000001'], { dataRoot: root, env, providerCall, log: vi.fn() })
    expect(providerCall).not.toHaveBeenCalled()
    expect(JSON.parse(readFileSync(resolve(root, 'results/claude-smoke-normal-baseline.json'), 'utf8')).stopReason).toBe('budget_exhausted')
  })

  it.each([
    ['authentication', 401], ['http', 400], ['http', 404],
  ] as const)('charges unknown usage and stops on %s HTTP %s, including resume', async (code, status) => {
    const root = fixture([row('one'), row('two')]); const log = vi.fn()
    const providerCall = vi.fn(async () => { throw new DecisionProviderError('claude', code, status) })
    await runEvaluation(args, { dataRoot: root, env, providerCall, log })
    expect(providerCall).toHaveBeenCalledTimes(1)
    const saved = JSON.parse(readFileSync(resolve(root, 'results/claude-smoke-normal-baseline.json'), 'utf8'))
    expect(saved.records[0].chargedUsd).toBe(saved.records[0].reserveUsd)
    expect(saved.stopReason).toBe(code)
    await runEvaluation(args, { dataRoot: root, env, providerCall, log })
    expect(providerCall).toHaveBeenCalledTimes(1)
  })

  it('retains malformed successful responses locally and accounts for their reported usage', async () => {
    const root = fixture([row('one')]); const log = vi.fn()
    const providerCall = vi.fn(async () => {
      const error = new DecisionProviderError('claude', 'invalid_response')
      Object.defineProperty(error, 'auditResponse', { value: { privateBody: 'local audit', usage: { input_tokens: 100, output_tokens: 20 } } })
      throw error
    })
    await runEvaluation(args, { dataRoot: root, env, providerCall, log })
    const saved = JSON.parse(readFileSync(resolve(root, 'results/claude-smoke-normal-baseline.json'), 'utf8'))
    expect(saved.records[0]).toMatchObject({ status: 'error', chargeBasis: 'reported_usage', response: { privateBody: 'local audit' } })
    expect(JSON.stringify(log.mock.calls)).not.toContain('local audit')
  })
})
