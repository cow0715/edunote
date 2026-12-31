import {noticeRecipients,studentNoticeAllowed} from './notice-recipients'
import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {allowedCourseRecipient} from './course-delivery-guard'
import {koreanKakaoMobile} from './course-kakao-phone'
import {noticePath} from './notice-links'
import { createHmac, randomBytes } from 'node:crypto'
import { SolapiMessageService } from 'solapi'
import { createServiceClient } from '@/lib/supabase/service'
import { recordUsage } from '@/lib/costs/record'
import {deliveryVersion} from './talk-application'

export const retryDeliveryLabels = {
  preview: '미리보기 · 도입 전 기록', no_phone: '발송 실패 · 명부 번호 누락 또는 오류',
  get pending() { return pendingNoticeLabel('vocab') }, sending: '접수 확인 중', accepted: '접수 · 결과 대기',
  delivered: '전달 완료', failed: '발송 실패', unknown: 'SOLAPI 내역 확인 필요',
  skipped: '미발송 · 수신 대상 변경',
} as const

export function solapiDeliveryStatus(code?: string) {
  if (code === '4000') return 'delivered'
  if (code === '2000' || code === '3000') return 'accepted'
  return /^[123]\d{3}$/.test(code ?? '') ? 'failed' : 'unknown'
}

function fallbackSender() {
  const from = process.env.SOLAPI_SENDER?.replace(/[ -]/g,'')
  return from && /^\d{8,11}$/.test(from) ? from : null
}

// Production dispatch is event-driven. Never replay notices left over from the pilot.
export function lessonDispatchEnabled(){
  if(!process.env.VERCEL_ENV)return process.env.NODE_ENV==='test'&&process.env.COURSE_ALIMTALK_RELEASE==='approved'
  return process.env.VERCEL_ENV==='production' && process.env.NODE_ENV==='production' &&
    !!process.env.COURSE_REVIEW_TEACHER_ID && !courseSmsEnabled() &&
    process.env.COURSE_ALIMTALK_RELEASE!=='disabled'
}

async function finalStatus(id:string|null,status:ReturnType<typeof solapiDeliveryStatus>,key:string,secret:string){
  if(!id||status!=='accepted'||process.env.VERCEL_ENV!=='production')return status
  try{
    const service=new SolapiMessageService(key,secret)
    for(const ms of [1800,3000,5000]){
      await new Promise(resolve=>setTimeout(resolve,ms))
      const {messageList}=await service.getMessages({messageIds:[id],limit:1})
      const code=messageList[id]?.statusCode
      if(code&&['failed','delivered'].includes(solapiDeliveryStatus(code)))return solapiDeliveryStatus(code)
    }
  }catch{return status}
  return status
}
function deliveryConfig(kind: 'vocab' | 'homework' | 'answer' = 'vocab') {
  if(!lessonDispatchEnabled())return null
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SOLAPI_KAKAO_PF_ID: pfId } = process.env
  const templateId = kind === 'vocab' ? process.env.SOLAPI_VOCAB_RETRY_TEMPLATE_ID : kind === 'homework' ? process.env.SOLAPI_HOMEWORK_TEMPLATE_ID : undefined
  return key && secret && pfId && (templateId || process.env.COURSE_REVIEW_TEACHER_ID) && (!courseSmsEnabled() || fallbackSender()) ? { key, secret, pfId, templateId } : null
}

// A managed channel must never fall back to a retired environment template.
export async function courseTemplate(kind:'vocab'|'mock'|'homework',student:string,channel:string|undefined,legacy?:string){
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher)return process.env.VERCEL_ENV==='production'?undefined:legacy
  if(!channel)return
  const db=createServiceClient()
  const [owner,row]=await Promise.all([
    db.from('student').select('id').match({id:student,teacher_id:teacher}).maybeSingle(),
    db.from('course_notice_settings').select('config').match({teacher_id:teacher,scope:'review:'+kind}).maybeSingle()
  ])
  if(owner.error||row.error)throw Error('알림톡 승인 정보 조회 실패')
  if(!owner.data)return
  return deliveryVersion(kind,row.data?.config,channel)?.id
}

export function pendingNoticeLabel(kind: 'vocab' | 'homework') {
  return deliveryConfig(kind) ? '발송 대기' : '보류 · 미발송'
}

