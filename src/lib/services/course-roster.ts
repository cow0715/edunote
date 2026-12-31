import 'server-only'
import {lockClass} from '@/lib/db/transaction'
import {sql} from 'drizzle-orm'
import {databaseErrorCode,SaveError} from '@/lib/db/errors'
import type {TeacherTransaction} from '@/lib/db/transaction'
import {courseTransaction} from './course-transaction'
import {lockWeek} from './week-save'
import {scanInTransaction} from './lesson-attendance'

// Caller holds the class lock. Lock recipients before checking for submissions
// because deleting a recipient cascades to its attempt.
export async function syncExams({tx}:TeacherTransaction,group:string,week?:string,students?:string[]){
  // Legacy-only installations do not have the course module. A QR installation
  // must fail closed if recipient storage is unavailable.
  const ready=await tx.execute(sql`select to_regclass('public.course_exam_recipient') as name,to_regclass('public.course_class_qr') as qr`)
  if(!ready.rows[0]?.name&&!ready.rows[0]?.qr)return
  const scope=sql`w.class_id=${group} and cs.left_at is null
    ${week?sql`and w.id=${week}`:sql``}
    ${students?sql`and cs.student_id=any(${sql.param(students)}::uuid[])`:sql``}`
  const prior=sql`select r.exam_id,r.student_id from public.course_exam_recipient r
    join public.course_exam e on e.id=r.exam_id join public.week w on w.id=e.week_id
    join public.class_student cs on cs.class_id=w.class_id and cs.student_id=r.student_id
    where ${scope} and (w.start_date is null or w.start_date<(cs.joined_at at time zone 'Asia/Seoul')::date)`
  await tx.execute(sql`${prior} order by r.exam_id,r.student_id for update of r`)
  await tx.execute(sql`delete from public.course_exam_recipient t where (t.exam_id,t.student_id) in (${prior})
    and not exists(select 1 from public.course_attempt a where a.exam_id=t.exam_id and a.student_id=t.student_id)`)
  await tx.execute(sql`insert into public.course_exam_recipient(exam_id,student_id)
    select e.id,cs.student_id from public.week w join public.course_exam e on e.week_id=w.id
    join public.class_student cs on cs.class_id=w.class_id join public.class c on c.id=w.class_id
    join public.student s on s.id=cs.student_id and s.teacher_id=c.teacher_id
    where ${scope} and c.archived_at is null and w.start_date>=(cs.joined_at at time zone 'Asia/Seoul')::date
    on conflict do nothing`)
}

export function addExam(classId:string,exam:{week_id:string;title:string;items:unknown[];package_name?:string;package_digest?:string;package_review?:unknown}){
  return courseTransaction({classId},async ctx=>{
    if(await lockWeek(ctx,exam.week_id)!==classId)throw new SaveError('주차를 다시 확인해 주세요.')
    const inserted=await ctx.tx.execute(sql`insert into public.course_exam(week_id,title,items,package_name,package_digest,package_review)
      values(${exam.week_id},${exam.title},${JSON.stringify(exam.items)}::jsonb,${exam.package_name??null},${exam.package_digest??null},
        ${exam.package_review?JSON.stringify(exam.package_review):null}::jsonb)
      on conflict (week_id,package_name) where package_name is not null do nothing returning id`)
    if(!inserted.rows.length)return {error:{code:'23505',message:'이미 등록된 시험입니다.'}}
    await syncExams(ctx,classId,exam.week_id)
    return {error:null}
  }).catch(error=>({error:{code:databaseErrorCode(error),message:'시험 저장에 실패했습니다.'}}))
}

export function syncClassExams(classId:string,student?:string){
  return courseTransaction({classId},async ctx=>{
    await lockClass(ctx,classId)
    await syncExams(ctx,classId,undefined,student?[student]:undefined)
  })
}

type Identity={draft:string;kakao:string;phone:string;session:string}
type Link={status:'existing'|'linked';class:string;student:string}
type Refusal={status:'expired'|'phone'|'guardian'|'guardian_mismatch'|'mismatch'|'closed'|'unscheduled'}

// This is the OAuth callback's only write. The existing identity routine consumes
// the one-use draft and creates the session. All learning decisions run here.
export function registerAndScan(classId:string,qr:string,identity:Identity){
  return courseTransaction({classId},async ctx=>{
    await lockClass(ctx,classId)
    const {draft,kakao,phone,session}=identity
    if(!draft)throw new SaveError('가입 정보를 다시 확인해 주세요.',409)
    const result=await ctx.tx.execute(sql`select public.authenticate_student_qr(
      ${classId},${qr},${draft},${kakao},${session},${phone}) as account`)
    const account=result.rows[0]?.account as Link|Refusal
    if(account.status!=='linked'&&account.status!=='existing')return account as Refusal
    if(account.class!==classId||!account.student)throw new SaveError('수업이 변경되었습니다.',409)
    await syncExams(ctx,classId,undefined,[account.student])
    const attendance=await scanInTransaction(ctx,qr,account.student)
    if(['other','closed'].includes(attendance.status))throw new SaveError('수강 상태를 다시 확인해 주세요.',409)
    return {...account,attendance}
  })
}

// An existing account may belong to another class. Keep its login and let
// the QR page offer registration there without enrolling it automatically.
export function loginAndScan(classId:string,qr:string,identity:{kakao:string;session:string;phone:string|null}){
  return courseTransaction({classId},async ctx=>{
    await lockClass(ctx,classId)
    const result=await ctx.tx.execute(sql`select public.authenticate_student_qr(
      ${classId},${qr},null,${identity.kakao},${identity.session},${identity.phone}) as account`)
    const account=result.rows[0]?.account as {status:string;student?:string}
    if(account.status!=='linked')return {status:account.status}
    if(!account.student)throw new SaveError('학생을 확인해 주세요.',409)
    const attendance=await scanInTransaction(ctx,qr,account.student)
    if(attendance.status==='closed')throw new SaveError('QR을 다시 확인해 주세요.',409)
    if(attendance.status!=='other')await syncExams(ctx,classId,undefined,[account.student])
    return {status:account.status,attendance}
  })
}
