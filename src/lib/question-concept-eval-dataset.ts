import { createHash } from 'node:crypto'
import { gateQuestionConcept, type QuestionConceptSource } from './question-concepts'

export const CONCEPT_EVAL_DATASET_VERSION = 'concept-decision-dataset-v1'
export const CONCEPT_EVAL_DATASET_SEED = 'edunote-concept-decision-20261019-v1'

export type ConceptEvalRow = QuestionConceptSource & {
  id: string
  week_id: string
  question_number: number
  exam_type: string
  start_date: string | null
  grade_level: number | null
  is_void?: boolean | null
  all_correct?: boolean | null
  extra_correct_answers?: number[] | null
  audit_id?: number | null
  [key: string]: unknown
}

export function contentHash(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}

/** The same content-and-key identity used in the 2026-10-15 report. */
export function exactQuestionKey(row: ConceptEvalRow): string {
  return contentHash(JSON.stringify([
    row.question_text?.normalize('NFKC').replace(/\s+/g, ' ').trim(),
    row.question_stem, row.passage, row.choices, row.correct_answer, row.correct_answer_text,
  ]))
}

export function uniqueQuestions(rows: ConceptEvalRow[]): {
  rows: ConceptEvalRow[]
  duplicateGroups: string[][]
} {
  const groups = new Map<string, ConceptEvalRow[]>()
  // Keep the first historical representative, preserving audit references.
  for (const row of rows) {
    const key = exactQuestionKey(row)
    const group = groups.get(key) ?? []
    group.push(row)
    groups.set(key, group)
  }
  return {
    rows: [...groups.values()].map(group => group[0]),
    duplicateGroups: [...groups.values()].filter(group => group.length > 1).map(group => group.map(row => row.id)),
  }
}

export function structuralExclusion(row: ConceptEvalRow): string | null {
  if (row.is_void || row.all_correct || row.extra_correct_answers?.length) return 'non_standard_scoring'
  const decision = gateQuestionConcept(row, null, null)
  return decision.reason === 'invalid_assessment' ? null : decision.reason
}

function englishWords(value: string | null | undefined): string[] {
  return (value ?? '').normalize('NFKC').toLowerCase()
    .replace(/<[^>]*>/g, ' ').replace(/&[a-z]+;|&#\d+;/g, ' ')
    .match(/[a-z]+(?:['’][a-z]+)?/g) ?? []
}

type BodySignature = { exact: string; shingles: Set<string> }

function bodySignatures(row: ConceptEvalRow): BodySignature[] {
  // Compare the passage separately: question wording and options can change while
  // retaining the same passage. English tokens avoid shared Korean instructions.
  return [row.passage, row.question_text, row.question_stem, ...(row.choices ?? [])].flatMap(value => {
    const words = englishWords(value)
    if (words.length < 8) return []
    const shingles = new Set<string>()
    if (words.length >= 20) {
      for (let i = 0; i <= words.length - 5; i++) shingles.add(words.slice(i, i + 5).join(' '))
    }
    return [{ exact: words.join(' '), shingles }]
  })
}

function nearBody(left: BodySignature, right: BodySignature): boolean {
  if (left.exact === right.exact) return true
  if (!left.shingles.size || !right.shingles.size) return false
  const [small, large] = left.shingles.size <= right.shingles.size
    ? [left.shingles, right.shingles] : [right.shingles, left.shingles]
  let overlap = 0
  for (const shingle of small) if (large.has(shingle)) overlap++
  // Containment detects excerpts and edited variants; at least 12 shared 5-grams
  // avoids linking unrelated short grammar examples by a few common words.
  return overlap >= 12 && overlap / small.size >= 0.7
}

/** Connected components also exclude indirect variants (reviewed A ~ B ~ C). */
export function questionFamilyClusters(rows: ConceptEvalRow[]): Map<string, string> {
  if (new Set(rows.map(row => row.id)).size !== rows.length) throw new Error('Duplicate source IDs')
  const parent = rows.map((_, index) => index)
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]]
      index = parent[index]
    }
    return index
  }
  const join = (left: number, right: number) => { parent[find(left)] = find(right) }
  const bodies = rows.map(bodySignatures)
  const exacts = rows.map(exactQuestionKey)
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < i; j++) {
      if ((rows[i].week_id === rows[j].week_id && rows[i].exam_type === rows[j].exam_type
        && rows[i].question_number === rows[j].question_number)
        || exacts[i] === exacts[j]
        || bodies[i].some(left => bodies[j].some(right => nearBody(left, right)))) join(i, j)
    }
  }
  const members = new Map<number, string[]>()
  rows.forEach((row, index) => {
    const root = find(index)
    members.set(root, [...(members.get(root) ?? []), row.id])
  })
  const names = new Map([...members.entries()].map(([root, ids]) => [root, ids.sort()[0]]))
  return new Map(rows.map((row, index) => [row.id, names.get(find(index))!]))
}