type NoticeKey = { test_id: string; student_id: string }
type Recipient = { phone: string; title: string; mistakes: number }

export async function submitCourseAlimtalk(config: { key:string; secret:string; pfId:string; templateId:string; attendanceFallback?:boolean }, phone:string, variables:Record<string,string>) {
  if(process.env.NODE_ENV==='development') throw Error('개발환경 실제 발송 보류')
  const fallback = courseSmsEnabled() || (config.attendanceFallback===true && process.env.COURSE_ATTENDANCE_SMS_RELEASE==='approved' && process.env.VERCEL_ENV==='production')
  const from = fallback ? fallbackSender() : undefined
  if ((fallback && !from) || !allowedCourseRecipient(phone)) throw Error('발신·수신 번호 확인 필요')
  // Never retry an ambiguous POST or send a separate SMS.
  // SDK 5.x retries even POSTs on a connection reset. Submit just once so a lost
  // response cannot send the student a second copy.
  const date = new Date().toISOString()
  const salt = randomBytes(16).toString('hex')
  const signature = createHmac('sha256', config.secret).update(date + salt).digest('hex')
  return fetch('https://api.solapi.com/messages/v4/send', {
    method: 'POST', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(12_000),
    headers: { 'Content-Type': 'application/json',
      Authorization: `HMAC-SHA256 apiKey=${config.key}, date=${date}, salt=${salt}, signature=${signature}` },
    body: JSON.stringify({ message: { type: 'ATA', from, to: koreanKakaoMobile(phone), kakaoOptions: {
      pfId: config.pfId, templateId: config.templateId, disableSms: !fallback,
      variables,
    } } }),
  })
}

// Only the initial teacher confirmation can claim the unique question hold.
// A lost response must never cause a second POST.
export async function dispatchAnswerNotice(id:string,student:string,classId:string,version:string){
  const config=deliveryConfig('answer')
  if(!config||!process.env.COURSE_REVIEW_TEACHER_ID)return
  const db=createServiceClient()
  const holds=()=>db.from('course_notice_hold')
  const claim=await holds().update({answer_status:'sending',answer_updated_at:new Date().toISOString()})
    .match({kind:'answer',event_key:id,student_id:student,class_id:classId,answer_version:version})
    .is('answer_status',null).select('id').maybeSingle()
  if(claim.error)throw claim.error
  if(!claim.data)return
  let status='no_config'
  let messageId:string|null=null
  let attempted=false
  try{
    const {operationalTemplate}=await import('./operational-delivery')
    const templateId=await operationalTemplate('answer')
    if(templateId){
      const [recipient]=await noticeRecipients('answer',id,[student],true)
      const phone=recipient?.mobile
      status=recipient?.reason==='paused'?'paused':'skipped'
      if(phone&&recipient.recipient_role==='student'&&allowedCourseRecipient(phone)&&
        await studentNoticeAllowed('answer',id,student,phone)){
        attempted=true
        status='unknown'
        const response=await submitCourseAlimtalk({...config,templateId},phone,{'#{이동경로}':'questions?question='+id})
        if(response.ok){
          const result=await response.json()
          if(typeof result.messageId==='string'&&result.messageId){
            messageId=result.messageId
            status=await finalStatus(messageId,solapiDeliveryStatus(result.statusCode),config.key,config.secret)
          }
        }else if(response.status>=400&&response.status<500&&response.status!==408)status='failed'
      }
    }
  }catch{status=attempted?'unknown':'failed'}
  const saved=await holds().update({answer_status:status,answer_message_id:messageId,answer_updated_at:new Date().toISOString()})
    .eq('id',claim.data.id).eq('answer_status','sending')
  if(saved.error)throw saved.error
  if(attempted)await recordUsage({provider:'solapi',feature:'질문 답변 알림톡 요청',units:1})
}

