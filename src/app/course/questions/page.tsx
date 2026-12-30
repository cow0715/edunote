import {redirect} from 'next/navigation'
import type {QuestionQuery} from '@/components/course/course-questions'
import {allowedReturn} from '@/lib/portal-urls'
import {studentAccount} from '@/lib/course-access'
import {StudentQuestions} from './student-questions'

export default async function Questions({searchParams}: {searchParams: Promise<QuestionQuery>}) {
  const query = await searchParams
  const clean = query.tab === 'home'
  const student = await studentAccount()
  if (!student) {
    const back=allowedReturn('student','/questions?question='+query.question)
    redirect(clean?'/login?returnTo='+(back?encodeURIComponent(back):'/questions'):'/course')
  }
  return StudentQuestions({student,query})
}
