import 'server-only'
import { noticeRecipients,studentNoticeAllowed } from '@/lib/notice-recipients'
import { SolapiMessageService } from 'solapi'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { noticePath } from '@/lib/notice-links'
import { submitCourseAlimtalk,solapiDeliveryStatus } from '@/lib/course-retry-delivery'
import { createServiceClient } from '@/lib/supabase/service'
import { recordUsage } from '@/lib/costs/record'
import { now,isOpen,type Exam } from './service'

export function delivery(){
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId,SOLAPI_ONLINE_VOCAB_TEMPLATE_ID:templateId}=process.env
  if(process.env.NODE_ENV!=='production'||process.env.VERCEL_ENV!=='production'||process.env.COURSE_ALIMTALK_RELEASE!=='approved'||process.env.ONLINE_VOCAB_RELEASE!=='approved')return null
  return key&&secret&&pfId&&templateId?{key,secret,pfId,templateId}:null
}
type Member={student_id:string;joined_at:string;student:{phone:string|null;name:string}}
export async function roster(test:Exam,requested:string[]=[]){
  const db=createServiceClient()
  const [members,extras,attempts,notices]=await Promise.all([
    db.from('class_student').select('student_id,joined_at,student!inner(phone,name)').eq('class_id',test.week.class_id).is('left_at',null).lte('joined_at',now()),
    db.from('course_week_extra').select('student_id').eq('week_id',test.week.id).eq('vocab',true),
    db.from('course_online_attempt').select('student_id,status,verdicts').eq('test_id',test.id),
    db.from('course_online_notice').select('student_id,status').eq('test_id',test.id),
  ])
  if(!members.data||!extras.data||!attempts.data||!notices.data)throw Error('대상 확인 실패')
  const ids=members.data.map(m=>m.student_id).filter(id=>!requested.length||requested.includes(id))
  const permissions=await noticeRecipients('online',test.id,ids,requested.length>0)
  const recipients=new Map(permissions.filter(r=>r.recipient_role==='student').map(r=>[r.sid,r]))
  const allowedExtra=new Set(extras.data.map(x=>x.student_id))
  const submissions=new Map(attempts.data.map(x=>[x.student_id,x] as const))
  const receipts=new Map(notices.data.map(x=>[x.student_id,x.status] as const))
  const kst=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'})
  return (members.data as unknown as Member[]).flatMap(m=>{
    const id=m.student_id
    const a=submissions.get(id)
    const eligible=kst.format(new Date(m.joined_at))<=test.week.start_date||allowedExtra.has(id)
    if(!eligible&&!a)return []
    const phone=koreanKakaoMobile(m.student.phone)
    const status=receipts.get(id)??'none'
    const recipient=recipients.get(id)
    const permitted=!!phone&&recipient?.mobile===phone
    const canSend=eligible&&permitted&&(!a||a.status==='draft')&&['none','failed'].includes(status)
    return [{id,name:m.student.name,phone,canSend,status:!permitted&&['none','failed','skipped'].includes(status)?recipient?.reason??'skipped':status,state:String(a?.status??'none'),score:a?.verdicts?.filter(Boolean).length as number|undefined}]
  }).sort((a,b)=>a.name.localeCompare(b.name,'ko'))
}
export async function send(test:Exam,targets:string[]){
  const config=delivery()
  if(!config||!isOpen(test)||!targets.length||targets.length>100)throw Error('발송 조건을 확인하세요.')
  const db=createServiceClient()
  const members=(await roster(test,targets)).filter(m=>m.canSend&&targets.includes(m.id))
  const total=members.length
  for(let i=0;i<total;i+=8){
    await Promise.all(members.slice(i,i+8).map(async m=>{
      if(!m.phone)return
      const key={student_id:m.id,test_id:test.id}
      const table=()=>db.from('course_online_notice')
      const claim=m.status==='failed'?await table().update({status:'sending',updated_at:now()}).match(key).eq('status','failed').select().maybeSingle():
        await table().insert({...key,status:'sending'}).select().maybeSingle()
      if(!claim.data)return
      let status='unknown',messageId:string|null=null
      try{
        if(!await studentNoticeAllowed('online',test.id,m.id,m.phone)){
          await table().update({status:'skipped',updated_at:now()}).match(key).eq('status','sending')
          return
        }
        const response=await submitCourseAlimtalk(config,m.phone,{
          '#{시험명}':test.title,'#{문항수}':String(test.item_count),'#{이동경로}':noticePath('vocab',test.id).slice(1),
        })
        if(response.ok){
          const result=await response.json()
          if(typeof result.messageId==='string'&&result.messageId){
            messageId=result.messageId
            status=solapiDeliveryStatus(result.statusCode)
          }
        }else if(response.status>=400&&response.status<500&&response.status!==408)status='failed'
      }catch{ /* 수신 여부가 불확실하면 자동 재발송하지 않는다. */ }
      await table().update({status,message_id:messageId,updated_at:now()}).match(key).eq('status','sending')
      if(messageId)await recordUsage({provider:'solapi',feature:'online_vocab',requestId:messageId,units:1})
    }))
  }
}
export async function syncDelivery(){
  const config=delivery()
  if(!config)return
  const db=createServiceClient()
  const table=()=>db.from('course_online_notice')
  await table().update({status:'unknown'}).eq('status','sending').lt('updated_at',new Date(Date.now()-900000).toISOString())
  const accepted=await table().select('message_id').eq('status','accepted').order('updated_at').limit(100)
  const ids=(accepted.data??[]).map(x=>String(x.message_id))
  if(!ids.length)return
  const {messageList}=await new SolapiMessageService(config.key,config.secret).getMessages({messageIds:ids,limit:ids.length})
  await Promise.all(ids.map(id=>table().update({status:solapiDeliveryStatus(messageList[id]?.statusCode),updated_at:now()}).eq('message_id',id).eq('status','accepted')))
}
