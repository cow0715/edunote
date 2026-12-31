import 'server-only'
import {canRemind} from './notification-policy'
import {signupReceipts} from './signup-history'
import { hashToken } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { directPortalEnabled } from '@/lib/direct-portal'
import { courseSmsEnabled } from './course-channel-policy'
import { koreanKakaoMobile } from './course-kakao-phone'
import { submitCourseAlimtalk, solapiDeliveryStatus } from './course-retry-delivery'
import { deliverOnce } from './signup-dispatch'
import type { InviteRole } from './notice-center'
import {deliveryVersion} from './talk-application'
import type { Review } from './talk-review'

const labels = { student: '학생', mother: '어머니', father: '아버지' }

function configuration() {
  if (!directPortalEnabled || process.env.VERCEL_ENV !== 'production' || process.env.NODE_ENV !== 'production' ||
      process.env.COURSE_SIGNUP_ALIMTALK_RELEASE !== 'approved' || courseSmsEnabled()) return
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SOLAPI_KAKAO_PF_ID: pfId, COURSE_REVIEW_TEACHER_ID: teacher } = process.env
  if (key && secret && pfId && teacher) return { key, secret, pfId, teacher }
}

// Only called after a successful class QR transaction, never by the manual invite action.
export async function notifyQrStudent(student:string, classId:string, phone:string, kakaoId:string) {
  return dispatchSignup(student,classId,['student'],{}, {phone,kakaoId})
}

export async function classSignupDelivery(student:string,classId:string,roles:InviteRole[],options:{preview?:boolean;retryFailed?:boolean;expectedPhone?:string;reminder?:boolean;proof?:string}={}) {
  return dispatchSignup(student,classId,roles,options)
}

