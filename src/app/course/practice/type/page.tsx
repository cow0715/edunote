import { courseTypeKey, courseTypeLabel } from '@/lib/course-domain-scores'
import { notFound, redirect } from 'next/navigation'
import { CoursePractice } from '@/components/course/course-practice'
import { loadCourse } from '@/components/course/course-summary'
import { packageQuestions } from '@/components/course/package-practice'
import { studentAccount } from '@/lib/course-access'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import { createServiceClient } from '@/lib/supabase/service'

// Old links contain a label. Never join two distinct tags just because their names match.
function legacyTypeKey(items:CourseItem[], type:string) {
  const matches = new Set<string>()
  for (const item of items) {
    if (!item.tagId && courseTypeLabel(item) === type) return type
    if (courseTypeLabel(item.type) === courseTypeLabel(type)) matches.add(courseTypeKey(item))
  }
  if (matches.size !== 1) notFound()
  return matches.values().next().value
}

export default async function TypePracticePage({searchParams}:{
  searchParams:Promise<{tagId?:string;type?:string;periodId?:string}>
}) {
  const {tagId,type,periodId}=await searchParams
  if (tagId !== undefined ? typeof tagId !== 'string' || !tagId : typeof type !== 'string' || !type) notFound()
  const student=await studentAccount()
  if (!student) redirect('/course')
  const course=await loadCourse(student,periodId)
  if (!course?.own) notFound()

  const legacyKey=tagId ? undefined : legacyTypeKey(course.exams.flatMap(exam=>exam.items),type ?? '')
  const dates=new Map(course.weeks.map(week=>[week.id,week.start_date]))
  const batches=[...course.exams].reverse().flatMap(exam=>{
    const attempt=course.attempts.find(row=>row.exam_id===exam.id)
    if (!exam.package_name || !attempt) return []
    const wrong=gradeCourseAttempt(exam.items,attempt.answers).wrong.filter(q =>
      tagId ? q.tagId === tagId : courseTypeKey(q) === legacyKey)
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
  return <CoursePractice track questions={questions} fallback="/course"/>
}