/** Revalidate an immutable holdout against the current, potentially stricter policy. */
export function validateLockedHoldout(
  source: ConceptEvalRow[], reviewedIds: Set<string>, holdoutIds: string[],
): { reviewedRows: number; holdoutRows: number; overlapFamilies: 0; duplicateHoldoutFamilies: 0 } {
  if (new Set(holdoutIds).size !== holdoutIds.length) throw new Error('Locked holdout contains duplicate IDs')
  const clusters = questionFamilyClusters(source)
  for (const id of [...reviewedIds, ...holdoutIds]) {
    if (!clusters.has(id)) throw new Error(`Locked holdout validation ID absent from source: ${id}`)
  }
  const reviewedFamilies = new Set([...reviewedIds].map(id => clusters.get(id)!))
  const holdoutFamilies = holdoutIds.map(id => clusters.get(id)!)
  const overlaps = new Set(holdoutFamilies.filter(family => reviewedFamilies.has(family)))
  if (overlaps.size) throw new Error(`Locked holdout overlaps ${overlaps.size} reviewed families under the current policy`)
  const duplicates = holdoutFamilies.length - new Set(holdoutFamilies).size
  if (duplicates) throw new Error(`Locked holdout contains ${duplicates} duplicate families under the current policy`)
  return { reviewedRows: reviewedIds.size, holdoutRows: holdoutIds.length, overlapFamilies: 0, duplicateHoldoutFamilies: 0 }
}

function rank(row: ConceptEvalRow, seed: string): string {
  return contentHash(`${seed}|${row.id}`)
}

