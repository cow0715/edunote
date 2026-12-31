import 'server-only'
import {finishOnline} from '@/lib/services/learning-grade'
import {dispatchCourseRetryNotice} from '@/lib/course-retry-delivery'
import { randomUUID } from 'node:crypto'
import { createServiceClient } from '@/lib/supabase/service'
import { canStartExam,staffClasses,studentAccount,activeClasses } from '@/lib/course-access'
import { allowed,type WeekPolicy } from '@/lib/week-policy'
import { extractBlankAnswer,extractChoiceAnswerIndex,parseChoiceOptions } from '@/lib/vocab-example-blank'
import { evaluateAnswers } from './ai'
import type { Attempt,Item,Paper } from './model'

export type Exam={id:string;title:string;item_count:number;week:{class_id:string;id:string;week_number:number;start_date:string;course_policy:WeekPolicy|null}}
export const now=()=>new Date().toISOString()
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
export const isOpen=(test:Exam)=>test.week.start_date<=today()&&allowed(test.week.course_policy,'vocab')
export async function exam(id:string,student?:string){
  const staff=student?null:await staffClasses()
  if(staff&&!staff.teacher)throw Error('강사만 사용할 수 있습니다.')
  const classes=student?await activeClasses(student):staff!.classes.map(c=>c.id)
  if(!classes.length)throw Error('담당 반을 확인하세요.')
  const {data,error}=await createServiceClient().from('vocab_test')
    .select('id,title,item_count,week!inner(id,week_number,start_date,class_id,course_policy)')
    .eq('id',id).eq('is_active',true).in('week.class_id',classes).single()
  if(error||!data)throw Error('시험 접근 권한을 확인하세요.')
  return data as unknown as Exam
}
export async function paper(id:string,optional=false){
  const {data,error}=await createServiceClient().from('course_online_vocab').select('*').eq('test_id',id).maybeSingle()
  if(error){
    if(optional&&['42P01','PGRST205'].includes(error.code))return null
    throw Error('온라인 단어시험 설정을 확인해 주세요.')
  }
  return data as Paper|null
}
export async function myAttempt(id:string,sid:string){
  const r=await createServiceClient().from('course_online_attempt').select('revision,status,answers,verdicts,updated_at').eq('test_id',id).eq('student_id',sid).maybeSingle()
  if(r.error)throw Error('답안 조회 실패')
  return r.data as Attempt|null
}
export async function studentExam(id:string){
  const sid=await studentAccount()
  if(!sid)throw Error('로그인이 필요합니다.')
  const test=await exam(id,sid)
  const p=await paper(id)
  if(!p?.published_at)throw Error('공개된 시험이 아닙니다.')
  const attempt=await myAttempt(id,sid)
  const w=test.week
  if(!await canStartExam(sid,w.class_id,w.start_date))throw Error('시험 접근 권한을 확인하세요.')
  const writable=isOpen(test)
  if(!writable&&(!attempt||attempt.status==='draft'))throw Error('응시 기간을 확인하세요.')
  return {sid,p,attempt,writable}
}
type Source={id:string;test_number:number;prompt_text:string;prompt_source:string;vocab_word:{week_id:string;english_word:string;correct_answer:string|null;example_sentence:string|null};vocab_word_variant:{word:string;meaning:string|null}|null}
export async function source(test:Exam){
  const r=await createServiceClient().from('vocab_test_item')
    .select('id,test_number,prompt_text,prompt_source,vocab_word(week_id,english_word,correct_answer,example_sentence),vocab_word_variant(word,meaning)')
    .eq('vocab_test_id',test.id).order('test_number')
  if(r.error||!r.data?.length||r.data.length!==test.item_count)throw Error('문항 확인 실패')
  return (r.data as unknown as Source[]).map((row,k):Item=>{
    const w=row.vocab_word,v=row.vocab_word_variant
    if(w?.week_id!==test.week.id||row.test_number!==k+1)throw Error('출제 자료 확인 실패')
    const source=row.prompt_source||'word'
    const prompt=row.prompt_text||v?.word||w.english_word
    const word=(source.startsWith('example')?w.english_word:prompt).trim()
    let answer=(v?v.meaning:w.correct_answer)?.trim()||''
    if(source==='word'&&!answer)answer=w.correct_answer?.trim()||''
    const retryMeaning=answer
    let options:string[]=[]
    if(source==='example')answer=extractBlankAnswer(w.example_sentence,prompt)??''
    if(source==='example_choice'){
      const pick=extractChoiceAnswerIndex(w.example_sentence,prompt)
      options=parseChoiceOptions(prompt)??[]
      answer=pick===null?'':options[pick]??''
    }
    return {id:row.id,word,prompt,source,options,answer,original:answer,retryWord:source==='example_meaning'?prompt:word,retryMeaning,issue:'',why:''}
  })
}
const staleTime=()=>new Date(Date.now()-240000).toISOString()
export async function grade(id:string,sid:string,manual=false){
  const db=createServiceClient()
  const lease=randomUUID()
  const claim=await db.from('course_online_attempt').update({status:'grading',updated_at:now(),lease})
    .eq('test_id',id).eq('student_id',sid).or('status.eq.submitted,and(status.eq.grading,updated_at.lt.'+staleTime()+')'+(manual?',status.eq.failed':'')).select('answers').maybeSingle()
  if(!claim.data)return
  let retry=false
  const finish=()=>db.from('course_online_attempt')
  try{
    const p=await paper(id)
    if(!p?.published_at)throw Error('시험 확인 실패')
    const verdicts=await evaluateAnswers(p.items,claim.data.answers,p.grading_rules)
    retry=await finishOnline(id,sid,lease,verdicts)
  }catch{
    await finish().update({status:'failed',lease:null,updated_at:now()}).eq('lease',lease).eq('test_id',id).eq('student_id',sid)
  }
  if(retry){
    try { await dispatchCourseRetryNotice(id,sid) }
    catch { console.error('[course] 온라인 재시험 알림 처리 실패') }
  }
}
export async function onlineList(ids:string[],sid:string){
  const states=new Map<string,string>()
  if(!ids.length)return states
  const db=createServiceClient()
  const list=await db.from('course_online_vocab').select('test_id,published_at').in('test_id',ids)
  if(list.error){
    if(['42P01','PGRST205'].includes(list.error.code))return states
    throw list.error
  }
  if(!list.data.length)return states
  for(const row of list.data)states.set(row.test_id,row.published_at?'open':'preparing')
  const attempts=await db.from('course_online_attempt').select('test_id,status').eq('student_id',sid).in('test_id',[...states.keys()])
  if(attempts.error)throw attempts.error
  for(const row of attempts.data)states.set(row.test_id,row.status)
  return states
}
export async function recoverGrades(){
  const r=await createServiceClient().from('course_online_attempt').select('test_id,student_id')
    .in('status',['submitted','grading']).lt('updated_at',staleTime()).order('updated_at').limit(5)
  if(r.error&&!['42P01','PGRST205'].includes(r.error.code))throw r.error
  await Promise.all((r.data??[]).map(row=>grade(row.test_id,row.student_id)))
}
