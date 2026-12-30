import type { parseWeeklyMock } from '../weekly-mock-zip'
type Archive = ReturnType<typeof parseWeeklyMock>
type Choice = 1 | 2 | 3 | 4 | 5
type Evidence = { source: 'author' | 'answer_sheet' | 'printed' | 'teacher' | 'inferred'; ref?: string }
export type Field<T> =
  | { status: 'missing' | 'conflict'; value: null; evidence: Evidence[] }
  | { status: 'candidate' | 'verified'; value: T; evidence: Evidence[] }
type Issue = { code: string; seat?: number; blocks: ('grading' | 'review')[] }
export type ExamContent = {
  schemaVersion: 1
  kind: 'half_mock' | 'full_mock'
  title: string
  paperNo: number | null
  form: string | null
  source: {
    format: 'ex2' | 'pdf' | 'manual'
    materialId: string | null
    externalId: string | null
    revision: number | null
    contractVersion: string | null
  }
  questions: Array<{
    seat: number
    origin?: { examKey?: string; itemKey?: string; number?: number; groupKey?: string }
    answer: Field<Choice>
    points: Field<2 | 3>
    type: string | null
    content?: { stem?: string; passage?: string; choices?: string[] }
    explanationUnit?: string
    explanation?: string
  }>
  // Private input to the course parser. Never send raw layout or keys to the catalog.
  review?: {
    items: Archive['data']['items']
    tokens: unknown
    text_styles: Archive['data']['style']['text_styles']
    assets: ReadonlyMap<string, Uint8Array>
  }
  issues: Issue[]
}

export function checkGrading(mock: Pick<ExamContent, 'kind' | 'questions'>): Issue[] {
  const issues: Issue[] = []
  const block = (code: string, seat?: number) => issues.push({ code, seat, blocks: ['grading', 'review'] })
  if (mock.questions.length !== (mock.kind === 'half_mock' ? 12 : 45)) block('item_count')
  let sum = 0
  mock.questions.forEach((q, i) => {
    if (q.seat !== i + 1) block('seat', q.seat)
    if (!q.type?.trim()) block('type', q.seat)
    for (const key of ['answer', 'points'] as const) {
      const field = q[key]
      if (field.status !== 'verified') block(key + '_' + field.status, q.seat)
      else if (
        !(key === 'answer' ? [1, 2, 3, 4, 5] : [2, 3]).includes(field.value) ||
        !field.evidence.some((e) => e.source !== 'inferred')
      )
        block(key + '_invalid', q.seat)
    }
    sum += q.points.value ?? 0
  })
  if (mock.kind === 'full_mock' && sum !== 100) block('total')
  return issues
}

// Only call with the validated ZIP result. Ignore approval fields in uploaded JSON.
export function fromWeeklyMock(archive: Archive, materialId: string | null = null): ExamContent {
  const { data, release, preview, figures } = archive
  const items = [...data.items].sort((a, b) => a.seat - b.seat)
  const questions = items.map((item): ExamContent['questions'][number] => {
    const answer = Number(item.answer) as Choice
    const matched = release?.expected_answers?.[item.seat - 1] === String(answer)
    const author: Evidence = { source: 'author', ref: 'items/' + item.seat }
    return {
      seat: item.seat,
      origin: {
        examKey: item.source_exam_key,
        itemKey: item.source_key,
        number: item.question_number,
        groupKey: item.source_group_key ?? undefined,
      },
      answer: {
        value: answer,
        status: matched ? 'verified' : 'candidate',
        evidence: matched ? [author, { source: 'answer_sheet', ref: 'release.expected_answers' }] : [author],
      },
      points:
        item.points === null
          ? { status: 'missing', value: null, evidence: [] }
          : item.points === 2 || item.points === 3
            ? { status: 'candidate', value: item.points, evidence: [author] }
            : { status: 'conflict', value: null, evidence: [author] },
      type: item.question_type.trim() || null,
      content: { stem: item.question_text, passage: item.passage, choices: item.choices },
      explanationUnit: item.explanation.unit,
    }
  })
  const kind = data.material.kind
  const issues = checkGrading({ kind, questions })
  if (kind === 'full_mock') issues.push({ code: 'full_profile', blocks: ['grading', 'review'] })
  const bytes = [...figures.values()].reduce((n, b) => n + b.length, archive.documentBytes)
  if (bytes > 4_000_000) issues.push({ code: 'review_size', blocks: ['review'] })
  if (data.warnings.length) issues.push({ code: 'producer_warning', blocks: ['review'] })
  return {
    schemaVersion: 1,
    kind,
    title: preview.title,
    paperNo: preview.number,
    form: preview.form || null,
    source: {
      format: 'ex2',
      materialId,
      externalId: preview.externalId,
      revision: release?.revision ?? null,
      contractVersion: release?.contract_version ?? null,
    },
    questions,
    issues,
    review: { items, tokens: data.style.tokens ?? {}, text_styles: data.style.text_styles, assets: figures },
  }
}

export function catalogFacts(mock: ExamContent) {
  const confirmed = mock.questions.filter(
    (q) => q.points.status === 'verified' && q.answer.status === 'verified',
  ).length
  const total = mock.questions.some((q) => q.points.value === null)
    ? null
    : mock.questions.reduce((sum, q) => sum + (q.points.value ?? 0), 0)
  return { mockKind: mock.kind, confirmed, total, blockers: [...new Set(mock.issues.map((i) => i.code))] }
}
