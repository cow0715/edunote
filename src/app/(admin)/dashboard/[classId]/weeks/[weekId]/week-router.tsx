import { notFound, redirect } from 'next/navigation'
import { getAuth, getTeacherId } from '@/lib/api'
import CourseWeek from './week-screen'

export default async function WeekRouter({ params, view='home' }: {
  params: Promise<{classId:string;weekId:string}>
  view?: 'home'|'settings'|'records'
}) {
  const {classId,weekId} = await params
  const {supabase,user} = await getAuth()
  if (!user) redirect('/login')
  const teacher = await getTeacherId(supabase,user.id)
  if (!teacher) notFound()
  const {data,error} = await supabase.from('week').select('class!inner(teacher_id)')
    .eq('id',weekId).eq('class_id',classId).eq('class.teacher_id',teacher).maybeSingle()
  if (error) throw error
  if (!data) notFound()
  return <CourseWeek params={params} view={view}/>
}