async function sendNotice(key: NoticeKey, config: NonNullable<ReturnType<typeof deliveryConfig>>) {
  const db = createServiceClient()
  const [candidate]=await noticeRecipients('vocab',key.test_id,[key.student_id],true)
  if(!candidate)return
  const expected=candidate.mobile
  if(!expected){
    const held=await db.from('course_vocab_retry_notice').update({delivery_status:candidate.reason==='no_phone'?'no_phone':'skipped'}).match(key).eq('delivery_status','pending')
    if(held.error)throw held.error
    return
  }
  const templateId=await courseTemplate('vocab',key.student_id,config.pfId,config.templateId)
  if(!templateId)return
  const claim = await db.rpc('claim_course_retry_notice', { p_test_id: key.test_id, p_student_id: key.student_id })
    .returns<Recipient[]>()
  if (claim.error) throw new Error('재시험 알림을 조회하지 못했습니다.')
  if (!Array.isArray(claim.data)||!claim.data[0]) return
  const { phone, title, mistakes } = claim.data[0]
  let status: keyof typeof retryDeliveryLabels = 'unknown'
  let messageId: string | null = null
  try {
    if (!allowedCourseRecipient(phone)||phone!==expected||!await studentNoticeAllowed('vocab',key.test_id,key.student_id,phone)) status='skipped'
    else {
      const response = await submitCourseAlimtalk({...config,templateId}, phone, { '#{이동경로}':noticePath('vocab',key.test_id).slice(1), '#{시험명}': title, '#{오답수}': String(mistakes) })
      if (response.ok) {
        const result = await response.json()
        if (typeof result.messageId === 'string' && result.messageId) {
          messageId = result.messageId
          status = await finalStatus(messageId,solapiDeliveryStatus(result.statusCode),config.key,config.secret)
        }
      } else if (response.status >= 400 && response.status < 500 && response.status !== 408) {
        status = 'failed'
      }
    }
  } catch {
    status = 'unknown'
  }
  const saved = await db.from('course_vocab_retry_notice').update({
    delivery_status: status, provider_message_id: messageId, status_updated_at: new Date().toISOString(),
  }).match(key).eq('delivery_status','sending')
  if (saved.error) throw new Error('알림톡 발송 결과를 저장하지 못했습니다.')
  if(status!=='skipped')await recordUsage({ provider: 'solapi', feature: '단어 재시험 알림톡 요청', units: 1 })
}

export async function dispatchCourseRetryNotice(testId: string, studentId: string) {
  const config = deliveryConfig('vocab')
  if (config) await sendNotice({ test_id: testId, student_id: studentId }, config)
}

export async function dispatchHomeworkNotice(id:string, studentId:string) {
  const db=createServiceClient()
  if(!lessonDispatchEnabled())return
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId}=process.env
  const templateId=await courseTemplate('homework',studentId,pfId,process.env.SOLAPI_HOMEWORK_TEMPLATE_ID)
  const member=await db.from('student').select('phone').eq('id',studentId).maybeSingle()
  if(member.error) throw new Error('알림 수신처 조회 실패')
  const phone=koreanKakaoMobile(member.data?.phone)
  const status=!phone?'no_phone':!allowedCourseRecipient(phone)?'no_config':key&&secret&&pfId&&templateId&&(!courseSmsEnabled()||fallbackSender())?'sending':'no_config'
  // Ignore notices superseded by a later staff check.
  const current=await db.from('course_homework_notice')
    .select('revision,stage,course_homework_sheet!inner(revision,student_id,week_id)').eq('id',id).maybeSingle()
  if(current.error || !current.data) throw new Error('숙제 알림 조회 실패')
  const sheet=current.data.course_homework_sheet as unknown as {revision:number;student_id:string;week_id:string}
  if(sheet.student_id!==studentId || sheet.revision!==current.data.revision) {
    await db.from('course_homework_notice').update({status:'superseded'}).eq('id',id).eq('status','pending')
    return
  }
  const claim=await db.from('course_homework_notice').update({status}).eq('id',id).eq('status','pending').select('stage,items').maybeSingle()
  if(claim.error) throw new Error('알림 상태 저장 실패')
  if(!claim.data||!phone||status!=='sending'||!key||!secret||!pfId||!templateId) return
  let result='unknown'
  let messageId=null
  try {
    if(!await studentNoticeAllowed('homework',id,studentId,phone)){
      const skipped=await db.from('course_homework_notice').update({status:'skipped'}).eq('id',id).eq('status','sending')
      if(skipped.error)throw skipped.error
      return
    }
    const response=await submitCourseAlimtalk({key,secret,pfId,templateId},phone,{
      '#{이동경로}':noticePath((['homework','check','again'] as const)[claim.data.stage],sheet.week_id).slice(1),
      '#{확인단계}':['최초 확인','재확인','재재확인'][claim.data.stage],
      '#{미완료항목}':claim.data.items.join(', '),
    })
    if(response.ok){
      const receipt=await response.json()
      messageId=receipt.messageId ?? null
      result=await finalStatus(receipt.messageId,solapiDeliveryStatus(receipt.statusCode),key,secret)
    }else if(response.status>=400&&response.status<500&&response.status!==408) result='failed'
  } catch { result='unknown' }
  const saved=await db.from('course_homework_notice').update({status:result,message_id:messageId}).eq('id',id)
  if(saved.error) throw new Error('숙제 알림 결과 저장 실패')
}

