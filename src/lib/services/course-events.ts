import 'server-only'
import {sql} from 'drizzle-orm'
import {SaveError} from '@/lib/db/errors'
import {allowed,type WeekPolicy} from '@/lib/week-policy'
import {pendingMock,type MockRound} from '@/lib/mock-retries'
import type {CourseItem} from '@/lib/course-exam'
import {courseTransaction,recordHold,rows} from './course-transaction'
import {lockWeek} from './week-save'

type Submission={classId:string;weekId:string;student:string;exam:string;items:CourseItem[];answers:number[]}
type Review={rounds:MockRound[];round:MockRound;practice?:boolean}

// Recheck the key, assignment and policy after acquiring the same locks as
// key correction and enrollment edits. Never append a stale review snapshot.
export function saveAttempt(input:Submission,review?:Review){
  const {classId,weekId,student,exam,items,answers}=input
  return courseTransaction({classId},async ctx=>{
    if(await lockWeek(ctx,weekId)!==classId)throw new SaveError('주차를 확인해 주세요.')
    const [paper]=await rows<{course_policy:WeekPolicy|null}>(ctx,sql`
      select w.course_policy from public.course_exam e join public.week w on w.id=e.week_id
      join public.class c on c.id=w.class_id join public.class_student cs on cs.class_id=c.id
      join public.course_exam_recipient r on r.exam_id=e.id and r.student_id=cs.student_id
      where e.id=${exam} and w.id=${weekId} and cs.student_id=${student}
        and cs.left_at is null and cs.joined_at<=now() and c.archived_at is null
        and w.start_date between (cs.joined_at at time zone 'Asia/Seoul')::date and (now() at time zone 'Asia/Seoul')::date
        and e.items=${JSON.stringify(items)}::jsonb for share of cs,e,r`)
    if(!paper)throw new SaveError('응시 대상이나 시험이 변경됐습니다. 새로고침해 주세요.',409)
    if(!review&&!allowed(paper.course_policy,'mock'))throw new SaveError('지금은 입력 기간이 아닙니다.')
    const result=await ctx.tx.execute(review?sql`
      update public.course_attempt set retry_rounds=${JSON.stringify([...review.rounds,review.round])}::jsonb
        ${review.practice?sql``:sql`,retry_notice=null,retry_message_id=null`}
      where exam_id=${exam} and student_id=${student} and answers=${JSON.stringify(answers)}::jsonb
        and retry_rounds=${JSON.stringify(review.rounds)}::jsonb returning exam_id`:sql`
      insert into public.course_attempt(exam_id,student_id,answers)
      values(${exam},${student},${JSON.stringify(answers)}::jsonb) on conflict do nothing returning exam_id`)
    if(!result.rows.length)return false
    const left=review?review.round.remaining.length:pendingMock(items,answers,[]).length
    if(left)await recordHold(ctx,classId,student,'mock',exam+':'+(review?review.rounds.length+1:0),'오답 '+left+'개')
    return true
  })
}

type Activity={kind:'makeup';notify:boolean;student:string;title:string;url:string}|
  {kind:'question';id:string;version:string;state:'confirmed'|'revise';note:string}
export function saveActivity(classId:string,weekId:string,event:Activity){
  return courseTransaction({classId},async ctx=>{
    if(await lockWeek(ctx,weekId)!==classId)throw new SaveError('주차를 확인해 주세요.')
    if(event.kind==='makeup'&&event.notify)await ctx.tx.execute(sql`select set_config('edunote.notify_makeup','on',true)`)
    const [item]=await rows<{id:string;student_id:string;version:string;previous:string}>(ctx,event.kind==='makeup'?sql`
      insert into public.course_activity(week_id,student_id,kind,title,url)
      select ${weekId}::uuid,student_id,'makeup',${event.title},${event.url} from public.class_student
        where class_id=${classId} and student_id=${event.student} and left_at is null and joined_at<=now()
      returning id,student_id`:sql`
      with prior as (
        select id,state from public.course_activity where id=${event.id} and week_id=${weekId}
          and kind='question' and updated_at=${event.version} for update
      )
      update public.course_activity a set state=${event.state},staff_note=${event.note},updated_at=clock_timestamp()
        from prior where a.id=prior.id
      returning a.id,a.student_id,a.updated_at::text version,prior.state previous`)
    if(!item)throw new SaveError('기록이 변경되었습니다. 새로고침해 주세요.',409)
    if(event.kind==='makeup'){
      await recordHold(ctx,classId,item.student_id,'makeup',item.id,'')
    }else if(event.state==='confirmed'&&item.previous!=='confirmed'){
      const hold=await ctx.tx.execute(sql`insert into public.course_notice_hold
          (class_id,student_id,kind,event_key,detail,answer_version)
        select ${classId}::uuid,${item.student_id}::uuid,'answer',${item.id},'',${item.version}::timestamptz
        where exists(select 1 from public.class_student where class_id=${classId} and student_id=${item.student_id} and left_at is null)
        on conflict(class_id,student_id,kind,event_key) do nothing returning id`)
      if(hold.rows.length)return item
    }
  })
}
