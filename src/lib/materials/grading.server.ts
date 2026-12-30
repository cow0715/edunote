import 'server-only'
import { createHash } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { staffClasses } from '@/lib/course-access'
import { courseItemTag } from '@/lib/course-exam'
import { loadCourseTags } from '@/lib/course-taxonomy-server'
import { parseCoursePackage, PACKAGE_BYTE_LIMIT } from '@/lib/course-package'
import { createServiceClient } from '@/lib/supabase/service'
import { loadWeeklyMockMaterial, MaterialReadError } from '@/lib/weekly-mock-material.server'
import { pointError, type GradingState } from './grading'
import type { CourseTag } from '@/lib/course-taxonomy'
import type { parseWeeklyMock } from '@/lib/weekly-mock-zip'

const uuid = z.string().uuid()
const pointsSchema = z.array(z.union([z.literal(2), z.literal(3)])).min(12).max(45)
const action = z.discriminatedUnion('op', [
  z.object({ op: z.literal('approve'), materialId: uuid, approved: z.literal(true),
    hash: z.string().regex(/^[a-f0-9]{64}$/), points: pointsSchema,
    answers: z.array(z.number().int().min(1).max(5)).max(45) }).strict(),
  z.object({ op: z.literal('assign'), materialId: uuid,
    targets: z.array(z.object({ classId: uuid, weekId: uuid }).strict()).min(1).max(100) }).strict(),
])
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
const fail = (error: string, status = 400) => reply({ error }, status)
const unavailable = () => fail('채점 승인 설정을 확인할 수 없습니다. DB 적용 상태를 확인해 주세요.', 503)

async function context(id: string) {
  const staff = await staffClasses()
  const teacher = staff.ownerId
  if (!staff.teacher || !teacher) return fail('담당 강사만 사용할 수 있습니다.', 403)
  const db = createServiceClient()
  const { data, error } = await db.from('weekly_mock_material').select('source_hash,grading')
    .eq('teacher_id', teacher).eq('id', id).eq('source_format', 'ex2').maybeSingle()
  if (error) return unavailable()
  if (!data) return fail('보관한 자료를 찾지 못했습니다.', 404)
  const approval = data.grading
  if (approval && (approval.hash !== data.source_hash || approval.teacher !== teacher ||
      !pointsSchema.safeParse(approval.points).success)) return fail('승인한 원본과 일치하지 않습니다.', 409)
  return { db, teacher, hash: data.source_hash as string, approval,
    classes: staff.classes.filter(c => c.learning_mode === 'csat') }
}

export async function gradingState(id: string) {
  if (!uuid.safeParse(id).success) return fail('자료 번호를 확인하세요.')
  const ctx = await context(id)
  if (ctx instanceof Response) return ctx
  const { db, hash, approval, classes } = ctx
  if (!approval || !classes.length) return reply({
    hash, approval: approval ? { points: approval.points, at: approval.at } : null, classes: [],
  })
  const weeks = await db.from('week').select('id,class_id,week_number,start_date')
    .in('class_id', classes.map(c => c.id)).order('week_number')
  if (weeks.error) return fail('주차 목록 조회에 실패했습니다.', 503)
  const exams = await db.from('course_exam').select('week_id').eq('weekly_material_id', id)
  if (exams.error) return unavailable()
  const assigned = new Set(exams.data.map(e => e.week_id))
  return reply({
    hash, approval: { points: approval.points, at: approval.at },
    classes: classes.map(c => ({
      id: c.id, name: c.name,
      weeks: weeks.data.filter(w => w.class_id === c.id).map(w => ({
        id: w.id, label: w.week_number + '주차 · ' + (w.start_date || '수업일 미정'), assigned: assigned.has(w.id),
      })),
    })),
  } satisfies GradingState)
}

