import {operationalTemplate} from './operational-delivery'
import 'server-only'
import { noticeRecipients } from './notice-recipients'
import { after } from 'next/server'
import { createServiceClient } from './supabase/service'
import { hashToken } from './course-access'
import { koreanKakaoMobile } from './course-kakao-phone'
import { receiptState, refreshAttendanceReceipts } from './attendance-receipts'
import { lessonDispatchEnabled, submitCourseAlimtalk } from './course-retry-delivery'
import { deliverOnce } from './signup-dispatch'

type Event = {id:string; revision:number; previous?:string}
const labels:Record<string,string>={present:'출석',late:'지각',absent:'결석'}

export function scheduleAttendance(events:Event[]){
  if(!events.length)return
  after(async()=>{
    for(const event of events){
      try{await dispatchAttendance(event)}
      catch{console.error('출결 알림 처리 결과 확인 필요')}
    }
    if(process.env.VERCEL_ENV==='production'){
      await new Promise(resolve=>setTimeout(resolve,3000))
      await refreshAttendanceReceipts()
    }
  })
}

export async function dispatchAttendance({id,revision,previous}:Event){
  const db=createServiceClient()
  const match={id,qr_revision:revision}
  const claim=await db.from('attendance').update({qr_notice:'sending',qr_claimed_at:new Date().toISOString()}).match(match).eq('qr_notice','pending')
    .select('student_id,class_id,date,scanned_at,status').maybeSingle()
  if(claim.error)throw claim.error
  const row=claim.data
  if(!row)return
  let outcome='unknown'
  try{
    const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId,COURSE_REVIEW_TEACHER_ID:teacher}=process.env
    const legacy=revision?process.env.SOLAPI_ATTENDANCE_CORRECTION_TEMPLATE_ID:process.env.SOLAPI_ATTENDANCE_TEMPLATE_ID
    if(!lessonDispatchEnabled()||process.env.VERCEL_ENV!=='production'||process.env.COURSE_ATTENDANCE_RELEASE!=='approved'||
      !key||!secret||!pfId||!teacher){outcome='disabled';return}
    const templateId=await operationalTemplate(revision?'correction':'attendance',legacy)
    if(!templateId){outcome='disabled';return}
    const [group,person]=await Promise.all([
      db.from('class').select('name').eq('id',row.class_id).eq('teacher_id',teacher).is('archived_at',null).maybeSingle(),
      db.from('student').select('name,phone,mother_phone,father_phone').eq('id',row.student_id).eq('teacher_id',teacher).maybeSingle(),
    ])
    if(group.error||person.error)throw Error('수신 정보 조회 실패')
    const student=person.data
    if(!student||!group.data||!row.scanned_at){outcome='disabled';return}
    const variables:Record<string,string>={'#{학생명}':student.name,'#{수업명}':group.data.name}
    const phones=new Set([student.mother_phone,student.father_phone].map(koreanKakaoMobile))
    phones.delete(null)
    phones.delete(koreanKakaoMobile(student.phone))
    const recipients=new Map<string,string>()
    for(const phone of phones)if(phone)recipients.set(hashToken(id+':'+phone),phone)
    if(revision){
      if(!previous||!labels[previous])return
      variables['#{수업일}']=row.date
      variables['#{기존출결}']=labels[previous]
      variables['#{변경출결}']=labels[row.status]
      const original=await db.from('attendance_delivery').select('recipient').eq('attendance_id',id).eq('revision',0).in('state',['accepted','delivered','unknown'])
      if(original.error)throw original.error
      for(const key of recipients.keys())if(!original.data.some(item=>item.recipient===key))recipients.delete(key)
    }else{
      if(row.status==='absent'){outcome='skipped';return}
      variables['#{등원시각}']=new Date(row.scanned_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit'})
    }
    if(!recipients.size){outcome='no_phone';return}
    const prior=await db.from('attendance_delivery').select('recipient,state').eq('attendance_id',id).eq('revision',revision)
    if(prior.error)throw prior.error
    if(prior.data.length){
      for(const key of recipients.keys())if(!prior.data.some(r=>r.recipient===key&&r.state==='failed'))recipients.delete(key)
      if(!recipients.size){outcome='no_phone';return}
    }
    const permissions=await noticeRecipients('attendance',id,[row.student_id],true,revision)
    if(!permissions.length)return
    if(permissions.some(r=>r.reason==='paused')){outcome='disabled';return}
    for(const [key,phone] of recipients){
      const allowed=permissions.some(r=>r.mobile===phone&&(
        (r.recipient_role==='mother'&&phone===koreanKakaoMobile(student.mother_phone))||
        (r.recipient_role==='father'&&phone===koreanKakaoMobile(student.father_phone))))
      if(!allowed)recipients.delete(key)
    }
    if(!recipients.size){
      outcome=permissions.find(r=>r.reason&&r.reason!=='no_phone')?.reason??'skipped'
      return
    }
    const fallback_enabled=process.env.COURSE_ATTENDANCE_SMS_RELEASE==='approved'
    const results=await Promise.all([...recipients].map(async([recipient,phone])=>{
      const identity={attendance_id:id,revision,recipient}
      return deliverOnce(async()=>{
        const insert=await db.from('attendance_delivery').insert(identity)
        if(!insert.error)return true
        if(insert.error.code!=='23505')throw insert.error
        const retry=await db.from('attendance_delivery').update({state:'unknown',message_id:null,next_check:null}).match(identity).eq('state','failed').select('recipient')
        if(retry.error)throw retry.error
        return !!retry.data.length
      },()=>submitCourseAlimtalk({key,secret,pfId,templateId,attendanceFallback:true},phone,variables),code=>receiptState(code,fallback_enabled),async(state,message_id)=>{
        const update=await db.from('attendance_delivery').update({state,message_id,fallback_enabled,next_check:new Date().toISOString(),created_at:new Date().toISOString()}).match(identity)
        if(update.error)throw update.error
      })
    }))
    outcome=results.includes('unknown')?'unknown':results.includes('failed')?'failed':results.every(s=>s==='delivered')?'delivered':'accepted'
  }finally{
    const saved=await db.from('attendance').update({qr_notice:outcome}).match(match).eq('qr_notice','sending')
    if(saved.error)throw saved.error
  }
}
