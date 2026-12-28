import { createHash } from 'node:crypto'
import 'server-only'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { SaveError } from '@/lib/db/errors'
import { dateInput, parseInput } from '@/lib/db/input'
import { lockClass, type TeacherTransaction } from '@/lib/db/transaction'
import { lockStudent } from './students'

export async function saveClinicEnrollment(context: TeacherTransaction, input: unknown) {
  const body = parseInput(z.object({
    student_id: z.string().uuid(), clinic_slot_id: z.string().uuid().nullish(),
    start_date: z.preprocess(value => value === '' ? undefined : value, dateInput.optional()),
    action: z.enum(['enroll','unenroll']).optional(),
  }), input)
  const startDate = body.start_date ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const slotId = body.clinic_slot_id ?? null
  const action = body.action ?? (slotId ? 'enroll' : 'unenroll')
  if (action === 'enroll' && !slotId) throw new SaveError('배정할 보충수업 요일이 필요합니다')
  await lockClinicStudent(context, body.student_id)
  return applyEnrollment(context, body.student_id, slotId, startDate, action)
}

async function lockClinicStudent(context: TeacherTransaction, studentId: string) {
  // Same parent-before-student lock order as enrollment/withdrawal saves.
  // The student lock serializes competing clinic assignments even when no row exists yet.
  const classes = (await context.tx.execute(sql`select id from public.class where teacher_id=${context.teacherId}::uuid order by id`)).rows
  for (const cls of classes) await lockClass(context, String(cls.id))
  await lockStudent(context, studentId)
  const active = (await context.tx.execute(sql`select cs.id from public.class_student cs join public.class c on c.id=cs.class_id
    where cs.student_id=${studentId}::uuid and cs.left_at is null and c.archived_at is null
      and c.teacher_id=${context.teacherId}::uuid limit 1`)).rows[0]
  if (!active) throw new SaveError('재원 학생만 보충수업에 배정할 수 있습니다',422)
}

// A class inherits the common week until its first save, even if it has no students.
function eligibleSlot(studentId:string) {
  return sql`exists (
    select 1 from public.class_student cs join public.class c on c.id=cs.class_id
    where cs.student_id=${studentId}::uuid and cs.left_at is null and cs.joined_at<=now()
      and c.teacher_id=s.teacher_id and c.archived_at is null
      and (c.id=s.class_id or (s.class_id is null and not exists (
        select 1 from public.clinic_slot own where own.teacher_id=s.teacher_id and own.class_id=c.id and not own.use_common
      )))
  )`
}

async function applyEnrollment(context: TeacherTransaction, studentId: string, slotId: string | null, startDate: string, action: 'enroll' | 'unenroll') {
  if (slotId) {
    const slot = (await context.tx.execute(sql`select s.id from public.clinic_slot s where s.id=${slotId}::uuid
      and teacher_id=${context.teacherId}::uuid and is_active=true
      and (${action} = 'unenroll' or ${eligibleSlot(studentId)})`)).rows[0]
    if (!slot) throw new SaveError('활성 보충수업 요일을 찾을 수 없습니다',422)
  }
  if (action === 'unenroll') {
    await context.tx.execute(sql`update public.clinic_enrollment set end_date=greatest(start_date,${startDate}::date)
      where teacher_id=${context.teacherId}::uuid and student_id=${studentId}::uuid
        and (end_date is null or end_date>${startDate}::date)
        ${slotId ? sql`and clinic_slot_id=${slotId}::uuid` : sql``}`)
    return { ok: true, enrollment: null }
  }
  const overlapping = (await context.tx.execute(sql`select * from public.clinic_enrollment
    where teacher_id=${context.teacherId}::uuid and student_id=${studentId}::uuid and clinic_slot_id=${slotId}::uuid
      and (end_date is null or end_date>${startDate}::date) order by start_date desc,id for update`)).rows
  const open = overlapping.find(row => !row.end_date)
  let savedId: unknown
  if (open) {
    savedId=open.id
    await context.tx.execute(sql`update public.clinic_enrollment set start_date=${startDate}::date
      where id=${open.id}::uuid and start_date>${startDate}::date`)
  } else if (overlapping[0]) {
    savedId=overlapping[0].id
    await context.tx.execute(sql`update public.clinic_enrollment set end_date=null where id=${savedId}::uuid`)
  } else {
    savedId=(await context.tx.execute(sql`insert into public.clinic_enrollment(teacher_id,student_id,clinic_slot_id,start_date,end_date)
      values(${context.teacherId}::uuid,${studentId}::uuid,${slotId}::uuid,${startDate}::date,null) returning id`)).rows[0].id
  }
  const enrollment=(await context.tx.execute(sql`select to_jsonb(e)||jsonb_build_object('clinic_slot',to_jsonb(s)) as enrollment from public.clinic_enrollment e
    join public.clinic_slot s on s.id=e.clinic_slot_id where e.id=${savedId}::uuid`)).rows[0]?.enrollment as Record<string, unknown> | undefined
  if (!enrollment) throw new SaveError('배정 정보를 확인할 수 없습니다.',409)
  return { ok: true, enrollment }
}

