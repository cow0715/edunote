/** Offline only. Bundle with the installed esbuild; no API, env, or DB access. */
import { readFileSync, mkdirSync, writeFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  CONCEPT_EVAL_DATASET_SEED, CONCEPT_EVAL_DATASET_VERSION, contentHash,
  selectLockedHoldout, selectRepresentativeRows, summarizeDataset, uniqueQuestions, validateLockedHoldout,
  type ConceptEvalRow,
} from '../../src/lib/question-concept-eval-dataset'

const input = resolve('tmp/concept-live-20261015')
const output = resolve('tmp/concept-decision-20261019')
const load = (name: string) => readFileSync(resolve(input, name), 'utf8').replace(/^\uFEFF/, '')
const sourceRaw = load('source.json')
const sampleRaw = load('sample.json')
const resultRaw = load('result.json')
const source = JSON.parse(sourceRaw) as ConceptEvalRow[]
const prior = JSON.parse(sampleRaw) as ConceptEvalRow[]
const result = JSON.parse(resultRaw) as {
  records: { source: ConceptEvalRow; selected: boolean; preblocked: boolean; analysis?: {
    status?: string; reason?: string; candidate?: { scope?: string } | null
  }; preflight?: { reason?: string } | null }[]
}
const inputHashes = { source: contentHash(sourceRaw), sample: contentHash(sampleRaw), result: contentHash(resultRaw) }
// Include the 58 historical sibling rows, not only the 120 API test selections.
const reviewedIds = new Set([...prior.map(row => row.id), ...result.records.map(record => record.source.id)])
const manifestPath = resolve(output, 'manifest.json')
if (existsSync(manifestPath)) {
  const manifestRaw = readFileSync(manifestPath, 'utf8')
  const previous = JSON.parse(manifestRaw)
  if (previous.version !== CONCEPT_EVAL_DATASET_VERSION || JSON.stringify(previous.inputHashes) !== JSON.stringify(inputHashes)) {
    throw new Error('Locked dataset inputs/version changed. Use a new explicit dataset version/directory; do not overwrite the holdout.')
  }
  for (const [name, hash] of Object.entries(previous.artifactHashes)) {
    if (contentHash(readFileSync(resolve(output, name), 'utf8')) !== hash) throw new Error(`Locked artifact changed: ${name}`)
  }
  const lockedRows = JSON.parse(readFileSync(resolve(output, 'holdout.json'), 'utf8')) as ConceptEvalRow[]
  const lockedIds = lockedRows.map(row => row.id)
  if (JSON.stringify(lockedIds) !== JSON.stringify(previous.ids.holdout)) throw new Error('Locked holdout IDs differ from manifest')
  const revalidation = validateLockedHoldout(source, reviewedIds, lockedIds)
  const report = {
    policyRevision: 'concept-decision-family-v1-stem-coverage',
    originalManifestHash: contentHash(manifestRaw), inputHashes,
    holdoutArtifactHash: previous.artifactHashes['holdout.json'],
    originalFamilyPolicy: previous.familyPolicy,
    additionalCondition: 'Apply the existing exact-English-body and near-English-body rules to question_stem as well as passage/question_text/choices.',
    scope: 'Recompute connected components across all source rows without reading or judging question meaning/answers.',
    originalManifestAndHoldoutUnchanged: true,
    ...revalidation,
  }
  const reportText = `${JSON.stringify(report, null, 2)}\n`
  const reportPath = resolve(output, 'holdout-revalidation.json')
  if (existsSync(reportPath)) {
    if (readFileSync(reportPath, 'utf8') !== reportText) throw new Error('Existing holdout revalidation evidence changed; review without overwriting it')
  } else writeFileSync(reportPath, reportText, { flag: 'wx' })
  console.log(JSON.stringify({ reusedLockedDataset: true, revalidation, counts: previous.counts }))
} else {
  if (source.length !== 1559 || prior.length !== 120) throw new Error('Unexpected historical snapshot size')
  const unique = uniqueQuestions(prior)
  if (unique.rows.length !== 117) throw new Error('Historical deduplication no longer yields 117 unique items')
  const holdout = selectLockedHoldout(source, reviewedIds)
  const strata = new Map(result.records.filter(record => record.selected).map(record => [record.source.id,
    record.preblocked ? 'structural_exclusion'
      : record.analysis?.status === 'accepted' ? 'accepted'
      : record.analysis?.reason === 'analysis_unavailable' ? 'analysis_unavailable'
      : !record.analysis?.candidate ? 'missing_candidate'
      : ['compound', 'unsupported'].includes(record.analysis.candidate.scope ?? '') ? 'compound_or_unsupported'
      : record.preflight?.reason ?? record.analysis.reason ?? 'unknown',
  ]))
  const priorityAuditIds = [3, 4, 17, 19, 111, 119]
  const priorityIds = priorityAuditIds.flatMap(auditId => unique.rows.filter(row => row.audit_id === auditId).map(row => row.id))
  const smoke = selectRepresentativeRows(unique.rows, priorityIds, strata)
  const counts = {
    source: summarizeDataset(source), historical: summarizeDataset(prior), calibration: summarizeDataset(unique.rows),
    holdout: summarizeDataset(holdout.rows), smoke: summarizeDataset(smoke), repeated: summarizeDataset(smoke),
    reviewedRows: reviewedIds.size, excludedFamilyRows: holdout.excludedFamilyRows, holdoutCandidateRows: holdout.candidateRows,
    holdoutIndependentFamilies: new Set(holdout.rows.map(row => holdout.clusters.get(row.id))).size,
  }
  mkdirSync(output, { recursive: true })
  const ignore = resolve(output, '.gitignore')
  if (!existsSync(ignore)) writeFileSync(ignore, '*\n', { flag: 'wx' })
  const artifacts: Record<string, unknown> = {
    'calibration.json': unique.rows,
    'holdout.json': holdout.rows,
    'smoke.json': smoke,
    'repeat.json': smoke,
  }
  const artifactHashes: Record<string, string> = {}
  for (const [name, data] of Object.entries(artifacts)) {
    const text = `${JSON.stringify(data, null, 2)}\n`
    writeFileSync(resolve(output, name), text, { flag: 'wx' })
    artifactHashes[name] = contentHash(text)
  }
  const manifest = {
    version: CONCEPT_EVAL_DATASET_VERSION, seed: CONCEPT_EVAL_DATASET_SEED, sourceSnapshot: '2026-10-15',
    createdAt: new Date().toISOString(), inputHashes, artifactHashes, counts,
    locked: true, holdoutLabelsRead: false, holdoutLabelsCreated: false,
    intendedUse: 'Offline benchmark only; original production records and application data are not modified.',
    limitations: [
      'Historical snapshot: no refresh since 2026-10-15.',
      'No grade-2 questions in this snapshot. Grade-1-heavy results cannot establish grade-2 performance.',
      'Holdout chosen using content fingerprints and metadata only; no semantic answer or concept review performed.',
      'Automated text-family exclusion is conservative but cannot guarantee absence of paraphrased or image-only variants.',
      'Stratified sample is a challenge set, not an unbiased estimate of production prevalence.',
    ],
    familyPolicy: {
      sameScoringFamily: 'week_id + exam_type + question_number',
      exactContent: 'Historical content-and-answer fingerprint; normalized question_text, original stem/passage/choices/key.',
      exactEnglishBody: 'At least 8 English words; HTML removed, NFKC and lowercase; passage/text/stem/each choice compared separately.',
      nearEnglishBody: 'At least 20 words; 5-word shingles; >=12 shared shingles and >=70% containment of smaller set.',
      indirectVariants: 'Connected components over all source rows; exclude every component touching previously reviewed rows.',
      withinHoldout: 'At most one record per remaining component.',
      targetMix: '80% grade 1, 12.5% grade 3, remainder unset; 75% structurally eligible. Greedy week/month diversity.',
    },
    duplicateGroups: unique.duplicateGroups,
    ids: {
      calibration: unique.rows.map(row => row.id), holdout: holdout.rows.map(row => row.id),
      smoke: smoke.map(row => row.id), repeat: smoke.map(row => row.id),
    },
    smokeStrata: Object.fromEntries(smoke.map(row => [row.id, strata.get(row.id) ?? 'unknown'])),
    holdoutFamilyIds: Object.fromEntries(holdout.rows.map(row => [row.id, holdout.clusters.get(row.id)])),
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' })
  console.log(JSON.stringify({ reusedLockedDataset: false, counts }))
}
