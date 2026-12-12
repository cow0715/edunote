import { PackagePractice } from '@/components/course/package-practice'
import { gradeCourseAttempt } from '@/lib/course-exam'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { PackageReview } from '@/components/course/package-review'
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
  const {data,error} = await db.from('course_exam').select('title,items,package_review,week!inner(class_id)')
    .eq('id',exam).in('week.class_id',classes).maybeSingle()
  if (error) throw error
  if(error) throw error
  const item: PackageQuestion | undefined = data?.package_review?.items[number-1]
  const key = data?.items[number-1]
  const selected = attempt.data.answers[number-1]
  if (!item || item.seat !== number || !key || key.answer === selected) notFound()
  const practice = (await searchParams)?.practice
  if (practice === 'all' || practice === 'one' || practice === 'type') {
    const misses = gradeCourseAttempt(data!.items,attempt.data.answers).wrong
    return <PackagePractice items={data!.package_review.items} tokens={data!.package_review.tokens} assets={data!.package_review.assets}
      textStyles={data!.package_review.text_styles} wrong={practice==='all'?misses:misses.filter(q=>practice==='type'?q.type===key.type:q.number===number)} fallback="/course"/>
  }
  return <main className="mx-auto grid max-w-[540px] gap-4 p-4">
    <Link href="/course" className="text-sm underline">내 수업 홈</Link>
    <header><h1 className="text-xl font-bold">{data!.title} · {number}번</h1>
      <p>{key.type} · 내 답 {selected || '미응답'} · 정답 {key.answer} · {key.points}점</p></header>
    <Link className="inline-flex min-h-11 items-center underline" href={`/course/review/${exam}/${number}?practice=one`}>이 문제 다시 풀기</Link>
    <PackageReview textStyles={data!.package_review.text_styles} question={item} tokens={data!.package_review.tokens as PackageTokens} assets={data!.package_review.assets}/>
  </main>
}

