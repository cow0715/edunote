import {redirect} from 'next/navigation'
import type {QuestionQuery} from '@/components/course/course-questions'
import {studentAccount} from '@/lib/course-access'
import {StudentQuestions} from './student-questions'

export default async function Questions({searchParams}: {searchParams: Promise<QuestionQuery>}) {
  const query = await searchParams
  const clean = query.tab === 'home'
  const student = await studentAccount()
  if (!student) redirect(clean?'/login?returnTo=/questions':'/course')
  return StudentQuestions({student,query})
}
