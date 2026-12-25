import {createServiceClient} from '@/lib/supabase/service'

// Never accept a title, answer key or student identity from a question URL.
export async function submittedProblem(student:string,exam:string,seat:string) {
  if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(exam)||!/^([1-9]|[1-9]\d)$/.test(seat))return
  const db=createServiceClient()
  const attempt=await db.from('course_attempt').select('answers').match({student_id:student,exam_id:exam}).maybeSingle()
  if(attempt.error)throw attempt.error
  if(!Array.isArray(attempt.data?.answers)||Number(seat)>attempt.data.answers.length)return
  const row=await db.from('course_exam').select('title,week_id').eq('id',exam).maybeSingle()
  if(row.error)throw row.error
  if(row.data)return {week:row.data.week_id,label:row.data.title.slice(0,150)+' · '+seat+'번',exam,seat}
}