const weekdays = ['mon','tue','wed','thu','fri','sat','sun']
const selection = z.object({
  version: z.string().length(64),
  ids: z.array(z.string().uuid()).max(1000),
}).strict()

export async function studentClinic(context: TeacherTransaction, studentId: string, input?: unknown) {
  const change = input === undefined ? null : parseInput(selection, input)
  if (change) await lockClinicStudent(context, studentId)
  const { tx, teacherId } = context
  const active = await tx.execute(sql`select 1 from public.class_student cs
    join public.class c on c.id=cs.class_id join public.student st on st.id=cs.student_id
    where st.id=${studentId}::uuid and st.teacher_id=${teacherId}::uuid and c.teacher_id=st.teacher_id
    and cs.left_at is null and cs.joined_at<=now() and c.archived_at is null limit 1`)
  if (!active.rows.length) throw new SaveError('재원 중인 학생만 신청할 수 있어요.',403)
  const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  async function snapshot() {
    const { rows } = await tx.execute(sql`select s.id,s.weekday,s.class_id,c.name as class_name, ${eligibleSlot(studentId)} as eligible,s.starts_at::text,s.ends_at::text,
      bool_or(e.start_date<=${day}::date) as enrolled,
      bool_or(e.start_date>${day}::date or e.end_date is not null) as scheduled
      from public.clinic_slot s left join public.class c on c.id=s.class_id and c.teacher_id=s.teacher_id
      left join public.clinic_enrollment e
        on e.clinic_slot_id=s.id and e.student_id=${studentId}::uuid and e.teacher_id=s.teacher_id
        and (e.end_date is null or (e.end_date>${day}::date and e.end_date>e.start_date))
      where s.teacher_id=${teacherId}::uuid and s.is_active
      and (s.class_id is null or (c.id is not null and c.archived_at is null))
      group by s.id,c.name`)
    const slots = rows.filter(row=>row.eligible || (row.class_id==null && (row.enrolled || row.scheduled))).map(row=>({
      className:row.class_name == null ? null : String(row.class_name), legacy:!row.eligible,
      id:String(row.id), weekday:weekdays.indexOf(String(row.weekday)),
      start:String(row.starts_at).slice(0,5), end:String(row.ends_at).slice(0,5),
      enrolled:row.enrolled===true, scheduled:row.scheduled===true,
    })).sort((a,b)=>a.weekday-b.weekday || a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
    const version = createHash('sha256').update(JSON.stringify([studentId,day,slots])).digest('hex')
    return { slots, version }
  }
  const current = await snapshot()
  if (!change) return { ...current, conflict:false }
  if (change.version!==current.version) return { ...current, conflict:true }
  const ids = new Set(change.ids)
  if (ids.size!==change.ids.length || change.ids.some(id=>!current.slots.some(s=>s.id===id))) {
    throw new SaveError('신청 가능한 요일을 확인해 주세요.')
  }
  for (const slot of current.slots) {
    const selected = ids.has(slot.id)
    if (selected===slot.enrolled) continue
    if (slot.scheduled) throw new SaveError('변경 예정인 요일은 선생님께 문의해 주세요.')
    await applyEnrollment(context, studentId, slot.id, day, selected?'enroll':'unenroll')
  }
  // clinic_slot is read-only for the app role. Recheck the actual schedule
  // and enrollment in this transaction so a conflicting edit rolls back all days.
  const saved = await snapshot()
  const expected=current.slots.filter(slot=>!slot.legacy || ids.has(slot.id) || slot.scheduled).map(slot=>({...slot,enrolled:ids.has(slot.id)}))
  if (JSON.stringify(saved.slots)!==JSON.stringify(expected)) {
    throw new SaveError('일정이 바뀌었어요. 닫은 뒤 최신 요일을 확인하고 다시 신청해 주세요.',409)
  }
  return { ...saved, conflict:false }
}
