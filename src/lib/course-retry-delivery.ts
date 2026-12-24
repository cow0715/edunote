import {pilotPhoneMatches,type Pilot} from './signup-pilot'
import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {allowedCourseRecipient} from './course-delivery-guard'
import {koreanKakaoMobile} from './course-kakao-phone'
import {noticePath} from './notice-links'
import { createHmac, randomBytes } from 'node:crypto'
import { SolapiMessageService } from 'solapi'
import { createServiceClient } from '@/lib/supabase/service'
import { recordUsage } from '@/lib/costs/record'
import type {Review} from './talk-review'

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

// No live course delivery until Kakao review and a separate release.
type LessonKind='vocab'|'homework'|'mock'
type LessonPilot=Pilot & {lesson?:Record<LessonKind|'expires',string>}
export function matchesLesson(p:LessonPilot|undefined,student:string,kind:LessonKind,id:string,phone:string){
  return !!(p?.enabled===true && p.student===student && p.channel===process.env.SOLAPI_KAKAO_PF_ID &&
    p.lesson && id && p.lesson[kind]===id && Date.parse(p.lesson.expires)>Date.now() &&
    p.phones?.student && pilotPhoneMatches(p,'student',phone))
}
async function lessonPilot(student:string){
  if(process.env.VERCEL_ENV!=='production'||process.env.NODE_ENV!=='production'||courseSmsEnabled())return
  const teacher=process.env.COURSE_REVIEW_TEACHER_ID
  if(!teacher)return
  const {data,error}=await createServiceClient().from('course_notice_settings').select('config')
    .match({teacher_id:teacher,scope:'signup-pilot'}).maybeSingle()
  if(!error&&data?.config?.student===student)return data.config as LessonPilot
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
function deliveryConfig(kind: 'vocab' | 'homework' = 'vocab',pilot=false) {
  if(process.env.NODE_ENV==='development'||(!pilot&&process.env.COURSE_ALIMTALK_RELEASE!=='approved')) return null
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SOLAPI_KAKAO_PF_ID: pfId } = process.env
  const templateId = kind === 'vocab' ? process.env.SOLAPI_VOCAB_RETRY_TEMPLATE_ID : process.env.SOLAPI_HOMEWORK_TEMPLATE_ID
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
  const review:Review|undefined=row.data?.config
  const v=review?.latest
  if(!owner.data||!v?.id||v.n<2||v.status!=='APPROVED'||review?.approved?.id!==v.id||
    v.channel!==channel||v.origin!=='https://student.chujihye.com'||v.copy.url!=='#{이동경로}')return
  return v.id
}

export function pendingNoticeLabel(kind: 'vocab' | 'homework') {
  return deliveryConfig(kind) ? '발송 대기' : '보류 · 미발송'
}

type NoticeKey = { test_id: string; student_id: string }
type Recipient = { phone: string; title: string; mistakes: number }

export async function submitCourseAlimtalk(config: { key:string; secret:string; pfId:string; templateId:string }, phone:string, variables:Record<string,string>) {
  if(process.env.NODE_ENV==='development') throw Error('개발환경 실제 발송 보류')
  const from = courseSmsEnabled() ? fallbackSender() : undefined
  if ((courseSmsEnabled() && !from) || !allowedCourseRecipient(phone)) throw Error('발신·수신 번호 확인 필요')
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
      pfId: config.pfId, templateId: config.templateId, disableSms: !courseSmsEnabled(),
      variables,
    } } }),
  })
}

async function sendNotice(key: NoticeKey, config: NonNullable<ReturnType<typeof deliveryConfig>>) {
  const db = createServiceClient()
  const pilot=await lessonPilot(key.student_id)
  if(process.env.VERCEL_ENV==='production'&&(!pilot||pilot.lesson?.vocab!==key.test_id||!pilot.enabled||!(Date.parse(pilot.lesson.expires)>Date.now())))return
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
    if (!allowedCourseRecipient(phone)||(pilot&&!matchesLesson(pilot,key.student_id,'vocab',key.test_id,phone))) status='skipped'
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
  await recordUsage({ provider: 'solapi', feature: '단어 재시험 알림톡 요청', units: 1 })
}

export async function dispatchCourseRetryNotice(testId: string, studentId: string) {
  const config = deliveryConfig('vocab',process.env.VERCEL_ENV==='production')
  if (config) await sendNotice({ test_id: testId, student_id: studentId }, config)
}

