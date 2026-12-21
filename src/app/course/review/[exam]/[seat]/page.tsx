import { courseTypeKey } from '@/lib/course-domain-scores'
import { classifyCourseItems } from '@/lib/course-taxonomy'
import { loadClassTags } from '@/lib/course-taxonomy-server'
import { CourseExplanation } from '@/components/course/course-practice'
import { PackagePractice, packageQuestions } from '@/components/course/package-practice'
import { gradeCourseAttempt, type CourseItem } from '@/lib/course-exam'
import { notFound, redirect } from 'next/navigation'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import type { PackageQuestion, PackageTokens } from '@/lib/course-package'

export default async function ReviewPage({params,searchParams}:{params:Promise<{exam:string;seat:string}>;searchParams?:Promise<{practice?:string}>}) {
  const {exam,seat} = await params
  const number = Number(seat)
  if (!Number.isInteger(number) || number<1 || number>45) notFound()
  const student = await studentAccount()
  if (!student) redirect('/course')
  const db = createServiceClient()
  const classes = await activeClasses(student)
  if (!classes.length) notFound()
  const attempt = await db.from('course_attempt').select('answers').eq('student_id',student).eq('exam_id',exam).maybeSingle()
  if (attempt.error) throw attempt.error
  if (!attempt.data) notFound()
  const {data,error} = await db.from('course_exam').select('title,items,package_review,week_id,week!inner(class_id)')
    .eq('id',exam).in('week.class_id',classes).maybeSingle()
  if (error) throw error
  const item: PackageQuestion | undefined = data?.package_review?.items[number-1]
  if (!data || !item || item.seat !== number || !data.items[number-1] ||
      data.items[number-1].answer === attempt.data.answers[number-1]) notFound()
  const week = data.week as unknown as {class_id:string}
  const tags = week?.class_id ? await loadClassTags(week.class_id) : []
  const items = classifyCourseItems(data.items as CourseItem[], tags)
  const misses = gradeCourseAttempt(items,attempt.data.answers).wrong
  const miss = misses.find(q => q.number === number)
  if (!miss) notFound()
  const practice = (await searchParams)?.practice
  if (practice === 'all' || practice === 'one' || practice === 'type') {
    return <PackagePractice items={data.package_review.items} tokens={data.package_review.tokens} assets={data.package_review.assets}
      textStyles={data.package_review.text_styles} wrong={practice==='all'?misses:misses.filter(q=>practice==='type'?courseTypeKey(q)===courseTypeKey(miss):q.number===number)} fallback="/course"/>
  }
  const [question] = packageQuestions({
    items:data.package_review.items, tokens:data.package_review.tokens as PackageTokens, assets:data.package_review.assets,
    textStyles:data.package_review.text_styles,
    wrong:[miss],
  })
  return <CourseExplanation askHref={week?.class_id && '/course/questions?'+new URLSearchParams({classId:week.class_id,weekId:data.week_id,source:data.title.slice(0,150)+' · '+number+'번'})} title={data.title} question={question} points={items[number-1].points}/>
}
