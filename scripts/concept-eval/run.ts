/** Offline by default. Only --live can reach a provider, with an explicit budget. */
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CONCEPT_EVAL_DATASET_VERSION, contentHash, structuralExclusion, type ConceptEvalRow,
} from '../../src/lib/question-concept-eval-dataset'
import { buildDecisionCase, classifyDecision, PROTOCOL_VERSION, type CandidateDecision } from './protocol'
import { DecisionProviderError, DEFAULT_MODELS, runDecisionProvider, type DecisionResult } from './providers'
import {
  auditUsage, canReserve, configuredKey, DATASETS, parseRunnerOptions, providerSettings,
  reserveCost, roundCost, RunnerError, usageCost, type DatasetName, type RunnerOptions,
} from './runner-helpers'

type Manifest = {
  version: string; locked: boolean; artifactHashes: Record<string, string>; ids: Record<DatasetName, string[]>
}
type PlannedItem = {
  sourceId: string; inputHash: string; exclusion: string | null
  built: ReturnType<typeof buildDecisionCase> | null; reserve: ReturnType<typeof reserveCost> | null
}
type RunRecord = {
  sourceId: string; inputHash: string; model: string; status: 'excluded' | 'pending' | 'completed' | 'error'
  exclusion?: string; request?: ReturnType<typeof buildDecisionCase>['request']
  startedAt?: string; finishedAt?: string; reserveUsd: number; chargedUsd: number
  chargeBasis: 'not_called' | 'reserved_unknown_usage' | 'reported_usage'
  latencyMs?: number; usage?: DecisionResult['usage']; response?: unknown
  returnedModel?: string; answers?: DecisionResult['answers']; decision?: CandidateDecision
  error?: { code: string; status: number | null }
}
type RunFile = {
  version: 'concept-decision-run-v1'; createdAt: string; updatedAt: string
  identity: ReturnType<typeof runIdentity>; budgetUsd: number; records: RunRecord[]; stopReason: string | null
}

const implementationFiles = {
  protocol: 'scripts/concept-eval/protocol.ts', providers: 'scripts/concept-eval/providers.ts',
  anchors: 'src/lib/question-concept-anchors.ts', concepts: 'src/lib/question-concepts.ts',
  runner: 'scripts/concept-eval/run.ts', helpers: 'scripts/concept-eval/runner-helpers.ts',
  dataset: 'src/lib/question-concept-eval-dataset.ts',
}
declare const __CONCEPT_EVAL_BUILD_HASHES__: Record<string, string> | undefined
const parseJson = (text: string): unknown => {
  try { return JSON.parse(text.replace(/^\uFEFF/, '')) } catch { throw new RunnerError('invalid_json_file') }
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const same = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right)
const terminalCodes = new Set(['authentication', 'forbidden', 'rate_limit', 'aborted'])
const terminalError = (error: { code: string; status: number | null }): boolean =>
  terminalCodes.has(error.code) || (error.code === 'http' && error.status !== null && error.status >= 400 && error.status < 500)

function readManifest(dataRoot: string): { manifest: Manifest; hash: string; artifacts: Map<string, string> } {
  const raw = readFileSync(resolve(dataRoot, 'manifest.json'), 'utf8')
  const value = parseJson(raw)
  if (!object(value) || value.version !== CONCEPT_EVAL_DATASET_VERSION || value.locked !== true
    || !object(value.artifactHashes) || !object(value.ids)) throw new RunnerError('invalid_manifest')
  const artifacts = new Map<string, string>()
  const expected = DATASETS.map(name => `${name}.json`)
  if (!same(Object.keys(value.artifactHashes).sort(), [...expected].sort())) throw new RunnerError('invalid_manifest_artifacts')
  for (const name of expected) {
    const text = readFileSync(resolve(dataRoot, name), 'utf8')
    if (contentHash(text) !== value.artifactHashes[name]) throw new RunnerError('artifact_hash_mismatch')
    artifacts.set(name, text)
  }
  return { manifest: value as Manifest, hash: contentHash(raw), artifacts }
}

