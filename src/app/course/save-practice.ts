'use server'

import {finalized,type WeekPolicy} from '@/lib/week-policy'
import {activeClasses, studentAccount} from '@/lib/course-access'
import {createServiceClient} from '@/lib/supabase/service'
import {practiceRound} from '@/lib/mock-retries'
import {revalidatePath} from 'next/cache'

export async function savePractice(exam:string, seat:number, pick:number) {
  if (!Number.isInteger(seat) || seat<1 || seat>45 || !Number.isInteger(pick) || pick<1 || pick>5) return false
  const student = await studentAccount()
  if (!student) return false
  const classes = await activeClasses(student)
  if (!classes.length) return false
  const db=createServiceClient()
  const {data:paper,error}=await db.from('course_exam').select('items,week!inner(class_id,start_date,course_policy)')
    .eq('id',exam).in('week.class_id',classes)
    .lte('week.start_date',new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())).maybeSingle()
  if (error || !paper || finalized((paper.week as unknown as {course_policy:WeekPolicy})?.course_policy) || paper.items[seat-1]?.answer!==pick) return false
  const key={student_id:student,exam_id:exam}
  for(let tries=0;tries<3;tries++){
    const {data:row,error:readError}=await db.from('course_attempt').select('answers,retry_rounds').match(key).maybeSingle()
    if(readError || !row?.retry_rounds) return false
    const rounds=row.retry_rounds
    const update=practiceRound(paper.items,row.answers,rounds,seat,pick)
    if(!update) return true
    const saved=await db.from('course_attempt').update({retry_rounds:[...rounds,update]})
      .match(key).eq('retry_count',rounds.length).select('exam_id').maybeSingle()
    if(saved.error) return false
    if(saved.data){
      revalidatePath('/course')
      return true
    }
  }
  return false
}
