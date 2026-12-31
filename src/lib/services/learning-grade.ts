import 'server-only'
import {sql} from 'drizzle-orm'
import {isDeepStrictEqual} from 'node:util'
import {SaveError} from '@/lib/db/errors'
import type {TeacherTransaction} from '@/lib/db/transaction'
import {roundStatus,type QuizRound} from '@/lib/course-vocab-quiz'
import type {CourseItem} from '@/lib/course-exam'
import {displayed,type Item} from '@/app/course/online/model'
import {courseTransaction,recordHold,rows} from './course-transaction'
import {allowed,type WeekPolicy} from '@/lib/week-policy'
import {lockWeek} from './week-save'

export function onlineResult(items:Item[],answers:string[],verdicts:boolean[]){
  if(!items.length||items.length!==answers.length||items.length!==verdicts.length||
    verdicts.some(v=>typeof v!=='boolean'))throw new SaveError('채점 결과를 확인해 주세요.')
  const marks=items.map(({id},i)=>({id,number:i+1,missed:!verdicts[i]}))
  const round:QuizRound=items.map((item,i)=>({id:item.id,word:item.retryWord,meaning:item.retryMeaning,
    answer:displayed(item,answers[i]),verdict:verdicts[i]?'correct':'wrong'}))
  return {marks,round}
}

async function recordRetry(ctx:TeacherTransaction,test:string,student:string,round:QuizRound){
  if(roundStatus(round,0)!=='retry')return false
  const wrong=round.filter(item=>item.verdict==='wrong').length
  const [source]=await rows<{class_id:string;title:string;membership_id:string|null}>(ctx,sql`
    select w.class_id,t.title,m.id membership_id from public.vocab_test t join public.week w on w.id=t.week_id
    left join public.course_membership m on m.student_id=${student}
    where t.id=${test} and t.is_active`)
  if(!source)return false
  const message=source.title+' 재시험 안내\n채점이 완료되었습니다. 틀린 단어 '+wrong+'개를 복습한 뒤 EduNote의 홈에서 재시험을 시작해 주세요.'
  const result=await ctx.tx.execute(sql`insert into public.course_vocab_retry_notice
    (test_id,student_id,round_number,message,membership_id,test_title,wrong_count,delivery_status)
    values(${test},${student},1,${message},${source.membership_id},${source.title},${wrong},'pending')
    on conflict(test_id,student_id) do nothing returning test_id`)
  if(!result.rows.length)return false
  await recordHold(ctx,source.class_id,student,'vocab',test+':1',source.title+' · 오답 '+wrong+'개')
  return true
}

export function finishOnline(test:string,student:string,lease:string,verdicts:boolean[]){
  return courseTransaction({student},async ctx=>{
    const [paper]=await rows<{items:Item[];answers:string[]}>(ctx,sql`
      select p.items,a.answers from public.course_online_attempt a join public.course_online_vocab p using(test_id)
      where a.test_id=${test} and a.student_id=${student} and a.lease=${lease} and a.status='grading'
      and p.published_at is not null for update of a`)
    if(!paper)return false
    const {marks,round}=onlineResult(paper.items,paper.answers,verdicts)
    await ctx.tx.execute(sql`update public.course_online_attempt set status='graded',updated_at=now(),lease=null,
      verdicts=${JSON.stringify(verdicts)}::jsonb where test_id=${test} and student_id=${student} and lease=${lease}`)
    await ctx.tx.execute(sql`insert into public.course_vocab_check(test_id,student_id,marked_items,online_rounds)
      values(${test},${student},${JSON.stringify(marks)}::jsonb,${JSON.stringify([round])}::jsonb)`)
    return recordRetry(ctx,test,student,round)
  })
}

export function finishFailedQuiz(test:string,student:string,revision:number,round:QuizRound){
  return courseTransaction({student},async ctx=>{
    const result=await ctx.tx.execute(sql`update public.course_vocab_check set updated_at=now(),
      online_rounds=${JSON.stringify([round])}::jsonb,revision=revision+1
      where test_id=${test} and student_id=${student} and revision=${revision} returning revision`)
    if(!result.rows.length)throw new SaveError('기록이 변경되었습니다. 새로고침 후 확인해 주세요.')
    return recordRetry(ctx,test,student,round)
  })
}

type Round={remaining:number[];originalRemaining?:number[]}
export function alignReview(before:CourseItem[],after:CourseItem[],answers:number[],rounds:Round[]){
  const last=rounds.at(-1)
  if(!last)return rounds
  const remaining=after.flatMap((q,i)=>q.answer!==answers[i]&&(q.answer!==before[i].answer||last.remaining.includes(i+1))?[i+1]:[])
  if(isDeepStrictEqual(last.remaining,remaining))return rounds
  return [...rounds.slice(0,-1),{...last,originalRemaining:last.originalRemaining??last.remaining,remaining}]
}

