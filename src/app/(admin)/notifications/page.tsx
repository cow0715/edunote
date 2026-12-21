import { NoticePage } from '@/components/course/notice-page'

export default async function Page({searchParams}:{searchParams:Promise<{classId?:string;view?:string}>}){
  const params=await searchParams
  return <NoticePage requested={params.classId} showHistory={params.view==="history"}/>
}
