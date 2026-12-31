import { NoticePage } from '@/components/course/notice-page'

export default async function Page({searchParams}:{searchParams:Promise<{classId?:string;view?:string;until?:string}>}){
  const params=await searchParams
  return <NoticePage tools={params.view==="templates"} until={params.until} requested={params.classId} showHistory={params.view==="history"}/>
}
