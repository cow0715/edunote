import {redirect} from 'next/navigation'
import {studentAccount} from '@/lib/course-access'
import {StudentTask} from '../../student-task'

export const maxDuration=300
export default async function StudentTaskPage({params}:{params:Promise<{kind:string;id:string}>}) {
  const {kind,id}=await params
  const studentId=await studentAccount()
  if (!studentId) redirect(kind==='vocab'?'/course?notice=vocab~'+encodeURIComponent(id):'/course')
  return StudentTask({kind,id,studentId})
}
