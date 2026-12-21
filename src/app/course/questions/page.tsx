import { redirect } from 'next/navigation'
import { CourseQuestions, type QuestionQuery } from '@/components/course/course-questions'
import { activeClasses, studentAccount } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

export default async function Questions({searchParams}: {searchParams: Promise<QuestionQuery>}) {
  const query = await searchParams
  const clean = query.tab === 'home'
  const student = await studentAccount()
  if (!student) redirect(clean?'/login?returnTo=/questions':'/course')
  const ids = await activeClasses(student)
  if (!ids.length) redirect('/course?connect=1')
  const db = createServiceClient()
  const today = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'}).format(new Date())
  const [classes, weeks, questions] = await Promise.all([
    db.from('class').select('id,name').in('id', ids).order('name'),
    db.from('week').select('id,class_id,week_number,start_date').in('class_id', ids).order('start_date', {ascending:false}),
    db.from('course_activity').select('id,week_id,title,state,staff_note,week!inner(class_id,week_number)').eq('student_id', student)
      .eq('kind','question').in('week.class_id',ids).order('updated_at',{ascending:false}),
  ])
  if (classes.error || weeks.error || questions.error) throw classes.error || weeks.error || questions.error
  return <CourseQuestions query={query} classes={classes.data} weeks={weeks.data} questions={questions.data} today={today}/>
}
