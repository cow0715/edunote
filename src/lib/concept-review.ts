import type { ConceptReview, StudentAnswer, Week } from '@/app/share/[token]/share-types'
import { wrongRateScore } from './wrong-rate'

export type ConceptReviewItem = {
  conceptId: string
  label: string
  reviewSteps: readonly string[]
  total: number
  wrong: number
}

/** Recent wrong answers suggest review topics; they do not establish a student's misconception. */
export function buildConceptReview(answers: readonly StudentAnswer[], weeks: readonly Week[]): {
  week: Week | null
  items: ConceptReviewItem[]
} {
  const weekIds = new Set(weeks.map(week => week.id))
  const scoped = answers.filter(answer => answer.exam_question?.exam_type === 'reading'
    && weekIds.has(answer.exam_question.week_id))
  // Choose the latest recorded exam before filtering pending grades or absent concepts.
  // Otherwise an older wrong answer could be recommended as the most recent result.
  const answeredWeeks = new Set(scoped.map(answer => answer.exam_question!.week_id))
  const week = [...weeks].filter(item => answeredWeeks.has(item.id)).sort((a, b) =>
    (a.start_date ?? '').localeCompare(b.start_date ?? '') || a.week_number - b.week_number || a.id.localeCompare(b.id)).at(-1) ?? null
  if (!week) return { week: null, items: [] }

  const byQuestion = new Map<string, StudentAnswer[]>()
  for (const answer of scoped) {
    const question = answer.exam_question!
    if (question.week_id !== week.id) continue
    const records = byQuestion.get(question.id) ?? []
    records.push(answer)
    byQuestion.set(question.id, records)
  }

  const byConcept = new Map<string, ConceptReviewItem>()
  for (const records of byQuestion.values()) {
    const answer = records[0]
    const concept = answer.exam_question!.concept_review
    if (!usableConcept(concept)) continue
    // No timestamp is available to resolve conflicting duplicates. Withhold them
    // instead of choosing an arbitrary grade or mixing stale concept metadata.
    if (records.some(record => record.needs_review === true || record.is_correct !== answer.is_correct
      || !sameConcept(record.exam_question!.concept_review, concept))) continue
    const item = byConcept.get(concept.concept_id) ?? {
      conceptId: concept.concept_id,
      label: concept.label,
      reviewSteps: concept.review_steps,
      total: 0,
      wrong: 0,
    }
    item.total++
    if (!answer.is_correct) item.wrong++
    byConcept.set(item.conceptId, item)
  }
  const items = [...byConcept.values()].filter(item => item.wrong > 0).sort((a, b) =>
    wrongRateScore(b.wrong, b.total) - wrongRateScore(a.wrong, a.total)
    || b.wrong - a.wrong || a.label.localeCompare(b.label, 'ko-KR')).slice(0, 3)
  return { week, items }
}

function usableConcept(concept: ConceptReview | null | undefined): concept is ConceptReview {
  return !!concept?.concept_id.trim() && !!concept.label.trim() && concept.review_steps.length > 0
    && concept.review_steps.every(step => step.trim().length > 0)
}

function sameConcept(a: ConceptReview | null | undefined, b: ConceptReview): boolean {
  return !!a && a.concept_id === b.concept_id && a.label === b.label
    && a.review_steps.length === b.review_steps.length && a.review_steps.every((step, index) => step === b.review_steps[index])
}
