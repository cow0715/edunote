import { redirect } from 'next/navigation'

export default async function PreviousAssistantsPage({searchParams}:{searchParams:Promise<{classId?:string}>}) {
  const {classId}=await searchParams
  redirect(classId?'/assistants?classId='+encodeURIComponent(classId):'/assistants')
}
