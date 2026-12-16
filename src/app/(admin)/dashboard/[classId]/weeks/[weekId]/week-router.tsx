import { notFound, redirect } from 'next/navigation'
import { getAuth, getTeacherId } from '@/lib/api'
import SchoolWeek from './school-week'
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
  const {data,error} = await supabase.from('week').select('class!inner(learning_mode,teacher_id)')
    .eq('id',weekId).eq('class_id',classId).eq('class.teacher_id',teacher).maybeSingle()
  if (error) throw error
  if (!data) notFound()
  const owner = Array.isArray(data.class) ? data.class[0] : data.class
  if (owner?.learning_mode === 'csat') return <CourseWeek params={params} view={view}/>
  if (view !== 'home') redirect('/dashboard/'+classId+'/weeks/'+weekId)
  return <SchoolWeek params={params}/>
}
