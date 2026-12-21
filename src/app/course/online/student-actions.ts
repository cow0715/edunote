'use server'
import { after } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { answerList } from './model'
import { grade,studentExam,now } from './service'

type SaveReply={conflict:true}|{done:boolean;revision:number}
export async function saveOnline(id:string,revision:number,answers:string[],submit:boolean):Promise<SaveReply>{
  const {sid,p,attempt,writable}=await studentExam(id)
  if(attempt&&attempt.status!=='draft')return {done:true,revision:attempt.revision}
  if(!writable||!answerList(p.items,answers)||typeof submit!=='boolean'||(submit&&!answers.some(x=>x.trim())))throw Error('답안 확인 필요')
  if((attempt?.revision??0)!==revision)return {conflict:true}
  const key={test_id:id,student_id:sid}
  const row={answers,status:submit?'submitted':'draft',revision:revision+1,submitted_at:submit?now():null,updated_at:now()}
  const table=()=>createServiceClient().from('course_online_attempt')
  const result=revision===0?await table().insert({...key,...row}).select('revision').single():
    await table().update(row).match(key).eq('revision',revision).eq('status','draft').select('revision').maybeSingle()
  if(result.error&&result.error.code!=='23505')throw Error('답안 저장 실패')
  if(!result.data)return {conflict:true}
  if(submit)after(()=>grade(id,sid))
  return {done:submit,revision:row.revision}
}
export async function checkOnline(id:string){
  const {sid,attempt}=await studentExam(id)
  if(!attempt)throw Error('제출 기록 없음')
  if(attempt.status==='submitted'||(attempt.status==='grading'&&Date.now()-Date.parse(attempt.updated_at)>240000))after(()=>grade(id,sid))
  return attempt.status
}
