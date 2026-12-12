'use server'

import { redirect } from 'next/navigation'
import { courseAction } from './actions'

export async function startWordTask(previous:{ok:boolean;message:string}, form:FormData) {
  if (!['vocabStart','vocabRetry'].includes(String(form.get('op')))) return {ok:false,message:'시험을 다시 선택해 주세요.'}
  const result = await courseAction(previous,form)
  if (!result.ok) return result
  redirect('/course/task/vocab/'+encodeURIComponent(String(form.get('testId'))))
}
