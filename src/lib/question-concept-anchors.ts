import {
  isQuestionConceptId, normalizeConceptQuote,
  type ConceptEvidence, type QuestionConceptAssessment, type QuestionConceptSource,
} from './question-concepts'

export type ConceptAnchor = {
  /** Offsets refer to the untouched source field, not generated or normalized text. */
  id: string
  kind: 'marked' | 'blank' | 'option_phrase' | 'sentence'
  target: ConceptEvidence
  evidence: ConceptEvidence
}

type Span = { start: number; end: number }

function trimmedSpan(text: string, start: number, end: number): Span {
  while (start < end && /\s/.test(text[start])) start++
  while (end > start && /\s/.test(text[end - 1])) end--
  return { start, end }
}

function contexts(text: string): Span[] {
  const spans: Span[] = []
  let start = 0
  const add = (end: number) => {
    const span = trimmedSpan(text, start, end)
    if (span.end > span.start) spans.push(span)
    start = end
  }
  // PDF soft line breaks must not cut the subject away from its verb.
  for (const match of text.matchAll(/[.!?](?=\s|$)|\n\s*\n/g)) add(match.index + match[0].length)
  add(text.length)
  return spans.flatMap(span => {
    if (normalizeConceptQuote(text.slice(span.start, span.end)).length <= 600) return [span]
    // A long unpunctuated list can still contain independent lines. Never truncate a line.
    const lines: Span[] = []
    for (const match of text.slice(span.start, span.end).matchAll(/[^\r\n]+/g)) {
      const line = trimmedSpan(text, span.start + match.index, span.start + match.index + match[0].length)
      if (normalizeConceptQuote(text.slice(line.start, line.end)).length <= 600) lines.push(line)
    }
    return lines
  })
}

/** Build selectable, verbatim source locations without consulting keys, explanations or tags. */
export function buildConceptAnchors(source: QuestionConceptSource): ConceptAnchor[] {
  const anchors: ConceptAnchor[] = []
  const fields: { field: ConceptEvidence['field']; text: string | null | undefined; choice_index?: number }[] = [
    { field: 'question_text', text: source.question_text },
    { field: 'question_stem', text: source.question_stem },
    { field: 'passage', text: source.passage },
    ...(source.choices ?? []).map((text, choice_index) => ({ field: 'choices' as const, text, choice_index })),
  ]
  for (const { field, text, choice_index } of fields) {
    if (!text) continue
    const location = choice_index === undefined ? { field } : { field, choice_index }
    const sourceText = normalizeConceptQuote(text)
    const seen = new Set<string>()
    for (const context of contexts(text)) {
      const evidenceText = text.slice(context.start, context.end)
      const normalizedEvidence = normalizeConceptQuote(evidenceText)
      if (normalizedEvidence.length < 8 || !/[A-Za-z]/.test(evidenceText)) continue
      const evidenceStart = sourceText.indexOf(normalizedEvidence)
      // Keep the same uniqueness rule as gateQuestionConcept; IDs do not waive grounding.
      if (evidenceStart < 0 || sourceText.indexOf(normalizedEvidence, evidenceStart + 1) >= 0) continue
      const add = (start: number, end: number, kind: ConceptAnchor['kind']) => {
        const targetText = text.slice(start, end)
        const normalizedTarget = normalizeConceptQuote(targetText)
        if (normalizedTarget.length < 2 || normalizedTarget.length > 600) return
        const targetStart = normalizedEvidence.indexOf(normalizedTarget)
        if (targetStart < 0 || normalizedEvidence.indexOf(normalizedTarget, targetStart + 1) >= 0) return
        const id = `${field}${choice_index === undefined ? '' : `[${choice_index}]`}:${start}-${end}@${context.start}-${context.end}`
        if (seen.has(id)) return
        seen.add(id)
        anchors.push({ id, kind, target: { ...location, text: targetText }, evidence: { ...location, text: evidenceText } })
      }
      const contextAnchorStart = anchors.length
      // Keep source markup in the selected span. Stripping it changes the evidence.
      for (const match of evidenceText.matchAll(/<u\b[^>]*>[\s\S]*?<\/u>|(?<!\w)_{1,2}[^_\r\n]+_{1,2}(?!\w)/gi)) {
        add(context.start + match.index, context.start + match.index + match[0].length, 'marked')
      }
      for (const match of evidenceText.matchAll(/_{2,}|\(\s*\)|\[\s*\]/g)) {
        add(context.start + match.index, context.start + match.index + match[0].length, 'blank')
      }
      // Offer only the narrowest available source-defined tier within each context.
      // Multiple real marked targets remain distinct; broader alternatives would let
      // independent models name the same target with incompatible ranges.
      if (anchors.length > contextAnchorStart) continue
      for (const match of evidenceText.matchAll(/[①-⑳][^①-⑳.!?\r\n]+/g)) {
        const target = trimmedSpan(text, context.start + match.index, context.start + match.index + match[0].length)
        add(target.start, target.end, 'marked')
      }
      if (anchors.length > contextAnchorStart) continue
      if (field !== 'choices') {
        for (const option of source.choices ?? []) {
          const phrase = option.trim()
          if (phrase.length < 2 || !/[A-Za-z]/.test(phrase)) continue
          let offset = evidenceText.indexOf(phrase)
          while (offset >= 0) {
            const before = evidenceText[offset - 1] ?? ''
            const after = evidenceText[offset + phrase.length] ?? ''
            if (!(/[A-Za-z]/.test(phrase[0]) && /[A-Za-z]/.test(before))
              && !(/[A-Za-z]/.test(phrase.at(-1)!) && /[A-Za-z]/.test(after))) {
              add(context.start + offset, context.start + offset + phrase.length, 'option_phrase')
            }
            offset = evidenceText.indexOf(phrase, offset + 1)
          }
        }
      }
      if (anchors.length > contextAnchorStart) continue
      // Unmarked O/X sentences and full-sentence options still have an exact source location.
      add(context.start, context.end, 'sentence')
    }
  }
  return anchors
}

