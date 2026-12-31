import 'server-only'
import { sql } from 'drizzle-orm'
import { SaveError } from '@/lib/db/errors'
import { type TeacherTransaction } from '@/lib/db/transaction'
import { reviseHomework } from '@/lib/homework-progress'
import { validateSheet, type Sheet } from '@/lib/homework-sheet'
import {courseTransaction,recordHold} from './course-transaction'
import { lockWeek } from './week-save'

type Scope = { classId:string; weekId:string }
type Entry = Scope & { student:string; mode:'student'|'staff'|'paper'; form:FormData }
const stale = () => new SaveError('과제 기록이 변경됐어요. 화면을 새로 열어 확인해 주세요.',409)

// The action verifies the student/staff session. Resolve the class owner on the server.
async function homeworkTransaction<T>({classId,weekId}:Scope, work:(context:TeacherTransaction)=>Promise<T>) {
  return courseTransaction({classId},async context=>{
    if(await lockWeek(context,weekId)!==classId) throw stale()
    return work(context)
  })
}

export function assignHomework(scope:Scope,tasks:string[]){
  return homeworkTransaction(scope,async ({tx})=>{
    const existing=await tx.execute(sql`select id from public.course_homework_sheet where week_id=${scope.weekId} limit 1`)
    if(existing.rows.length) throw new SaveError('이미 제출된 숙제가 있어 변경할 수 없습니다.')
    await tx.execute(sql`update public.week set course_tasks=${tasks.length?sql.param(tasks):null}::text[],
      homework_total=${tasks.length||5} where id=${scope.weekId}`)
  })
}

function plan(tasks:string[],previous:Sheet|undefined,{mode,form}:Entry){
  const student=mode==='student'
  const initial=student&&!form.has('revision')
  const revision=initial?form.get('missingRevision')??'-1':form.get('revision')
  if(String(previous?.revision??-1)!==revision) throw stale()
  if(mode==='paper'){
    if(tasks.length||!previous?.submitted) throw stale()
    validateSheet(form,previous)
    const done=form.getAll('completed').map(String)
    const question=String(form.get('question')??'').trim()
    if(new Set(done).size!==done.length||question.length>1000||form.get('submitted')!=='yes') throw stale()
    return {completed:[...previous.completed,...done],remaining:previous.remaining.filter(item=>!done.includes(item)),
      question,notify:previous.checks<2,checks:Math.min(2,previous.checks+1)}
  }
  const values=form.getAll('doneTask')
  if(!tasks.length||form.get('taskVersion')!==JSON.stringify(tasks)||values.some(v=>typeof v!=='string'||!tasks.includes(v)))
    throw new SaveError('과제 항목이 바뀌었어요. 화면을 새로 열어 주세요.')
  if(initial){
    if(previous&&(previous.submitted||previous.remaining.length||previous.completed.length||previous.checks!==0)) throw stale()
    return {completed:tasks.filter(t=>values.includes(t)),remaining:tasks.filter(t=>!values.includes(t)),
      question:'',notify:true,checks:0}
  }
  if(!previous?.submitted) throw stale()
  const recheck=!student&&previous.checks<2&&form.get('recheck')==='yes'
  const next=reviseHomework(tasks,previous,values,!student,recheck)
  return {...next,question:'',notify:!student&&previous.checks<2,checks:student?previous.checks:Math.min(2,previous.checks+1)}
}

export function saveHomework(entry:Entry){
  const {classId,weekId,student,mode}=entry
  return homeworkTransaction(entry,async ctx=>{
    const {tx}=ctx
    const week=await tx.execute(sql`select w.course_tasks from public.week w
      join public.class c on c.id=w.class_id join public.class_student cs on cs.class_id=c.id
      where w.id=${weekId} and c.id=${classId} and c.archived_at is null and cs.student_id=${student}
      and cs.left_at is null and cs.joined_at<=now()
      and (${mode!=='student'} or w.start_date between (cs.joined_at at time zone 'Asia/Seoul')::date
        and (now() at time zone 'Asia/Seoul')::date) for update of cs`)
    if(!week.rows.length) throw new SaveError('수강 명단과 수업일을 확인해 주세요.')
    const current=await tx.execute(sql`select id,revision,submitted,checks,completed,remaining
      from public.course_homework_sheet where week_id=${weekId} and student_id=${student} for update`)
    const previous=current.rows[0] as (Sheet & {id:string})|undefined
    const next=plan((week.rows[0].course_tasks??[]) as string[],previous,entry)
    const done=sql.param(next.completed),left=sql.param(next.remaining)
    const saved=previous
      ? await tx.execute(sql`update public.course_homework_sheet set submitted=true,completed=${done}::text[],
          remaining=${left}::text[],checks=${next.checks},revision=revision+1
          where id=${previous.id} and revision=${previous.revision} returning id,revision`)
      : await tx.execute(sql`insert into public.course_homework_sheet(week_id,student_id,submitted,completed,remaining)
          values(${weekId},${student},true,${done}::text[],${left}::text[]) returning id,revision`)
    const sheet=saved.rows[0]
    if(!sheet) throw stale()
    if(previous) await tx.execute(sql`update public.course_homework_notice set status='superseded'
      where sheet_id=${sheet.id} and revision<${sheet.revision} and status='pending'`)
    if(next.question) await tx.execute(sql`insert into public.course_activity(week_id,student_id,kind,title)
      values(${weekId},${student},'question',${next.question})`)
    if(!next.notify||!next.remaining.length)return null
    const notice=await tx.execute(sql`insert into public.course_homework_notice(sheet_id,revision,stage,items)
      values(${sheet.id},${sheet.revision},${next.checks},${left}::text[]) returning id`)
    if(!notice.rows[0]?.id) throw stale()
    await recordHold(ctx,classId,student,['homework','check','again'][next.checks],String(notice.rows[0].id),next.remaining.join(', '))
    return String(notice.rows[0].id)
  })
}
