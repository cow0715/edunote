'use server'

import {saveAttempt} from '@/lib/services/course-events'
import {activeClasses, canStartExam, studentAccount} from '@/lib/course-access'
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
  const {data:paper,error}=await db.from('course_exam').select('items,week_id,week!inner(class_id,start_date)')
    .eq('id',exam).in('week.class_id',classes)
    .lte('week.start_date',new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())).maybeSingle()
  if (error || !paper || paper.items[seat-1]?.answer!==pick) return false
  const week=paper.week as unknown as {class_id:string;start_date:string}
  if(!week||!await canStartExam(student,week.class_id,week.start_date))return false
  const key={student_id:student,exam_id:exam}
  for(let tries=0;tries<3;tries++){
    const {data:row,error:readError}=await db.from('course_attempt').select('answers,retry_rounds').match(key).maybeSingle()
    if(readError || !row?.retry_rounds) return false
    const rounds=row.retry_rounds
    const update=practiceRound(paper.items,row.answers,rounds,seat,pick)
    if(!update) return true
    const saved=await saveAttempt({classId:week.class_id,weekId:paper.week_id,student,exam,items:paper.items,answers:row.answers},
      {rounds,round:update,practice:true}).catch(()=>null)
    if(saved===null)return false
    if(saved){
      revalidatePath('/course')
      return true
    }
  }
  return false
}