export function correctKey(classId:string,week:string,exam:string,before:CourseItem[],after:CourseItem[]){
  return courseTransaction({classId},async ctx=>{
    if(await lockWeek(ctx,week)!==classId)throw new SaveError('주차를 확인해 주세요.')
    const saved=await ctx.tx.execute(sql`update public.course_exam set items=${JSON.stringify(after)}::jsonb,results_public=false
      where id=${exam} and week_id=${week} and items=${JSON.stringify(before)}::jsonb returning id`)
    if(!saved.rows.length)throw new SaveError('시험이 변경됐습니다. 새로고침해 주세요.')
    await ctx.tx.execute(sql`update public.week set course_policy=coalesce(course_policy,'{"mock":"open","vocab":"open"}'::jsonb)
      ||'{"parent":"closed"}'::jsonb where id=${week}`)
    const attempts=await rows<{student_id:string;answers:number[];retry_rounds:Round[]}>(ctx,sql`
      select student_id,answers,retry_rounds from public.course_attempt where exam_id=${exam} and retry_count>0 for update`)
    for(const a of attempts){
      const rounds=alignReview(before,after,a.answers,a.retry_rounds)
      if(rounds===a.retry_rounds)continue
      await ctx.tx.execute(sql`update public.course_attempt set retry_rounds=${JSON.stringify(rounds)}::jsonb
        where exam_id=${exam} and student_id=${a.student_id}`)
      const count=rounds.at(-1)?.remaining.length
      if(count)await recordHold(ctx,classId,a.student_id,'mock',exam+':'+rounds.length,'오답 '+count+'개')
    }
  })
}

// Serialise paper submission, publication and replacement on the same test row.
async function lockTest(ctx:TeacherTransaction,test:string){
  const result=await ctx.tx.execute(sql`select id from public.vocab_test where id=${test} and is_active for update`)
  if(!result.rows.length)throw new SaveError('현재 시험을 다시 확인해 주세요.',409)
}
export function savePaper(row:{test_id:string;student_id:string;marked_items:unknown[];online_rounds:QuizRound[]}){
  return courseTransaction({student:row.student_id},async ctx=>{
    const {test_id:test,student_id:student}=row
    const [scope]=await rows<{week_id:string}>(ctx,sql`select week_id from public.vocab_test where id=${test}`)
    if(!scope)throw new SaveError('시험을 확인해 주세요.')
    const group=await lockWeek(ctx,scope.week_id)
    await lockTest(ctx,test)
    const [lesson]=await rows<{course_policy:WeekPolicy|null}>(ctx,sql`
      select w.course_policy from public.week w join public.class c on c.id=w.class_id
      join public.class_student cs on cs.class_id=c.id where w.id=${scope.week_id} and c.id=${group}
      and c.archived_at is null and cs.student_id=${student} and cs.left_at is null and cs.joined_at<=now()
      and w.start_date between (cs.joined_at at time zone 'Asia/Seoul')::date and (now() at time zone 'Asia/Seoul')::date for share of cs`)
    if(!lesson||!allowed(lesson.course_policy,'vocab'))throw new SaveError('입력 설정과 수강 상태를 확인해 주세요.',409)
    if((await rows(ctx,sql`select test_id from public.course_online_vocab where test_id=${test}`)).length)
      throw new SaveError('온라인 시험 설정을 확인해 주세요.',409)
    const marks=JSON.stringify(row.marked_items),rounds=JSON.stringify(row.online_rounds)
    const result=await ctx.tx.execute(sql`insert into public.course_vocab_check(test_id,student_id,marked_items,online_rounds)
      values(${test},${student},${marks}::jsonb,${rounds}::jsonb) on conflict do nothing returning test_id`)
    return {error:result.rows.length?null:{code:'23505',message:'이미 제출했습니다.'}}
  })
}
export function saveOnlinePaper(classId:string,test:string,revision:string|null,change:{mode:string;items:Item[]}|{rules:string|null}){
  return courseTransaction({classId},async ctx=>{
    await lockTest(ctx,test)
    if((await rows(ctx,sql`select test_id from public.course_vocab_check where test_id=${test} limit 1`)).length)return false
    const result=await ctx.tx.execute('rules' in change?sql`update public.course_online_vocab set
      published_at=now(),revision=gen_random_uuid(),grading_rules=${change.rules}
      where test_id=${test} and revision=${revision} and published_at is null returning test_id`:
      revision?sql`update public.course_online_vocab set mode=${change.mode},items=${JSON.stringify(change.items)}::jsonb,revision=gen_random_uuid()
      where test_id=${test} and revision=${revision} and published_at is null returning test_id`:
      sql`insert into public.course_online_vocab(test_id,mode,items) values(${test},${change.mode},${JSON.stringify(change.items)}::jsonb)
      on conflict do nothing returning test_id`)
    return result.rows.length===1
  })
}
