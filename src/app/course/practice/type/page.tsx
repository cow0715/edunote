import { notFound, redirect } from 'next/navigation'
import { CoursePractice } from '@/components/course/course-practice'
import { loadCourse } from '@/components/course/course-summary'
import { packageQuestions } from '@/components/course/package-practice'
import { studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt } from '@/lib/course-exam'
import { createServiceClient } from '@/lib/supabase/service'

export default async function TypePracticePage({searchParams}:{
  searchParams:Promise<{type?:string;periodId?:string}>
}) {
  const {type,periodId}=await searchParams
  if (!type) notFound()
  const student=await studentAccount()
  if (!student) redirect('/course')
  const course=await loadCourse(student,periodId)
  if (!course?.own) notFound()

  const dates=new Map(course.weeks.map(week=>[week.id,week.start_date]))
  const batches=[...course.exams].reverse().flatMap(exam=>{
    const attempt=course.attempts.find(row=>row.exam_id===exam.id)
    if (!exam.package_name || !attempt) return []
    const wrong=gradeCourseAttempt(exam.items,attempt.answers).wrong.filter(q=>q.type===type)
    return wrong.length ? [{exam,wrong}] : []
  }).sort((a,b)=>(dates.get(a.exam.week_id)??'').localeCompare(dates.get(b.exam.week_id)??''))
  if (!batches.length) notFound()

  const {data,error}=await createServiceClient().from('course_exam').select('id,package_review')
    .in('id',batches.map(({exam})=>exam.id))
  if (error) throw error
  const packages=new Map(data.map(row=>[row.id,row.package_review]))
  const questions=batches.flatMap(({exam,wrong})=>{
    const pkg=packages.get(exam.id)
    if (!pkg) notFound()
    return packageQuestions({items:pkg.items,tokens:pkg.tokens,assets:pkg.assets,textStyles:pkg.text_styles,wrong},exam)
  })
  return <CoursePractice questions={questions} fallback="/course"/>
}