// Parse the verified upload again. Neither a browser nor the stored text preview supplies the key.
export function courseSnapshot(archive: ReturnType<typeof parseWeeklyMock>, points: number[], tags: CourseTag[]) {
  const { data, preview, figures, documentBytes } = archive
  const error = pointError(points, data.material.kind === 'full_mock')
  if (error) throw new Error(error)
  if (!preview.answersMatched || data.warnings.length) throw new Error('별도 정답표와 제작 경고를 확인한 뒤 새 판본으로 등록하세요.')
  const course = parseCoursePackage({ ...data, items: data.items.map(q => ({ ...q, points: points[q.seat - 1] })) })
  // Only annotate the course copy. Do not leave a contradictory printed point label on the question.
  const originals = new Map(data.items.map(q => [q.seat, q.points]))
  for (const q of course.items) {
    if (q.points === originals.get(q.seat)) continue
    for (const block of q.layout) {
      if (block.t === 'stem') {
        block.html = block.html.replace(/\[[23]점\]/g, '').trimEnd() + ' [채점 ' + q.points + '점]'
      }
    }
  }
  const assets: Record<string, string> = Object.create(null)
  let size = documentBytes
  for (const path of course.figures) {
    const file = figures.get(path)
    if (!file) throw new Error('도표 원본이 없습니다.')
    size += file.length
    assets[path] = 'data:image/svg+xml;base64,' + Buffer.from(file).toString('base64')
  }
  if (size > PACKAGE_BYTE_LIMIT) throw new Error('수능반 패키지 용량 4MB를 초과합니다.')
  const review = { items: course.items, tokens: course.tokens, assets,
    ...(course.textStyles && { text_styles: course.textStyles }) }
  const digest = createHash('sha256').update(JSON.stringify([course.material, course.keys, review])).digest('hex')
  const items = course.keys.map((q, i) => {
    const tagId = courseItemTag(q, tags, course.keys.length, i)
    return tagId ? { ...q, tagId } : q
  })
  return { name: course.material.name, items, digest, review }
}

export async function submitGrading(raw: unknown) {
  const parsed = action.safeParse(raw)
  if (!parsed.success) return fail('승인 정보 또는 배정할 반과 주차를 확인하세요.')
  const input = parsed.data
  const ctx = await context(input.materialId)
  if (ctx instanceof Response) return ctx
  const { db, hash, approval, teacher, classes } = ctx
  if (input.op === 'assign') {
    if (!approval) return fail('먼저 배점 확정과 채점 승인을 완료하세요.', 409)
    if (new Set(input.targets.map(t => t.classId)).size !== input.targets.length)
      return fail('한 번에 반마다 한 주차씩 선택하세요.')
    if (input.targets.some(t => !classes.some(c => c.id === t.classId)))
      return fail('담당 수능반만 선택할 수 있습니다.', 403)
  } else if (hash !== input.hash) return fail('자료가 변경됐습니다. 다시 확인하세요.', 409)
  const args = { p_teacher: teacher, p_material: input.materialId, p_hash: hash }
  const tags = input.op === 'assign' ? await loadCourseTags(teacher) : []
  let snapshot
  try {
    const source = await loadWeeklyMockMaterial(teacher, input.materialId)
    const archive = await source.readArchive()
    if (archive.sha256 !== hash) return fail('원본이 변경됐습니다.', 409)
    if (input.op === 'approve' && (input.answers.length !== archive.preview.items.length ||
      archive.preview.items.some((q, i) => q.answer !== input.answers[i])))
      return fail('확인한 정답과 원본이 다릅니다. 다시 검토하세요.', 409)
    snapshot = courseSnapshot(archive, input.op === 'approve' ? input.points : approval.points, tags)
  } catch (e) {
    if (e instanceof MaterialReadError) return fail(e.message, e.status)
    return fail(e instanceof Error ? e.message : '원본을 확인하세요.', 422)
  }
  if (input.op === 'approve') {
    const { error } = await db.rpc('approve_weekly_grading', { ...args, p_points: input.points })
    if (error) return error.message.includes('already_approved')
      ? fail('이미 다른 배점으로 승인했습니다. 새로고침해 주세요.', 409) : unavailable()
    return reply({ message: '채점을 승인했습니다. 수능반과 주차를 선택하세요.' })
  }
  const { data, error } = await db.rpc('assign_weekly_grading', { ...args, p_targets: input.targets, p_package: snapshot })
  if (error) {
    if (error.code === '23505' || error.message.includes('package_conflict'))
      return fail('같은 이름의 다른 시험이 있어 전체 배정을 취소했습니다. 기존 시험을 확인하세요.', 409)
    if (error.message.includes('invalid_target')) return fail('반 또는 주차가 변경되어 전체 배정을 취소했습니다.', 409)
    return fail('배정 결과를 확인할 수 없습니다. 목록을 새로고침하세요.', 503)
  }
  revalidatePath('/course/manage')
  revalidatePath('/share/[token]', 'page')
  return reply({ message: '신규 배정 ' + data + '개 반 · 기존 배정 유지 ' + (input.targets.length - data) + '개 반' })
}