export async function maintainCourseRetryDelivery() {
  const db = createServiceClient()
  const now = new Date()
  const expired = await db.from('course_session').delete().lt('expires_at', now.toISOString())
  if (expired.error) throw new Error('만료된 카카오 세션 정리 실패')
  const config = deliveryConfig()
  if (!config) return
  if(process.env.COURSE_REVIEW_TEACHER_ID){
    const holds=()=>db.from('course_notice_hold')
    const stale=await holds().update({answer_status:'unknown',answer_updated_at:now.toISOString()})
      .eq('answer_status','sending').lt('answer_updated_at',new Date(now.getTime()-15*60_000).toISOString())
    if(stale.error)throw stale.error
    const lessons=await holds().select('lesson_message_id').eq('lesson_status','accepted').order('created_at').limit(100)
    if(lessons.error)throw lessons.error
    const messageIds=lessons.data.map(row=>String(row.lesson_message_id))
    if(messageIds.length){
      const {messageList}=await new SolapiMessageService(config.key,config.secret).getMessages({messageIds,limit:messageIds.length})
      for(const id of messageIds){
        if(!messageList[id]?.statusCode)continue
        const changed=await holds().update({lesson_status:solapiDeliveryStatus(messageList[id].statusCode)})
          .eq('lesson_message_id',id).eq('lesson_status','accepted')
        if(changed.error)throw changed.error
      }
    }
    const answers=await holds().select('answer_message_id').eq('answer_status','accepted').order('answer_updated_at').limit(100)
    if(answers.error)throw answers.error
    const ids=answers.data.map(row=>String(row.answer_message_id))
    if(ids.length){
      const {messageList}=await new SolapiMessageService(config.key,config.secret).getMessages({messageIds:ids,limit:ids.length})
      for(const id of ids){
        const changed=await holds().update({answer_status:solapiDeliveryStatus(messageList[id]?.statusCode),answer_updated_at:now.toISOString()})
          .eq('answer_message_id',id).eq('answer_status','accepted')
        if(changed.error)throw changed.error
      }
    }
  }
  // Reconcile receipts only. Pending notices may predate the rollout.
  // A terminated function might have reached SOLAPI before recording its message ID.
  const interrupted = await db.from('course_vocab_retry_notice').update({ delivery_status: 'unknown', status_updated_at: now.toISOString() })
    .eq('delivery_status','sending').lt('status_updated_at',new Date(now.getTime()-15*60_000).toISOString())
  if (interrupted.error) throw new Error('중단된 알림톡 상태 확인 실패')
  const accepted=await db.from('course_vocab_retry_notice').select('provider_message_id').eq('delivery_status','accepted').order('status_updated_at').limit(100)
  if (accepted.error) throw new Error('재시험 알림 목록 조회 실패')
  const ids = accepted.data.map(row => String(row.provider_message_id))
  if (!ids.length) return
  const service = new SolapiMessageService(config.key, config.secret)
  const { messageList } = await service.getMessages({ messageIds: ids, limit: ids.length })
  for (const id of ids) {
    const message = messageList[id]
    const change = await db.from('course_vocab_retry_notice').update({
      delivery_status: message ? solapiDeliveryStatus(message.statusCode) : 'unknown',
      status_updated_at: now.toISOString(),
    }).eq('provider_message_id',id).eq('delivery_status','accepted')
    if (change.error) throw new Error('알림톡 전달 결과 저장 실패')
  }
}
