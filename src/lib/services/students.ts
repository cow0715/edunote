import {syncExams} from './course-roster'
import 'server-only'
import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { z } from 'zod'
import { uniqueSchool } from '@/lib/school-directory'
import { SaveError } from '@/lib/db/errors'
import { checkRoster } from '@/lib/student-batch'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { dateInput,parseInput } from '@/lib/db/input'
import { executeStatements, insertRows, updateRows, deleteRows } from '@/lib/db/statements'
import { lockClass, type TeacherTransaction } from '@/lib/db/transaction'

const optionalText = z.string().nullable().optional()
const studentInput = z.object({ name: z.string().trim().min(1).max(200), phone: optionalText,
  father_phone: optionalText, mother_phone: optionalText, school: optionalText, grade: optionalText, memo: optionalText })
const moment = z.string().refine(value => !Number.isNaN(Date.parse(value)), '날짜가 올바르지 않습니다.')

export async function lockStudent({ tx, teacherId }: TeacherTransaction, studentId: string) {
  const result = await tx.execute(sql`select * from public.student where id=${studentId}::uuid and teacher_id=${teacherId}::uuid for update`)
  if (!result.rows[0]) throw new SaveError('학생 접근 권한이 없습니다.', 403)
  return result.rows[0]
}

async function lockedRoster({tx,teacherId}:TeacherTransaction){
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext('student-roster'),hashtext(${teacherId}::text))`)
  const result=await tx.execute(sql`select id,name,phone from public.student where teacher_id=${teacherId}::uuid`)
  return result.rows.map(row=>({id:String(row.id),name:String(row.name),phone:row.phone?String(row.phone):null}))
}
async function checkPhone(context:TeacherTransaction,phone:string|null|undefined,except?:string){
  const mobile=koreanKakaoMobile(phone)
  if(mobile&&(await lockedRoster(context)).some(r=>r.id!==except&&koreanKakaoMobile(r.phone)===mobile))
    throw new SaveError('이미 등록된 학생 번호입니다. 명부에서 기존 학생을 확인하세요.',409)
}

function validateSchool(school: string | null | undefined, previous?: unknown) {
  if (school && school !== previous && !uniqueSchool(school)) {
    throw new SaveError('검색 결과에서 학교를 선택해 주세요.')
  }
}

export async function registerStudent(context: TeacherTransaction, input: unknown) {
  const { class_id, joined_at, ...values } = parseInput(studentInput.extend({
    class_id: z.string().uuid().nullish(), joined_at: moment.nullish(),
  }), input)
  validateSchool(values.school)
  // All class membership paths acquire class before student (same as grading).
  if (class_id) await lockClass(context, class_id)
  await checkPhone(context,values.phone)
  const id = randomUUID()
  await executeStatements(context.tx, insertRows('student', [{ id, teacher_id: context.teacherId, ...values }]))
  if (class_id) await executeStatements(context.tx, insertRows('class_student', [{ class_id, student_id: id,
    left_at: null, ...(joined_at ? { joined_at } : {}) }], ['class_id', 'student_id']))
  if(class_id)await syncExams(context,class_id,undefined,[id])
  const result = await context.tx.execute(sql`select * from public.student where id=${id}::uuid`)
  if (!result.rows[0]) throw new SaveError('학생 저장에 실패했습니다.', 409)
  return result.rows[0]
}

export async function enrollStudent(context: TeacherTransaction, classId: string, input: unknown) {
  const { student_id, joined_at } = parseInput(z.object({ student_id: z.string().uuid(), joined_at: moment.nullish() }), input)
  await lockClass(context, classId)
  await lockStudent(context, student_id)
  await executeStatements(context.tx, insertRows('class_student', [{ class_id: classId, student_id,
    left_at: null, ...(joined_at ? { joined_at } : {}) }], ['class_id', 'student_id']))
  await syncExams(context,classId,undefined,[student_id])
  const result = await context.tx.execute(sql`select cs.*,to_jsonb(s) as student from public.class_student cs
    join public.student s on s.id=cs.student_id where cs.class_id=${classId}::uuid and cs.student_id=${student_id}::uuid`)
  if (!result.rows[0]) throw new SaveError('반 배정에 실패했습니다.', 409)
  return result.rows[0]
}

export async function changeEnrollment(context: TeacherTransaction, studentId: string, classId: string | null,
  action: 'join_date' | 'withdraw', input: unknown) {
  const parsed = parseInput(z.object({ joined_at: moment.optional(), left_at: moment.optional() }), input)
  if (action === 'join_date' && !parsed.joined_at) throw new SaveError('등록일 필요')
  const leftAt = parsed.left_at ?? new Date().toISOString()
  // A global withdrawal locks all owned classes in stable order, then student.
  const classes = classId ? [classId] : (await context.tx.execute(sql`select id from public.class order by id`)).rows.map(row => String(row.id))
  for (const id of classes) await lockClass(context, id)
  await lockStudent(context, studentId)
  if (classes.length) await executeStatements(context.tx, [updateRows('class_student',
    action === 'join_date' ? { joined_at: parsed.joined_at } : { left_at: leftAt },
    sql`student_id=${studentId}::uuid and class_id in (${sql.join(classes.map(id => sql`${id}::uuid`), sql`, `)})
      ${classId ? sql`` : sql`and left_at is null and class_id in (select id from public.class where archived_at is null)`}`, !!classId)])
  if(action==='join_date')for(const group of classes)await syncExams(context,group,undefined,[studentId])
  if (action === 'withdraw') {
    await context.tx.execute(sql`update public.clinic_enrollment ce
      set end_date=greatest(ce.start_date,${leftAt.slice(0, 10)}::date)
      where ce.student_id=${studentId}::uuid and ce.teacher_id=${context.teacherId}::uuid
        and (ce.end_date is null or ce.end_date>${leftAt.slice(0, 10)}::date)
        and not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id
          where cs.student_id=${studentId}::uuid and cs.left_at is null and c.archived_at is null)`)
  }
  return { ok: true }
}

export async function editStudent(context: TeacherTransaction, studentId: string, input: unknown) {
  const values = parseInput(studentInput, input)
  await checkPhone(context,values.phone,studentId)
  const existing = await lockStudent(context, studentId)
  validateSchool(values.school, existing.school)
  await executeStatements(context.tx, [updateRows('student', values, sql`id=${studentId}::uuid`, true)])
  return (await context.tx.execute(sql`select * from public.student where id=${studentId}::uuid`)).rows[0]
}

export async function removeStudent(context: TeacherTransaction, studentId: string) {
  const classes = (await context.tx.execute(sql`select id from public.class order by id`)).rows
  for (const row of classes) await lockClass(context, String(row.id))
  await lockStudent(context, studentId)
  await executeStatements(context.tx, [deleteRows('student', sql`id=${studentId}::uuid` )])
  return { ok: true }
}

const textField=z.string().trim().max(200)
const batchSchema=z.discriminatedUnion('mode',[
  z.object({mode:z.literal('create'),classId:z.string().uuid().nullable(),date:dateInput,confirmed:z.boolean(),
    rows:z.array(z.object({name:textField.min(1),phone:textField,mother_phone:textField,father_phone:textField,school:textField,grade:textField}).strict()).min(1).max(100)}).strict(),
  z.object({mode:z.literal('assign'),classId:z.string().uuid(),date:dateInput,ids:z.array(z.string().uuid()).min(1).max(100)}).strict()
])
export async function saveRosterBatch(context:TeacherTransaction,input:unknown){
  const data=parseInput(batchSchema,input)
  const {tx,teacherId}=context
  const classId=data.classId
  if(classId&&(await lockClass(context,classId)).archived_at)throw new SaveError('종료된 수업입니다.',409)
  let ids:string[]=[]
  let skipped=0
  if(data.mode==='create'){
    const result=checkRoster(data.rows,await lockedRoster(context))
    if(result.errors.length)throw new SaveError(result.errors[0],409)
    if(result.warnings.length&&!data.confirmed)throw new SaveError('동명이인 또는 번호 없는 학생이 있습니다. 명부를 다시 확인하세요.',409)
    const rows=data.rows.map(row=>({...row,id:randomUUID(),teacher_id:teacherId}))
    ids=rows.map(r=>r.id)
    await executeStatements(tx,insertRows('student',rows))
  }else{
    const unique=[...new Set(data.ids)].sort()
    const requested=sql.join(unique.map(id=>sql`${id}::uuid`),sql`, `)
    const found=await tx.execute(sql`select id from public.student where teacher_id=${teacherId}::uuid and id in (${requested}) order by id for update`)
    if(found.rows.length!==unique.length)throw new SaveError('담당 학생을 다시 확인하세요.',403)
    const existing=await tx.execute(sql`select student_id,left_at from public.class_student where class_id=${classId}::uuid and student_id in (${requested})`)
    if(existing.rows.some(r=>r.left_at))throw new SaveError('퇴원 이력이 있는 학생은 상세 화면에서 개별 재등록하세요.',409)
    const active=new Set(existing.rows.map(r=>String(r.student_id)))
    ids=unique.filter(id=>!active.has(id))
    skipped=active.size
  }
  if(classId&&ids.length)await executeStatements(tx,insertRows('class_student',ids.map(student_id=>({
    student_id,class_id:classId,joined_at:data.date+'T00:00:00+09:00',left_at:null
  }))))
  if(classId&&ids.length)await syncExams(context,classId,undefined,ids)
  return {created:data.mode==='create'?ids.length:0,assigned:classId?ids.length:0,skipped}
}
