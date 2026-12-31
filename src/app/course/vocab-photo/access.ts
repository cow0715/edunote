import 'server-only'
import { createServiceClient } from '@/lib/supabase/service'
import { activeClasses } from '@/lib/course-access'
import { allowed,type WeekPolicy } from '@/lib/week-policy'
export type Exam={id:string;title:string;item_count:number;week:{class_id:string;id:string;week_number:number;start_date:string;course_policy:WeekPolicy|null}}
export const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
export const isOpen=(test:Exam)=>test.week.start_date<=today()&&allowed(test.week.course_policy,'vocab')
export async function exam(id:string,student:string){
  const classes=await activeClasses(student)
  if(!classes.length)throw Error('담당 반을 확인하세요.')
  const {data,error}=await createServiceClient().from('vocab_test')
    .select('id,title,item_count,week!inner(id,week_number,start_date,class_id,course_policy)')
    .eq('id',id).eq('is_active',true).in('week.class_id',classes).single()
  if(error||!data)throw Error('시험 접근 권한을 확인하세요.')
  return data as unknown as Exam
}
