import { describe, expect, it } from 'vitest'
import {
  exactQuestionKey, questionFamilyClusters, selectLockedHoldout, selectRepresentativeRows,
  structuralExclusion, summarizeDataset, uniqueQuestions, validateLockedHoldout, type ConceptEvalRow,
} from '../../src/lib/question-concept-eval-dataset'

const row = (id: string, patch: Partial<ConceptEvalRow> = {}): ConceptEvalRow => ({
  id, week_id: `week-${id}`, question_number: 1, exam_type: 'reading',
  question_text: `문항 ${id}`, question_stem: null, passage: null, choices: ['A', 'B'],
  question_style: 'objective', sibling_count: 1, sub_label: null,
  correct_answer: 1, correct_answer_text: null, start_date: '2026-03-01', grade_level: 1,
  ...patch,
})
const text = 'The young students carefully explored a beautiful garden while their teacher explained how every living plant depends on the sunlight and water that it receives during the warmer summer months.'

describe('concept evaluation dataset isolation', () => {
  it('deduplicates identical historical content and keys while preserving answer differences', () => {
    const a = row('a', { question_text: '문항\n A' })
    const b = row('b', { question_text: '문항 A' })
    const c = row('c', { question_text: '문항 A', correct_answer: 2 })
    expect(exactQuestionKey(a)).toBe(exactQuestionKey(b))
    expect(uniqueQuestions([a, b, c])).toEqual({ rows: [a, c], duplicateGroups: [['a', 'b']] })
  })

  it('clusters same parent question siblings, even when their text differs', () => {
    const a = row('a')
    const b = row('b', { week_id: a.week_id })
    const families = questionFamilyClusters([a, b, row('c')])
    expect(families.get('a')).toBe(families.get('b'))
    expect(families.get('a')).not.toBe(families.get('c'))
  })

  it('finds modified passages and preserves transitive family isolation', () => {
    const a = row('a', { passage: text })
    const b = row('b', { passage: text.replace('young', 'older').replace('beautiful', 'large') })
    const c = row('c', { week_id: b.week_id })
    const families = questionFamilyClusters([a, b, c])
    expect(families.get('a')).toBe(families.get('b'))
    expect(families.get('a')).toBe(families.get('c'))
  })

  it('detects same original English passage despite markup and different Korean instructions', () => {
    const a = row('a', { question_text: `옳은 것을 고르시오. <u>${text}</u>` })
    const b = row('b', { passage: text.toUpperCase(), question_text: '빈칸에 들어갈 것은?' })
    expect(questionFamilyClusters([a, b]).get('a')).toBe(questionFamilyClusters([a, b]).get('b'))
  })

  it('does not join unrelated items merely sharing a Korean instruction or short English phrase', () => {
    const families = questionFamilyClusters([
      row('a', { question_text: '다음 중 옳은 것은? I think that.' }),
      row('b', { question_text: '다음 중 옳은 것은? I think so.' }),
    ])
    expect(families.get('a')).not.toBe(families.get('b'))
  })

  it('excludes reviewed passages appearing only in question_stem, including edited variants', () => {
    const reviewed = row('reviewed', { question_stem: text })
    const exact = row('exact', { question_stem: text.toUpperCase() })
    const variant = row('variant', { passage: text.replace('young', 'older') })
    const families = questionFamilyClusters([reviewed, exact, variant])
    expect(families.get('reviewed')).toBe(families.get('exact'))
    expect(families.get('reviewed')).toBe(families.get('variant'))
    expect(() => validateLockedHoldout([reviewed, exact, variant], new Set(['reviewed']), ['variant']))
      .toThrow('overlaps 1 reviewed families')
  })

  it('fails locked reuse when a stronger policy links holdout records to each other', () => {
    const reviewed = row('reviewed')
    const first = row('first', { question_stem: text })
    const second = row('second', { question_stem: text.replace('young', 'older') })
    expect(() => validateLockedHoldout([reviewed, first, second], new Set(['reviewed']), ['first', 'second']))
      .toThrow('1 duplicate families')
  })

  it('verifies unchanged independent holdout IDs and rejects missing or duplicated IDs', () => {
    const rows = [row('reviewed'), row('locked')]
    expect(validateLockedHoldout(rows, new Set(['reviewed']), ['locked'])).toEqual({
      reviewedRows: 1, holdoutRows: 1, overlapFamilies: 0, duplicateHoldoutFamilies: 0,
    })
    expect(() => validateLockedHoldout(rows, new Set(['reviewed']), ['missing'])).toThrow('absent')
    expect(() => validateLockedHoldout(rows, new Set(['reviewed']), ['locked', 'locked'])).toThrow('duplicate IDs')
  })

  it('locks a deterministic holdout with one item per unseen family and retains blocked rows', () => {
    const reviewed = row('reviewed', { passage: text })
    const similar = row('similar', { passage: text.replace('young', 'older') })
    const pool = [reviewed, similar, ...Array.from({ length: 16 }, (_, i) => row(`q${i}`, {
      grade_level: i % 4 === 0 ? 3 : 1,
      question_style: i % 4 === 0 ? 'subjective' : 'objective',
      start_date: `2026-0${i % 6 + 3}-01`,
    }))]
    const first = selectLockedHoldout(pool, new Set(['reviewed']), 8)
    const second = selectLockedHoldout([...pool].reverse(), new Set(['reviewed']), 8)
    expect(first.rows.map(value => value.id)).toEqual(second.rows.map(value => value.id))
    expect(first.rows.some(value => ['reviewed', 'similar'].includes(value.id))).toBe(false)
    expect(first.rows.filter(value => structuralExclusion(value))).toHaveLength(2)
    expect(new Set(first.rows.map(value => first.clusters.get(value.id))).size).toBe(8)
  })

  it('fails closed instead of silently shrinking a holdout or ignoring unknown reviewed IDs', () => {
    expect(() => selectLockedHoldout([row('a')], new Set(), 2)).toThrow('Only 1')
    expect(() => selectLockedHoldout([row('a')], new Set(['missing']), 1)).toThrow('absent')
    expect(() => questionFamilyClusters([row('a'), row('a')])).toThrow('Duplicate')
  })

  it('distinguishes eligibility from sample size and keeps scoring exclusions', () => {
    const rows = [row('a'), row('b', { is_void: true }), row('c', { sibling_count: 2 }), row('d', { needs_source_image: true })]
    expect(summarizeDataset(rows)).toMatchObject({ count: 4, eligible: 1, exclusions: {
      non_standard_scoring: 1, ambiguous_scoring_unit: 1, source_incomplete: 1,
    } })
  })

  it('includes known failures before balancing smoke strata without duplicating items', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(`${i}`))
    const strata = new Map(rows.map((value, i) => [value.id, i < 8 ? 'missing' : 'unsupported']))
    const smoke = selectRepresentativeRows(rows, ['3', '5'], strata, 4)
    expect(smoke.slice(0, 2).map(value => value.id)).toEqual(['3', '5'])
    expect(smoke.some(value => value.id === '8' || value.id === '9')).toBe(true)
    expect(new Set(smoke.map(value => value.id)).size).toBe(4)
  })
})