function sourceHashes() {
  const hashes = Object.fromEntries(Object.entries(implementationFiles).map(([name, file]) => [name, contentHash(readFileSync(resolve(file), 'utf8'))]))
  if (typeof __CONCEPT_EVAL_BUILD_HASHES__ !== 'undefined' && !same(hashes, __CONCEPT_EVAL_BUILD_HASHES__)) {
    throw new RunnerError('stale_bundle_rebuild_required')
  }
  return hashes
}

export function currentFreezeConfig(manifestHash: string) {
  const hashes = sourceHashes()
  return {
    version: 'concept-choice-freeze-v1', protocolVersion: PROTOCOL_VERSION,
    protocolSourceHash: hashes.protocol, implementationHashes: hashes,
    models: DEFAULT_MODELS, providerSettings: providerSettings(), manifestHash,
  }
}

function verifyFreeze(path: string, expected: ReturnType<typeof currentFreezeConfig>): string {
  const raw = readFileSync(resolve(path), 'utf8')
  const frozen = parseJson(raw)
  if (!object(frozen)) throw new RunnerError('invalid_frozen_config')
  for (const [key, value] of Object.entries(expected)) {
    if (!same(frozen[key], value)) throw new RunnerError('frozen_config_mismatch')
  }
  return contentHash(raw)
}

function runIdentity(options: RunnerOptions, manifestHash: string, artifactHash: string, frozenConfigHash: string | null) {
  return {
    provider: options.provider, dataset: options.dataset, order: options.order, runId: options.runId,
    protocolVersion: PROTOCOL_VERSION, implementationHashes: sourceHashes(),
    model: DEFAULT_MODELS[options.provider], providerSettings: providerSettings(),
    manifestHash, artifactHash, frozenConfigHash,
  }
}

function loadExisting(path: string, identity: ReturnType<typeof runIdentity>, plans: PlannedItem[]): RunFile | null {
  if (!existsSync(path)) return null
  const parsed = parseJson(readFileSync(path, 'utf8'))
  if (!object(parsed) || parsed.version !== 'concept-decision-run-v1' || !same(parsed.identity, identity)
    || !Array.isArray(parsed.records) || typeof parsed.budgetUsd !== 'number' || !Number.isFinite(parsed.budgetUsd)
    || parsed.budgetUsd <= 0) throw new RunnerError('resume_identity_mismatch')
  const seen = new Set<string>()
  for (const record of parsed.records) {
    if (!object(record) || typeof record.sourceId !== 'string' || seen.has(record.sourceId)) throw new RunnerError('invalid_resume_record')
    const planned = plans.find(plan => plan.sourceId === record.sourceId)
    if (!planned || record.inputHash !== planned.inputHash || record.model !== identity.model
      || !['excluded', 'pending', 'completed', 'error'].includes(String(record.status))
      || typeof record.chargedUsd !== 'number' || !Number.isFinite(record.chargedUsd) || record.chargedUsd < 0
      || typeof record.reserveUsd !== 'number' || !Number.isFinite(record.reserveUsd) || record.reserveUsd < 0) {
      throw new RunnerError('resume_input_mismatch')
    }
    if (record.status === 'pending' && record.chargedUsd !== record.reserveUsd) throw new RunnerError('invalid_pending_reservation')
    seen.add(record.sourceId)
  }
  return parsed as unknown as RunFile
}

function saveRun(path: string, result: RunFile): void {
  result.updatedAt = new Date().toISOString()
  const temporary = `${path}.${process.pid}.tmp`
  writeFileSync(temporary, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 })
  renameSync(temporary, path)
}

function summary(run: RunFile) {
  const counts: Record<string, number> = {}
  for (const record of run.records) {
    const category = record.status === 'completed' ? record.decision?.status ?? 'unknown' : record.status
    counts[category] = (counts[category] ?? 0) + 1
  }
  return {
    type: 'run_summary', provider: run.identity.provider, dataset: run.identity.dataset,
    counts, chargedUsd: roundCost(run.records.reduce((sum, record) => sum + record.chargedUsd, 0)),
    budgetUsd: run.budgetUsd, stopReason: run.stopReason,
    interpretation: 'Contract outcomes only; reference review and English concept correctness are not scored.',
  }
}

