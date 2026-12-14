import {redirect} from 'next/navigation'

export default async function Page({searchParams}:{searchParams:Promise<{classId?:string}>}){
  const {classId}=await searchParams
  redirect('/students?view=accounts'+(classId?'&classId='+encodeURIComponent(classId):''))
}