export async function dispatchHomeworkNotice(id:string, studentId:string) {
  const db=createServiceClient()
  const pilot=await lessonPilot(studentId)
  if(process.env.VERCEL_ENV==='production'?!pilot:process.env.NODE_ENV==='development'||process.env.COURSE_ALIMTALK_RELEASE!=='approved')return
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
  if(pilot&&(current.data.stage!==0||!phone||!matchesLesson(pilot,studentId,'homework',sheet.week_id,phone)))return
  const claim=await db.from('course_homework_notice').update({status}).eq('id',id).eq('status','pending').select('stage,items').maybeSingle()
  if(claim.error) throw new Error('알림 상태 저장 실패')
  if(!claim.data||!phone||status!=='sending'||!key||!secret||!pfId||!templateId) return
  let result='unknown'
  let messageId=null
  try {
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
  // Only future notices from an explicitly dated rollout can enter the retry job.
  const released=Date.parse(process.env.COURSE_ALIMTALK_START_AT??'')
  // A terminated function might have reached SOLAPI before recording its message ID.
  const interrupted = await db.from('course_vocab_retry_notice').update({ delivery_status: 'unknown', status_updated_at: now.toISOString() })
    .eq('delivery_status','sending').lt('status_updated_at',new Date(now.getTime()-15*60_000).toISOString())
  if (interrupted.error) throw new Error('중단된 알림톡 상태 확인 실패')
  const [pending, accepted] = await Promise.all([
    Number.isFinite(released)?db.from('course_vocab_retry_notice').select('test_id,student_id').eq('delivery_status','pending').gte('created_at',new Date(released).toISOString()).order('created_at').limit(100):{data:[],error:null},
    db.from('course_vocab_retry_notice').select('provider_message_id').eq('delivery_status','accepted').order('status_updated_at').limit(100),
  ])
  if (pending.error || accepted.error) throw new Error('재시험 알림 목록 조회 실패')
  for (let offset = 0; offset < pending.data.length; offset += 5) {
    await Promise.all(pending.data.slice(offset,offset+5).map(key => sendNotice(key,config)))
  }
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

export async function dispatchMockNotice(examId:string,studentId:string,title:string,revision:number,count:number){
  const db=createServiceClient()
  const pilot=await lessonPilot(studentId)
  if(process.env.VERCEL_ENV==='production'?!pilot:process.env.NODE_ENV==='development'||process.env.COURSE_ALIMTALK_RELEASE!=='approved')return
  const {SOLAPI_API_KEY:key,SOLAPI_API_SECRET:secret,SOLAPI_KAKAO_PF_ID:pfId}=process.env
  const templateId=await courseTemplate('mock',studentId,pfId,process.env.SOLAPI_MOCK_RETRY_TEMPLATE_ID)
  const member=await db.from('student').select('phone').eq('id',studentId).maybeSingle()
  if(member.error) throw member.error
  const phone=koreanKakaoMobile(member.data?.phone)
  if(pilot&&(revision!==0||!phone||!matchesLesson(pilot,studentId,'mock',examId,phone)))return
  const match={exam_id:examId,student_id:studentId,retry_count:revision}
  const status=!phone?'no_phone':!allowedCourseRecipient(phone)?'no_config':key&&secret&&pfId&&templateId&&(!courseSmsEnabled()||fallbackSender())?'sending':'no_config'
  const claim=await db.from('course_attempt').update({retry_notice:status}).match(match)
    .is('retry_notice',null).select('exam_id').maybeSingle()
  if(claim.error) throw claim.error
  if(!claim.data||status!=='sending'||!phone||!key||!secret||!pfId||!templateId)return
  let result='unknown',messageId=null
  try{
    const response=await submitCourseAlimtalk({key,secret,pfId,templateId},phone,{
      '#{이동경로}':noticePath('mock',examId).slice(1),
      '#{시험명}':title,'#{오답수}':String(count),'#{재시험차수}':String(revision+1),
    })
    if(response.ok){
      const receipt=await response.json()
      result=await finalStatus(receipt.messageId,solapiDeliveryStatus(receipt.statusCode),key,secret)
      messageId=receipt.messageId??null
    }else if(response.status>=400&&response.status<500&&response.status!==408) result='failed'
  }catch{result='unknown'}
  const saved=await db.from('course_attempt').update({retry_notice:result,retry_message_id:messageId})
    .match(match).eq('retry_notice','sending')
  if(saved.error) throw saved.error
}