export function selectLockedHoldout(
  source: ConceptEvalRow[],
  reviewedIds: Set<string>,
  count = 40,
  seed = CONCEPT_EVAL_DATASET_SEED,
): { rows: ConceptEvalRow[]; clusters: Map<string, string>; excludedFamilyRows: number; candidateRows: number } {
  const clusters = questionFamilyClusters(source)
  for (const id of reviewedIds) if (!clusters.has(id)) throw new Error(`Reviewed ID absent from source: ${id}`)
  const reviewedFamilies = new Set([...reviewedIds].map(id => clusters.get(id)!))
  const candidates = source.filter(row => !reviewedFamilies.has(clusters.get(row.id)!))
  const selected: ConceptEvalRow[] = []
  const usedFamilies = new Set<string>()
  const weeks = new Map<string, number>()
  const months = new Map<string, number>()
  const grades = new Map<string, number>()
  let eligible = 0
  const ordered = [...candidates].sort((a, b) => rank(a, seed).localeCompare(rank(b, seed)))
  while (selected.length < count) {
    const available = ordered.filter(row => !usedFamilies.has(clusters.get(row.id)!))
    if (!available.length) throw new Error(`Only ${selected.length} independent holdout families available; need ${count}`)
    const score = (row: ConceptEvalRow): number => {
      const grade = String(row.grade_level ?? 'unset')
      const gradeTarget = row.grade_level === 1 ? Math.round(count * 0.8)
        : row.grade_level === 3 ? Math.round(count * 0.125) : count - Math.round(count * 0.8) - Math.round(count * 0.125)
      const isEligible = structuralExclusion(row) === null
      const remaining = count - selected.length
      const needEligible = Math.round(count * 0.75) - eligible
      const needBlocked = count - Math.round(count * 0.75) - (selected.length - eligible)
      const structuralPenalty = (isEligible && needEligible <= 0) || (!isEligible && needBlocked <= 0) ? 10000 : 0
      const mustEligibilityPenalty = (needEligible >= remaining && !isEligible) || (needBlocked >= remaining && isEligible) ? 10000 : 0
      return structuralPenalty + mustEligibilityPenalty
        + ((grades.get(grade) ?? 0) >= gradeTarget ? 1000 : 0)
        + (weeks.get(row.week_id) ?? 0) * 100
        + (months.get(row.start_date?.slice(0, 7) ?? 'unknown') ?? 0) * 10
    }
    available.sort((a, b) => score(a) - score(b) || rank(a, seed).localeCompare(rank(b, seed)))
    const row = available[0]
    selected.push(row)
    usedFamilies.add(clusters.get(row.id)!)
    weeks.set(row.week_id, (weeks.get(row.week_id) ?? 0) + 1)
    const month = row.start_date?.slice(0, 7) ?? 'unknown'
    months.set(month, (months.get(month) ?? 0) + 1)
    const grade = String(row.grade_level ?? 'unset')
    grades.set(grade, (grades.get(grade) ?? 0) + 1)
    if (structuralExclusion(row) === null) eligible++
  }
  return { rows: selected, clusters, excludedFamilyRows: source.length - candidates.length, candidateRows: candidates.length }
}

export function selectRepresentativeRows(
  rows: ConceptEvalRow[], priorityIds: string[], strata: Map<string, string>, count = 20,
  seed = CONCEPT_EVAL_DATASET_SEED,
): ConceptEvalRow[] {
  const byId = new Map(rows.map(row => [row.id, row]))
  const chosen = priorityIds.map(id => byId.get(id)).filter((row): row is ConceptEvalRow => !!row)
  if (new Set(chosen.map(row => row.id)).size !== chosen.length) throw new Error('Duplicate priority IDs')
  const sorted = [...rows].sort((a, b) => rank(a, seed).localeCompare(rank(b, seed)))
  const counts = new Map<string, number>()
  for (const row of chosen) counts.set(strata.get(row.id) ?? 'unknown', (counts.get(strata.get(row.id) ?? 'unknown') ?? 0) + 1)
  while (chosen.length < Math.min(count, rows.length)) {
    const ids = new Set(chosen.map(row => row.id))
    const next = sorted.filter(row => !ids.has(row.id)).sort((a, b) =>
      (counts.get(strata.get(a.id) ?? 'unknown') ?? 0) - (counts.get(strata.get(b.id) ?? 'unknown') ?? 0))[0]
    chosen.push(next)
    const stratum = strata.get(next.id) ?? 'unknown'
    counts.set(stratum, (counts.get(stratum) ?? 0) + 1)
  }
  return chosen.slice(0, count)
}

export function summarizeDataset(rows: ConceptEvalRow[]) {
  const grades: Record<string, number> = {}
  const months: Record<string, number> = {}
  const exclusions: Record<string, number> = {}
  for (const row of rows) {
    const grade = String(row.grade_level ?? 'unset')
    grades[grade] = (grades[grade] ?? 0) + 1
    const month = row.start_date?.slice(0, 7) ?? 'unknown'
    months[month] = (months[month] ?? 0) + 1
    const reason = structuralExclusion(row)
    if (reason) exclusions[reason] = (exclusions[reason] ?? 0) + 1
  }
  return {
    count: rows.length, eligible: rows.filter(row => !structuralExclusion(row)).length,
    weeks: new Set(rows.map(row => row.week_id)).size, grades, months, exclusions,
  }
}
