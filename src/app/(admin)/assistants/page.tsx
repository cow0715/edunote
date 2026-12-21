import { redirect } from 'next/navigation'
import { staffClasses } from '@/lib/course-access'
import { AssistantDirectory } from './assistant-manager'

export default async function AssistantsPage({searchParams}:{searchParams:Promise<{classId?:string}>}) {
  const {teacher}=await staffClasses()
  if(!teacher)redirect('/login')
  const {classId}=await searchParams
  return <main className="course-workspace mx-auto w-full min-w-0 max-w-6xl pb-14">
    <AssistantDirectory initialClass={classId}/>
  </main>
}
