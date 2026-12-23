'use server'

import {noticeOwner,noticeRoster} from './notice-data'
import {invitationRecipient} from '@/lib/invite-delivery'
import {inviteContacts,type InviteRole} from '@/lib/notice-center'
import {approvedSignup,deliverOnce,pilotPhoneMatches,validSelection,type Pilot} from '@/lib/signup-pilot'
import {submitCourseAlimtalk,solapiDeliveryStatus} from '@/lib/course-retry-delivery'
import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {revalidatePath} from 'next/cache'

const labels={student:'학생',mother:'어머니',father:'아버지'}
const resultLabels={accepted:'접수 완료',delivered:'전달 완료',unknown:'SOLAPI 확인 필요',duplicate:'기존 이력 있음',failed:'접수 실패'}
async function inspect(id:string,roles:InviteRole[]){
  if(process.env.VERCEL_ENV!=='production'||process.env.NODE_ENV!=='production'||courseSmsEnabled()||!validSelection(roles))return
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId}=process.env
  const owner=await noticeOwner()
  const {teacher,db}=owner
  if(!key||!secret||!pfId||teacher!==process.env.COURSE_REVIEW_TEACHER_ID)return
  const settings=await db.from('course_notice_settings').select('scope,config').eq('teacher_id',teacher)
    .in('scope',['signup-pilot','review:invite','review:guardian'])
  if(settings.error)throw settings.error
  const configs=Object.fromEntries(settings.data.map(r=>[r.scope,r.config]))
  const pilot:Pilot=configs['signup-pilot']
  if(!pilot||pilot.channel!==pfId||pilot.student!==id||!owner.classes.some(c=>c.id===pilot.group))return
  const roster=await noticeRoster(owner,pilot.group)
  const member=roster.find(m=>m.id===id)
  if(!member)return
  const [student,history]=await Promise.all([
    db.from('student').select('phone,mother_phone,father_phone').eq('teacher_id',teacher).eq('id',id).single(),
    db.from('course_notice_hold').select('event_key').match({class_id:pilot.group,student_id:id,kind:'invite'})
  ])
  if(student.error||history.error)throw Error('명부 조회 실패')
  const contacts=[...inviteContacts([member],'student'),...inviteContacts([member],'parent')]
  const entries=roles.map(role=>{
    const event_key='signup-v1:'+role
    const phone=invitationRecipient(student.data,role).phone
    const match={class_id:pilot.group,student_id:id,kind:'invite',event_key}
    const review=configs[role==='student'?'review:invite':'review:guardian']
    const templateId=approvedSignup(pilot,role,review)
    const block=history.data.some(row=>row.event_key===event_key)?'기존 이력 있음':
      !phone||!pilotPhoneMatches(pilot,role,phone)||!contacts.some(c=>c.role===role)?'명부·가입 상태 확인':
      !templateId?review?.latest?.status==='INSPECTING'?'검수 중':'승인본 확인 필요':''
    return {role,match,phone,templateId,block}
  })
  const invitation={student:String(configs['review:invite']?.latest.copy.content??''),parent:String(configs['review:guardian']?.latest.copy.content??'')}
  return {db,key,secret,pfId,entries,invitation,enabled:pilot.enabled===true}
}

export async function signupReadiness(id:string,roles:InviteRole[]){
  const state=await inspect(id,roles)
  if(!state)return null
  const notes=state.entries.filter(e=>e.block).map(e=>labels[e.role]+' '+e.block)
  if(!state.enabled)notes.push('실제 발송 잠금')
  return {invitation:state.invitation,ready:!notes.length,note:notes.join(' · ')||'승인 완료 · 선택한 번호로만 발송'}
}

export async function sendSignupPilot(id:string,roles:InviteRole[]){
  const state=await inspect(id,roles)
  if(!state?.enabled||state.entries.some(e=>e.block))return '발송 중지 · 잠금, 검수 상태와 기존 이력을 확인하세요.'
  const results:string[]=[]
  for(const role of roles){
    const current=await inspect(id,[role])
    const entry=current?.entries[0]
    if(!current?.enabled||!entry||entry.block||!entry.phone||!entry.templateId){
      results.push(labels[role]+' 미발송')
      continue
    }
    const {phone,templateId,match}=entry
    const {db,key,secret,pfId}=current
    const detail=labels[role]+' · 가입 안내'
    const result=await deliverOnce(async()=>{
      const claim=await db.from('course_notice_hold').insert({...match,detail:'unknown|'+detail})
      if(claim.error&&claim.error.code!=='23505')throw claim.error
      return !claim.error
    },()=>submitCourseAlimtalk({key,secret,pfId,templateId},phone,{}),solapiDeliveryStatus,async(status,messageId)=>{
      const saved=await db.from('course_notice_hold').update({detail:status+'|'+detail+(messageId?' · '+messageId:'')}).match(match).select('id').single()
      if(saved.error)throw saved.error
    })
    results.push(labels[role]+' '+resultLabels[result])
  }
  revalidatePath('/notifications')
  return results.join(' · ')
}
