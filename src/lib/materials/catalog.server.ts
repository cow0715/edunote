import 'server-only'
import { z } from 'zod'
import { createServiceClient } from '@/lib/supabase/service'
import { getAuth, getTeacherId } from '@/lib/api'
import type { CatalogProvider, MaterialSummary, ListInput, CatalogPage, Ref } from './contracts'

const columns = 'id,title,course,paper_no,form,item_count,approved_at,catalog,source_format'
type Row = {
  source_format: 'ex2' | 'pdf'
  id: string
  title: string
  course: string
  paper_no: number
  form: string
  item_count: number
  approved_at: string | Date
  catalog: null | {
    gradingApproved?: boolean
    files?: unknown
    mockKind?: 'half_mock' | 'full_mock'
    filename: string
    bytes: number
    origin: MaterialSummary['origin']
    total: number | null
    confirmed: number
    blockers: string[]
  }
}
function summary(row: Row): MaterialSummary {
  const meta = row.catalog
  const ready = row.source_format === 'ex2' && meta?.gradingApproved === true &&
    meta.confirmed === row.item_count && meta.blockers?.length === 0
  return {
    ref: { kind: 'teacher_mock', id: row.id, versionId: row.id },
    title: row.title,
    updatedAt:
      row.approved_at instanceof Date
        ? row.approved_at.toISOString()
        : row.approved_at.replace(/\+00:00$/, 'Z'),
    teacherMock: {
      format: row.source_format,
      mockKind: meta?.mockKind ?? 'half_mock',
      course: row.course,
      paperNo: row.paper_no,
      form: row.form,
      total: meta?.total ?? null,
    },
    origin: meta?.origin ?? 'unknown',
    review: 'approved',
    work: 'succeeded',
    counts: { expected: row.item_count, confirmed: meta?.confirmed ?? null, banked: null },
    capabilities: { requestBank: false, assignCourse: ready, mobileReview: false },
    blockers: ready ? [] : [...(meta?.blockers ?? ['legacy_review']), 'course_unavailable'],
  }
}
const teacherMocks: CatalogProvider = {
  kind: 'teacher_mock',
  async list({ teacherId, q, limit, after }) {
    let query = createServiceClient()
      .from('weekly_mock_material')
      .select(columns)
      .eq('teacher_id', teacherId)
      .eq('source_format', 'ex2')
    if (q) query = query.ilike('title', '%' + q.replace(/[\\%_*]/g, '\\$&') + '%')
    if (after) {
      const t = after.updatedAt
      query =
        after.kind === 'teacher_mock'
          ? query.or('approved_at.lt.' + t + ',and(approved_at.eq.' + t + ',id.gt.' + after.id + ')')
          : query.lte('approved_at', t)
    }
    const { data, error } = await query
      .order('approved_at', { ascending: false })
      .order('id')
      .limit(limit + 1)
    if (error || !data) throw new Error('목록 조회 실패')
    return { items: data.slice(0, limit).map(summary), hasMore: data.length > limit }
  },
  async detail(teacherId, id, versionId) {
    if (id !== versionId) return null
    const { data, error } = await createServiceClient()
      .from('weekly_mock_material')
      .select(columns + ',source_hash')
      .eq('teacher_id', teacherId)
      .eq('source_format', 'ex2')
      .eq('id', id)
      .maybeSingle()
    if (error) throw new Error('자료 조회 실패')
    if (!data) return null
    const row = data as unknown as Row & { source_hash: string }
    return {
      summary: summary(row),
      files: [
        {
          role: 'package',
          filename: row.catalog?.filename ?? row.title + '.zip',
          bytes: row.catalog?.bytes ?? null,
          sha256: row.source_hash,
        },
      ],
    }
  },
}
export const providers: CatalogProvider[] = [teacherMocks]
export const kindSchema = z.literal('teacher_mock')
const cursorSchema = z.object({
  updatedAt: z.iso.datetime(),
  kind: kindSchema,
  id: z.string().uuid(),
})
const schema = z.object({
  kind: kindSchema.optional(),
  q: z.string().trim().max(120).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z
    .string()
    .max(512)
    .regex(/^[\w-]+$/)
    .optional(),
})
export function parseList(url: URL) {
  const result = schema.safeParse(Object.fromEntries(url.searchParams))
  if (!result.success) return null
  const { cursor, ...rest } = result.data
  try {
    const after = cursor
      ? cursorSchema.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')))
      : undefined
    if (rest.kind && after && rest.kind !== after.kind) return null
    return { ...rest, after }
  } catch {
    return null
  }
}
export async function listMaterials(
  input: ListInput & { kind?: Ref['kind'] },
  sources = providers,
): Promise<CatalogPage> {
  const selected = sources.filter((p) => !input.kind || p.kind === input.kind)
  const groups = await Promise.allSettled(selected.map((p) => p.list(input)))
  const unavailableKinds = selected.filter((_, i) => groups[i].status === 'rejected').map((p) => p.kind)
  if (unavailableKinds.length === selected.length) throw new Error('자료실 조회 실패')
  const results = groups.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  const merged = results
    .flatMap((r) => r.items)
    .sort((a, b) => {
      const ms = Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
      const fraction = (s: string) => (s.match(/\.(\d+)/)?.[1] ?? '').padEnd(9, '0')
      return (
        ms ||
        fraction(b.updatedAt).localeCompare(fraction(a.updatedAt)) ||
        a.ref.kind.localeCompare(b.ref.kind) ||
        a.ref.id.localeCompare(b.ref.id)
      )
    })
  const items = merged.slice(0, input.limit)
  const tail = items.at(-1)
  const more = merged.length > input.limit || results.some((r) => r.hasMore)
  const nextCursor =
    tail && more && !unavailableKinds.length
      ? Buffer.from(
          JSON.stringify({ updatedAt: tail.updatedAt, ...{ kind: tail.ref.kind, id: tail.ref.id } }),
        ).toString('base64url')
      : null
  return { items, nextCursor, unavailableKinds }
}
export async function owner() {
  const { supabase, user } = await getAuth()
  return user && getTeacherId(supabase, user.id)
}
export function reject(status: number, code: string, error: string) {
  return Response.json({ error, code, retryable: status >= 500 }, { status })
}
