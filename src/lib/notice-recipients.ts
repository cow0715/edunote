import {permits,policy} from './notification-policy'
import {resolveRecipients} from './services/learning-notices'
import {dispatchKey} from './notice-dashboard'
import {createServiceClient} from './supabase/service'
import {koreanKakaoMobile} from './course-kakao-phone'

type Kind='answer'|'attendance'|'homework'|'vocab'
type Recipient={sid:string;recipient_role:'student'|'mother'|'father';mobile:string|null;reason:string|null}

// Only the service can resolve recipients. Missing configuration, rows or permissions never allow a send.
export async function noticeRecipients(kind:Kind,event:string,students:string[],record:boolean,revision=0):Promise<Recipient[]>{
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher||!students.length)return []
  const db=createServiceClient()
  const scope=dispatchKey(kind==='attendance'&&revision>0?'correction':kind)
  const gate=await db.from('course_notice_settings').select('config').match({teacher_id:teacher,scope}).maybeSingle()
  if(gate.error)throw Error('발송 설정 조회 실패')
  if(gate.data?.config?.paused===true){
    return students.map(sid=>({sid,recipient_role:'student' as const,mobile:null,reason:'paused'}))
  }
  const data=await resolveRecipients(teacher,kind,event,students,record,revision)
  const rule=policy(kind==='attendance'&&revision>0?'correction':kind,gate.data?.config)
  return data.filter(r=>students.includes(r.sid)&&permits(rule,r.recipient_role,r.stage)).map(r=>({
    ...r,mobile:r.reason===null?koreanKakaoMobile(r.mobile):null,
  }))

}

export async function studentNoticeAllowed(kind:Exclude<Kind,'attendance'>,event:string,student:string,phone:string){
  const rows=await noticeRecipients(kind,event,[student],true)
  return rows.length===1&&rows[0].recipient_role==='student'&&!!rows[0].mobile&&rows[0].mobile===koreanKakaoMobile(phone)
}