/** Public benchmark payload; deliberately whitelist problem content rather than spreading source. */
export function buildConceptProblemPayload(source: QuestionConceptSource) {
  return {
    question_text: source.question_text, question_stem: source.question_stem ?? null,
    passage: source.passage ?? null, choices: source.choices ?? null, question_style: source.question_style,
    anchors: buildConceptAnchors(source),
  }
}

export function normalizeConceptAssessment(value: unknown, anchors: readonly ConceptAnchor[]): QuestionConceptAssessment {
  const malformed = () => new Error('세부 개념 assessment 필수 필드 또는 형식이 잘못되었습니다.')
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw malformed()
  const row = value as Record<string, unknown>
  if (!['concept_id', 'anchor_id', 'scope', 'answer_consistent', 'solved_answer', 'reasoning']
    .every(key => Object.prototype.hasOwnProperty.call(row, key))) throw malformed()
  if (!['single_concept', 'compound', 'unsupported'].includes(String(row.scope))
    || typeof row.answer_consistent !== 'boolean'
    || typeof row.reasoning !== 'string' || !row.reasoning.trim() || row.reasoning.length > 2000
    || !(row.solved_answer === null
      || (typeof row.solved_answer === 'number' && Number.isInteger(row.solved_answer) && row.solved_answer > 0)
      || (typeof row.solved_answer === 'string' && row.solved_answer.trim().length > 0 && row.solved_answer.length <= 300))) throw malformed()
  const single = row.scope === 'single_concept'
  const anchor = typeof row.anchor_id === 'string' ? anchors.find(item => item.id === row.anchor_id) : undefined
  if (single ? !isQuestionConceptId(row.concept_id) || !anchor : row.concept_id !== null || row.anchor_id !== null) throw malformed()
  return {
    concept_id: single ? row.concept_id as QuestionConceptAssessment['concept_id'] : null,
    target: anchor ? { ...anchor.target } : null, evidence: anchor ? { ...anchor.evidence } : null,
    scope: row.scope as QuestionConceptAssessment['scope'], answer_consistent: row.answer_consistent,
    solved_answer: row.solved_answer as QuestionConceptAssessment['solved_answer'], reasoning: row.reasoning.trim(),
  }
}
