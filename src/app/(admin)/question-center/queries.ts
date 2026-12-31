'use server'

import {staffClasses} from '@/lib/course-access'
import {createServiceClient} from '@/lib/supabase/service'
import {createClient} from '@/lib/supabase/server'
import type {ComponentProps} from 'react'
import type {PackageReview} from '@/components/course/package-review'

async function access(){
  const {classes,teacher}=await staffClasses()
  if(!teacher)throw Error('강사 권한이 필요합니다.')
  return classes.map(c=>({id:String(c.id),name:String(c.name)}))
}

export async function questionSummary(){
  const classes=await access()
  const web=await createClient()
  const editor=process.env.HOMEPAGE_ENABLED!=='false' && await web.from('homepage_editor').select('auth_id').maybeSingle()
  if(editor && editor.error)throw editor.error
  const [course,site]=await Promise.all([
    classes.length?createServiceClient().from('course_activity').select('updated_at,week!inner(class_id)',{count:'exact'})
      .eq('kind','question').neq('state','confirmed').in('week.class_id',classes.map(c=>c.id)).order('updated_at').limit(1):null,
    editor && editor.data?web.from('homepage_question').select('created_at',{count:'exact'}).is('answer',null).order('created_at').limit(1):null
  ])
  if(course?.error||site?.error)throw Error('미답변 조회 실패')
  // Course questions use the start of the current waiting period.
  const times=[course?.data?.[0]?.updated_at,site?.data?.[0]?.created_at]
    .map(value=>Date.parse(value??'')).filter(Number.isFinite)
  const oldestMinutes=times.length?Math.max(0,Math.floor((Date.now()-Math.min(...times))/60000)):null
  return {course:course?.count??0,site:site?.count??null,oldestMinutes}
}

export async function listQuestions(classId:string,name:string,answered:boolean,page:number){
  const classes=await access()
  const ids=classes.filter(c=>!classId||c.id===classId).map(c=>c.id)
  if(!ids.length)return {rows:[],total:0}
  if(!Number.isSafeInteger(page)||page<0||name.length>80)throw Error('잘못된 필터')
  let query=createServiceClient().from('course_activity')
    .select('id,week_id,title,state,staff_note,updated_at,week!inner(class_id,week_number),student!inner(name)',{count:'exact'})
    .eq('kind','question').in('week.class_id',ids)
  query=answered?query.eq('state','confirmed'):query.neq('state','confirmed')
  if(name.trim())query=query.ilike('student.name','%'+name.trim().replace(/[%_*\\]/g,'')+'%')
  const {data,error,count}=await query.order('updated_at',{ascending:false}).order('id').range(page*15,page*15+14)
  if(error)throw error
  return {total:count??0,rows:data.map(row=>{
    const week=row.week as unknown as {class_id:string;week_number:number}
    return {id:String(row.id),classId:week.class_id,weekId:String(row.week_id),week:week.week_number,
      student:(row.student as unknown as {name:string}).name,title:String(row.title),version:String(row.updated_at),
      answer:row.state==='confirmed'?String(row.staff_note??''):null}
  })}
}

export async function loadProblem(id:string){
  const classes=await access()
  if(!classes.length)return null
  const db=createServiceClient()
  const q=await db.from('course_activity').select('title,week_id,week!inner(class_id)')
    .eq('kind','question').eq('id',id).in('week.class_id',classes.map(c=>c.id)).maybeSingle()
  if(q.error)throw q.error
  const match=/^\[(.+?) · (\d{1,2})번\] /.exec(q.data?.title??'')
  if(!match||!q.data)return null
  const exams=await db.from('course_exam').select('id,title').eq('week_id',q.data.week_id)
  if(exams.error)throw exams.error
  const same=exams.data.filter(e=>e.title.slice(0,150)===match[1])
  if(same.length!==1)return null
  const exam=await db.from('course_exam').select('package_review,items').eq('id',same[0].id).eq('week_id',q.data.week_id).single()
  if(exam.error)throw exam.error
  const n=Number(match[2]),pack=exam.data.package_review
  const question=pack?.items?.[n-1]
  const review:ComponentProps<typeof PackageReview>|null=question?.seat===n?
    {question,tokens:pack.tokens,assets:pack.assets,textStyles:pack.text_styles}:null
  const answer=exam.data.items?.[n-1]?.answer
  return answer==null?null:{answer:String(answer),review}
}