/** Injectable provider only supports offline tests; the CLI always uses the real adapter. */
export async function runEvaluation(args: string[], dependencies: {
  dataRoot?: string; env?: NodeJS.ProcessEnv; providerCall?: typeof runDecisionProvider
  log?: (value: unknown) => void
} = {}): Promise<void> {
  const options = parseRunnerOptions(args)
  const dataRoot = dependencies.dataRoot ?? resolve('tmp/concept-decision-20261019')
  const log = dependencies.log ?? ((value: unknown) => console.log(JSON.stringify(value)))
  const loaded = readManifest(dataRoot)
  const freezeHash = options.frozenConfig
    ? verifyFreeze(options.frozenConfig, currentFreezeConfig(loaded.hash)) : null
  const rows = parseJson(loaded.artifacts.get(`${options.dataset}.json`)!)
  if (!Array.isArray(rows) || !rows.every(row => object(row) && typeof row.id === 'string')
    || !same(rows.map(row => row.id), loaded.manifest.ids[options.dataset])
    || new Set(rows.map(row => row.id)).size !== rows.length) throw new RunnerError('dataset_ids_mismatch')
  const plans: PlannedItem[] = (rows as ConceptEvalRow[]).map(row => {
    const exclusion = structuralExclusion(row)
    const built = exclusion ? null : buildDecisionCase(row, options.order === 'reverse')
    const reason = exclusion ?? (built?.anchors.length ? null : 'no_anchors')
    return {
      sourceId: row.id, exclusion: reason, built: reason ? null : built,
      inputHash: contentHash(JSON.stringify(reason ? { exclusion: reason, row } : built?.request)),
      reserve: reason || !built ? null : reserveCost(options.provider, built.request),
    }
  })
  const identity = runIdentity(options, loaded.hash, loaded.manifest.artifactHashes[`${options.dataset}.json`], freezeHash)
  const outputDir = resolve(dataRoot, 'results')
  const outputPath = resolve(outputDir, `${options.provider}-${options.dataset}-${options.order}-${options.runId}.json`)
  let existing = loadExisting(outputPath, identity, plans)
  if (existing && options.budgetUsd !== null && existing.budgetUsd !== options.budgetUsd) throw new RunnerError('resume_budget_mismatch')
  const already = new Set(existing?.records.map(record => record.sourceId) ?? [])
  const remaining = plans.filter(plan => !already.has(plan.sourceId) && !plan.exclusion)
  const spent = roundCost(existing?.records.reduce((sum, record) => sum + record.chargedUsd, 0) ?? 0)
  const key = configuredKey(options.provider, dependencies.env ?? process.env)
  log({
    type: 'plan', mode: options.live ? 'live' : 'dry_run', provider: options.provider, model: identity.model,
    dataset: options.dataset, order: options.order, runId: options.runId, configured: !!key,
    rows: plans.length, structuralOrNoAnchorExclusions: plans.filter(plan => plan.exclusion).length,
    alreadyRecorded: already.size, plannedRequests: remaining.length,
    plannedWorstCaseCostUsd: roundCost(remaining.reduce((sum, plan) => sum + (plan.reserve?.usd ?? 0), 0)),
    alreadyChargedUsd: spent, budgetUsd: options.budgetUsd ?? existing?.budgetUsd ?? null,
    reservePolicy: '2 x serialized UTF-8 bytes + 16384 input tokens; Claude reserves 4096 output tokens. Unknown usage is charged at the reservation.',
    outputFile: outputPath,
  })
  if (!options.live) return
  if (!key) throw new RunnerError('credential_not_configured')
  mkdirSync(outputDir, { recursive: true })
  // Keep raw exam content and successful provider responses out of Git.
  const ignorePath = resolve(outputDir, '.gitignore')
  if (!existsSync(ignorePath)) writeFileSync(ignorePath, '*\n', { flag: 'wx' })
  const lockPath = `${outputPath}.lock`
  try { writeFileSync(lockPath, String(process.pid), { flag: 'wx', mode: 0o600 }) }
  catch { throw new RunnerError('run_locked') }
  try {
    existing = loadExisting(outputPath, identity, plans)
    if (existing && existing.budgetUsd !== options.budgetUsd) throw new RunnerError('resume_budget_mismatch')
    const run: RunFile = existing ?? {
      version: 'concept-decision-run-v1', identity, budgetUsd: options.budgetUsd!, records: [],
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), stopReason: null,
    }
    if (run.records.some(record => record.status === 'pending')) {
      run.stopReason = 'unfinished_request_requires_review'
      saveRun(outputPath, run); log(summary(run)); return
    }
    if (run.records.some(record => record.error && terminalError(record.error))) {
      run.stopReason = 'previous_terminal_error'
      saveRun(outputPath, run); log(summary(run)); return
    }
    run.stopReason = null
    const done = new Set(run.records.map(record => record.sourceId))
    const call = dependencies.providerCall ?? runDecisionProvider
    for (const plan of plans) {
      if (done.has(plan.sourceId)) continue
      if (plan.exclusion) {
        run.records.push({ sourceId: plan.sourceId, inputHash: plan.inputHash, model: identity.model,
          status: 'excluded', exclusion: plan.exclusion, reserveUsd: 0, chargedUsd: 0, chargeBasis: 'not_called' })
        saveRun(outputPath, run)
        continue
      }
      const charged = roundCost(run.records.reduce((sum, record) => sum + record.chargedUsd, 0))
      if (!canReserve(charged, plan.reserve!.usd, run.budgetUsd)) {
        run.stopReason = 'budget_exhausted'; saveRun(outputPath, run); break
      }
      const record: RunRecord = {
        sourceId: plan.sourceId, inputHash: plan.inputHash, model: identity.model, status: 'pending',
        request: plan.built!.request, startedAt: new Date().toISOString(),
        reserveUsd: plan.reserve!.usd, chargedUsd: plan.reserve!.usd, chargeBasis: 'reserved_unknown_usage',
      }
      run.records.push(record)
      // Persist the worst-case charge BEFORE sending: a crash cannot silently retry.
      saveRun(outputPath, run)
      const started = performance.now()
      try {
        const result = await call(options.provider, plan.built!.request, { apiKey: key, model: identity.model })
        record.response = result.raw; record.returnedModel = result.model
        record.answers = result.answers; record.usage = result.usage; record.latencyMs = result.latencyMs
        record.chargedUsd = usageCost(options.provider, result.usage); record.chargeBasis = 'reported_usage'
        record.decision = classifyDecision(result.answers, plan.built!.anchors)
        record.status = 'completed'
        if (record.chargedUsd > record.reserveUsd) run.stopReason = 'usage_exceeded_reservation'
      } catch (error) {
        const safe = error instanceof DecisionProviderError ? error : null
        record.status = 'error'
        record.error = { code: safe?.code ?? 'unexpected_provider_failure', status: safe?.status ?? null }
        record.latencyMs = Math.round(performance.now() - started)
        if (safe?.auditResponse !== undefined) {
          record.response = safe.auditResponse
          const usage = auditUsage(safe.auditResponse)
          if (usage) {
            record.usage = usage; record.chargedUsd = usageCost(options.provider, usage); record.chargeBasis = 'reported_usage'
          }
        }
        if (terminalError(record.error)) run.stopReason = record.error.code
        if (record.chargedUsd > record.reserveUsd) run.stopReason = 'usage_exceeded_reservation'
      }
      record.finishedAt = new Date().toISOString()
      saveRun(outputPath, run)
      log({ type: 'progress', recorded: run.records.length, total: plans.length, status: record.status,
        error: record.error ?? null, chargedUsd: record.chargedUsd })
      if (run.stopReason) break
    }
    log(summary(run))
  } finally { unlinkSync(lockPath) }
}

if (typeof require !== 'undefined' && require.main === module) {
  runEvaluation(process.argv.slice(2)).catch(error => {
    // Never print raw errors: filesystem/provider exceptions can contain inputs.
    console.error(JSON.stringify({ code: error instanceof RunnerError ? error.code : 'runner_failed' }))
    process.exitCode = 1
  })
}
