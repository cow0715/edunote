import 'server-only'
import {submittedProblem} from './problem'
import { redirect } from 'next/navigation'
import { CourseQuestions, type QuestionQuery } from '@/components/course/course-questions'
import { enrollmentStarts } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

export async function StudentQuestions({student,query}:{student:string;query:QuestionQuery}) {
  const clean = query.tab === 'home'
  const starts=await enrollmentStarts(student)
  const ids=[...starts.keys()]
  if(!ids.length)redirect('/course?connect=1')
  const db=createServiceClient()
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
  const path=clean?'/questions':'/course/questions'
  const writing=query.write==='1'||!!query.exam||!!query.source
  if(writing){
    const problem=query.exam?await submittedProblem(student,String(query.exam),String(query.seat)):undefined
    if(query.exam&&!problem)redirect(path)
    let request=db.from('week').select('id,class_id,week_number,start_date,class!inner(name)')
      .in('class_id',ids).lte('start_date',today)
    if(problem)request=request.eq('id',problem.week)
    else request=request.or(ids.map(id=>'and(class_id.eq.'+id+',start_date.gte.'+starts.get(id)+')').join(','))
    const {data,error}=await request.order('start_date',{ascending:false}).order('week_number',{ascending:false})
    if(error)throw error
    const weeks=(data??[]).filter(w=>w.start_date>=(starts.get(w.class_id)??'9999'))
    if(problem&&!weeks.length)redirect(path)
    const classes=[...new Map(weeks.map(w=>[w.class_id,{id:w.class_id,name:(w.class as unknown as {name:string}).name}])).values()]
    const selected=weeks.find(w=>w.id===query.weekId)?.class_id??query.classId
    return <CourseQuestions query={{...query,classId:selected}} today={today} classes={classes} weeks={weeks} questions={[]} writing problem={problem}/>
  }
  const page=/^[1-9]\d{0,4}$/.test(String(query.page))?Number(query.page):1
  const offset=(page-1)*10
  const validId=(value:string)=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
  if((query.question&&!validId(query.question))||(query.weekId&&!validId(query.weekId)))redirect(path)
  let request=db.from('course_activity').select('id,week_id,title,state,staff_note,week!inner(class_id,week_number,start_date,class!inner(name))')
    .eq('student_id',student).eq('kind','question').in('week.class_id',ids)
    .lte('week.start_date',today)
    .or(ids.map(id=>'and(class_id.eq.'+id+',start_date.gte.'+starts.get(id)+')').join(','),{referencedTable:'week'})
  if(query.question)request=request.eq('id',query.question)
  else if(query.weekId)request=request.eq('week_id',query.weekId)
  else if(query.filter==='waiting')request=request.neq('state','confirmed')
  else if(query.filter==='answered')request=request.eq('state','confirmed')
  const {data,error}=await request.order('updated_at',{ascending:false}).order('id').range(offset,offset+10)
  if(error)throw error
  const questions=(data??[]).slice(0,10)
  // The list contains only weeks with questions. Check eligibility separately on empty pages.
  let canAsk=questions.length>0
  if(!canAsk){
    const eligible=await db.from('week').select('id').in('class_id',ids).lte('start_date',today)
      .or(ids.map(id=>'and(class_id.eq.'+id+',start_date.gte.'+starts.get(id)+')').join(',')).range(0,0)
    if(eligible.error)throw eligible.error
    canAsk=!!eligible.data?.length
  }
  const weeks=questions.map(q=>({id:q.week_id,...(q.week as unknown as {class_id:string;week_number:number;start_date:string;class:{name:string}})}))
  const classes=weeks.map(w=>({id:w.class_id,name:w.class.name}))
  return <CourseQuestions canAsk={canAsk} query={query} today={today} classes={classes} weeks={weeks} questions={questions} page={page} more={data.length>10}/>
}
