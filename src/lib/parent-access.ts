import { cookies } from 'next/headers'
import { studentAccount,hashToken } from './course-access'
import { parentCookie,type Contacts } from './parent-session'
import { createServiceClient } from './supabase/service'
import { koreanKakaoMobile } from './course-kakao-phone'

export async function canReadReport(student:Contacts & {id:string},parentOnly=false){
  const value=(await cookies()).get(parentCookie)?.value
  if(value){
    const db=createServiceClient()
    const session=await db.from('course_guardian_session').select('kakao_id').eq('token_hash',hashToken(value)).gt('expires_at',new Date().toISOString()).maybeSingle()
    if(session.error)throw session.error
    if(session.data){
      const links=await db.from('course_contact_link').select('relation,roster_phone').eq('student_id',student.id)
        .eq('kakao_id',session.data.kakao_id).in('relation',['mother','father'])
      if(links.error)throw links.error
      if(links.data.some(l=>l.roster_phone===koreanKakaoMobile(l.relation==='mother'?student.mother_phone:student.father_phone)))return true
      const test=await db.rpc('portal_test_child',{p_kakao:session.data.kakao_id})
      if(test.error)throw test.error
      if(test.data===student.id)return true
    }
  }
  return !parentOnly&&await studentAccount()===student.id
}

// The development preview uses the same own-student check as the Share page.
// The board still applies its parent audience and class filters.
export function boardReader(request:Request) {
  if(process.env.NODE_ENV==='development' && new URL(request.url).searchParams.get('preview')==='own'){
    return (student:Contacts & {id:string})=>canReadReport(student,false)
  }
  return canReadReport
}
