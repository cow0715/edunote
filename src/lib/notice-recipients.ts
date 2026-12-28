import {createServiceClient} from './supabase/service'
import {koreanKakaoMobile} from './course-kakao-phone'

type Kind='online'|'attendance'|'homework'|'vocab'
type Recipient={sid:string;recipient_role:'student'|'mother'|'father';mobile:string|null;reason:string|null}

// Only the service can resolve recipients. Missing configuration, rows or permissions never allow a send.
export async function noticeRecipients(kind:Kind,event:string,students:string[],record:boolean,revision=0){
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher||!students.length)return []
  const {data,error}=await createServiceClient().rpc('course_notice_recipients',{
    p_teacher:teacher,p_kind:kind,p_event:event,p_students:students,p_record:record,p_revision:revision,
  })
  if(error||!Array.isArray(data))throw Error('알림 수신 자격 조회 실패')
  return (data as Recipient[]).filter(r=>students.includes(r.sid)).map(r=>({
    ...r,mobile:r.reason===null?koreanKakaoMobile(r.mobile):null,
  }))
}

export async function studentNoticeAllowed(kind:Exclude<Kind,'attendance'>,event:string,student:string,phone:string){
  const rows=await noticeRecipients(kind,event,[student],true)
  return rows.length===1&&rows[0].recipient_role==='student'&&!!rows[0].mobile&&rows[0].mobile===koreanKakaoMobile(phone)
}