async function dispatchSignup(student: string, classId: string, roles: InviteRole[], options: { preview?: boolean; retryFailed?: boolean; expectedPhone?: string; reminder?:boolean; proof?:string }, qr?: {phone:string;kakaoId:string}) {
  const config = configuration()
  if (!config) return null
  const db = createServiceClient()
  const [roster, enrollment, studentLink, guardians, settings] = await Promise.all([
    db.from('student').select('phone,mother_phone,father_phone').eq('id', student).eq('teacher_id', config.teacher).maybeSingle(),
    db.from('class_student').select('class!inner(teacher_id,archived_at,end_date)').eq('class_id', classId).eq('student_id', student)
      .is('left_at', null).lte('joined_at', new Date().toISOString()).eq('class.teacher_id', config.teacher).is('class.archived_at', null).maybeSingle(),
    db.from('course_membership').select('kakao_id').eq('student_id', student).maybeSingle(),
    db.from('course_contact_link').select('relation,roster_phone').eq('student_id', student).in('relation', ['mother', 'father']),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id', config.teacher).in('scope', ['review:invite', 'review:guardian','dispatch:invite','dispatch:guardian']),
  ])
  if ([roster, enrollment, studentLink, guardians, settings].some(result => result.error)) throw new Error('가입 안내 정보를 확인하지 못했어요.')
  if (!roster.data || !enrollment.data) return null
  const activeClass=Array.isArray(enrollment.data.class)?enrollment.data.class[0]:enrollment.data.class
  if(activeClass?.end_date&&activeClass.end_date<new Date(Date.now()+9*3600000).toISOString().slice(0,10))return null
  const reviews = new Map(settings.data?.map(row => [row.scope, row.config as Review]))
  const studentVersion=deliveryVersion('invite',reviews.get('review:invite'),config.pfId)
  const guardianVersion=deliveryVersion('guardian',reviews.get('review:guardian'),config.pfId)
  const invitation = {
    student: studentVersion?.copy.content ?? '',
    parent: guardianVersion?.copy.content ?? '',
  }
  const choices = roles.map(role => {
    const phone = koreanKakaoMobile(role === 'student' ? roster.data!.phone : roster.data![role === 'mother' ? 'mother_phone' : 'father_phone'])
    const connected = role === 'student' ? Boolean(studentLink.data?.kakao_id) :
      Boolean(phone && guardians.data?.some(link => link.roster_phone === phone))
    const version = role==='student'?studentVersion:guardianVersion
    const paused=settings.data?.some(row=>row.scope===(role==='student'?'dispatch:invite':'dispatch:guardian')&&row.config?.paused===true)
    return { role, phone: role!=='student' && (phone===koreanKakaoMobile(roster.data!.phone)||role==='father'&&phone===koreanKakaoMobile(roster.data!.mother_phone)) ? null : phone, connected, paused, waitingForStudent: role !== 'student' && !studentLink.data?.kakao_id, templateId: paused ? undefined : version?.id }
  })
  const eligible = choices.filter(item => item.phone && (!options.expectedPhone || options.expectedPhone===item.phone) && !item.waitingForStudent && item.templateId && (
    qr ? item.role === 'student' && item.connected && item.phone === qr.phone &&
      String(studentLink.data?.kakao_id) === qr.kakaoId &&
      invitation.student.includes('수강 등록이 완료되었습니다')
    : !item.connected
  ))
  const eligibleRoles = eligible.map(item => item.role)
  const proof=hashToken(JSON.stringify([student,classId,eligible.map(i=>[i.phone,i.role,i.templateId])]))
  if(options.proof&&options.proof!==proof)return null
  if (options.preview) {
    const waiting = choices.some(item => item.waitingForStudent)
    return { invitation, proof, recipient:eligible.length===1?hashToken(config.secret+':'+eligible[0].phone):undefined, masked:eligible.length===1?eligible[0].phone?.slice(-4):undefined, eligibleRoles, ready: eligible.length > 0, note: choices.every(item=>item.paused) ? '알림 관리에서 가입 안내 발송이 중지되어 있어요.' : waiting
      ? '학생이 가입하면 미가입 보호자에게 자동으로 안내합니다.'
      : eligible.length ? '승인 완료 · 발송 가능한 번호로만 전송' : '연락처, 가입 상태와 승인 템플릿을 확인해 주세요.' }
  }

  const results: string[] = []
  for (const { role, phone, templateId } of eligible) {
    if (!phone || !templateId) continue
    // A registration sends each guardian's approved notice once per recorded number.
    // A corrected number has a new delivery key. Timeouts remain unknown to avoid double sends.
    const prefix = 'signup-v1:' + role
    const suffix = qr ? '' : ':' + hashToken(student + ':' + phone).slice(0, 16)
    const priorKeys = role === 'student' ? [prefix] : [prefix, 'signup-v1:' + (role==='mother'?'father':'mother') + suffix]
    const { data: prior, error: historyError } = await db.from('course_notice_hold').select('event_key')
      .eq('student_id', student).eq('kind', 'invite').in('event_key', priorKeys).limit(1)
    if (historyError) throw historyError
    if (prior?.length) {
      results.push(labels[role] + ' 기존 이력 있음')
      continue
    }
    if(options.reminder){
      if(role==='student'||qr||roles.length!==1)return null
      const original=await db.from('course_notice_hold').select('student_id,event_key,detail')
        .match({student_id:student,kind:'invite',event_key:prefix+suffix}).maybeSingle()
      if(original.error||!original.data)return null
      const receipt=(await signupReceipts([original.data],config.teacher,true)).get(original.data)
      if(!receipt||!canRemind(receipt.status,receipt.deliveredAt,Date.now()))return null
    }
    const key = { student_id: student, kind: 'invite', event_key: options.reminder?prefix+suffix+':reminder':qr ? 'signup-v1:student:qr-complete' : prefix + suffix }
    const match = { ...key, class_id: classId }
    const detail = qr ? '학생 · QR 등록 완료' : labels[role] + (options.reminder?' · 재안내':' · 가입 안내')
    const result = await deliverOnce(async () => {
      const claim = await db.from('course_notice_hold').insert({ ...match, detail: 'unknown|' + detail })
      if (!claim.error) return true
      if (claim.error.code !== '23505') throw claim.error
      if (options.reminder||!options.retryFailed) return false
      const retry = await db.from('course_notice_hold').update({ detail: 'unknown|' + detail, class_id: classId })
        .match(key).like('detail', 'failed|%').select('id').maybeSingle()
      if (retry.error) throw retry.error
      return Boolean(retry.data)
    }, () => submitCourseAlimtalk({ ...config, templateId }, phone, {}), solapiDeliveryStatus, async (status, id) => {
      const saved = await db.from('course_notice_hold').update({ detail: status + '|' + detail + (id ? ' · ' + id : '') }).match(match)
      if (saved.error) throw saved.error
    })
    const status = { accepted: '접수 완료', delivered: '전달 완료', failed: '접수 실패', unknown: 'SOLAPI 확인 필요', duplicate: '기존 이력 있음' }
    results.push(labels[role] + ' ' + status[result])
  }
  return { invitation, eligibleRoles, ready: eligible.length>0, note: results.join(' · ') || '발송 대상과 승인 템플릿을 확인해 주세요.' }
}
