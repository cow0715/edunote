import 'server-only'
import { hashToken } from '@/lib/course-access'
import { after } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { directPortalEnabled } from '@/lib/direct-portal'
import { courseSmsEnabled } from './course-channel-policy'
import { koreanKakaoMobile } from './course-kakao-phone'
import { submitCourseAlimtalk, solapiDeliveryStatus } from './course-retry-delivery'
import { deliverOnce } from './signup-pilot'
import type { InviteRole } from './notice-center'
import type { Review } from './talk-review'

const labels = { student: '학생', mother: '어머니', father: '아버지' }

function configuration() {
  if (!directPortalEnabled || process.env.VERCEL_ENV !== 'production' || process.env.NODE_ENV !== 'production' ||
      process.env.COURSE_SIGNUP_ALIMTALK_RELEASE !== 'approved' || courseSmsEnabled()) return
  const { SOLAPI_API_KEY: key, SOLAPI_API_SECRET: secret, SOLAPI_KAKAO_PF_ID: pfId, COURSE_REVIEW_TEACHER_ID: teacher } = process.env
  if (key && secret && pfId && teacher) return { key, secret, pfId, teacher }
}

export async function classSignupDelivery(student: string, classId: string, roles: InviteRole[], options: { preview?: boolean; retryFailed?: boolean } = {}) {
  const config = configuration()
  if (!config) return null
  const db = createServiceClient()
  const [roster, enrollment, studentLink, guardians, settings] = await Promise.all([
    db.from('student').select('phone,mother_phone,father_phone').eq('id', student).eq('teacher_id', config.teacher).maybeSingle(),
    db.from('class_student').select('class!inner(teacher_id,archived_at)').eq('class_id', classId).eq('student_id', student)
      .is('left_at', null).lte('joined_at', new Date().toISOString()).eq('class.teacher_id', config.teacher).is('class.archived_at', null).maybeSingle(),
    db.from('course_membership').select('kakao_id').eq('student_id', student).maybeSingle(),
    db.from('course_contact_link').select('relation,roster_phone').eq('student_id', student).in('relation', ['mother', 'father']),
    db.from('course_notice_settings').select('scope,config').eq('teacher_id', config.teacher).in('scope', ['review:invite', 'review:guardian']),
  ])
  if ([roster, enrollment, studentLink, guardians, settings].some(result => result.error)) throw new Error('가입 안내 정보를 확인하지 못했어요.')
  if (!roster.data || !enrollment.data) return null
  const reviews = new Map(settings.data?.map(row => [row.scope, row.config as Review]))
  const invitation = {
    student: reviews.get('review:invite')?.latest?.copy.content ?? '',
    parent: reviews.get('review:guardian')?.latest?.copy.content ?? '',
  }
  const choices = roles.map(role => {
    const phone = koreanKakaoMobile(role === 'student' ? roster.data!.phone : roster.data![role === 'mother' ? 'mother_phone' : 'father_phone'])
    const connected = role === 'student' ? Boolean(studentLink.data?.kakao_id) :
      Boolean(phone && guardians.data?.some(link => link.relation === role && link.roster_phone === phone))
    const review = reviews.get(role === 'student' ? 'review:invite' : 'review:guardian')
    const version = review?.latest
    const origin = role === 'student' ? 'https://student.chujihye.com' : 'https://parent.chujihye.com'
    const approved = version?.status === 'APPROVED' && review?.approved?.id === version.id &&
      version.channel === config.pfId && version.origin === origin && version.copy.url === origin + '/login' &&
      version.copy.format === 'plain' && !version.copy.content.includes('#{')
    return { role, phone, connected, waitingForStudent: role !== 'student' && !studentLink.data?.kakao_id, templateId: approved ? version?.id : undefined }
  })
  const eligible = choices.filter(item => item.phone && !item.connected && !item.waitingForStudent && item.templateId)
  const eligibleRoles = eligible.map(item => item.role)
  if (options.preview) {
    const waiting = choices.some(item => item.waitingForStudent)
    return { invitation, eligibleRoles, ready: eligible.length > 0, note: waiting
      ? '보호자 안내는 학생이 가입한 뒤에 보내요.'
      : eligible.length ? '승인 완료 · 발송 가능한 번호로만 전송' : '연락처, 가입 상태와 승인 템플릿을 확인해 주세요.' }
  }

  const results: string[] = []
  for (const { role, phone, templateId } of eligible) {
    if (!phone || !templateId) continue
    // A registration sends each guardian's approved notice once per recorded number.
    // A corrected number has a new delivery key. Timeouts remain unknown to avoid double sends.
    const prefix = 'signup-v1:' + role
    const { data: prior, error: historyError } = await db.from('course_notice_hold').select('event_key')
      .eq('student_id', student).eq('kind', 'invite').eq('event_key', prefix).limit(1)
    if (historyError) throw historyError
    if (prior?.length) {
      results.push(labels[role] + ' 기존 이력 있음')
      continue
    }
    const key = { student_id: student, kind: 'invite', event_key: prefix + ':' + hashToken(student + ':' + phone).slice(0, 16) }
    const match = { ...key, class_id: classId }
    const detail = labels[role] + ' · 가입 안내'
    const result = await deliverOnce(async () => {
      const claim = await db.from('course_notice_hold').insert({ ...match, detail: 'unknown|' + detail })
      if (!claim.error) return true
      if (claim.error.code !== '23505') throw claim.error
      if (!options.retryFailed) return false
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
  return { invitation, eligibleRoles, ready: true, note: results.join(' · ') || '발송 대상과 승인 템플릿을 확인해 주세요.' }
}

export function notifyGuardianSignup({ student, classId, kakao }: { student?: string; classId?: string; kakao?: string }) {
  if (!configuration()) return
  after(async () => {
    try {
      const db = createServiceClient()
      if (!student && kakao) {
        const member = await db.from('course_membership').select('student_id').eq('kakao_id', kakao).not('student_id', 'is', null).maybeSingle()
        if (member.error) throw member.error
        student = member.data?.student_id
      }
      if (!student) return
      if (!classId) {
        const enrollment = await db.from('class_student').select('class_id,class!inner(archived_at)')
          .eq('student_id', student).is('left_at', null).lte('joined_at', new Date().toISOString())
          .is('class.archived_at', null).order('joined_at', { ascending: false }).limit(1).maybeSingle()
        if (enrollment.error) throw enrollment.error
        classId = enrollment.data?.class_id
      }
      if (classId) await classSignupDelivery(student, classId, ['mother', 'father'])
    } catch {
      console.error('[course] 학부모 가입 안내 처리 실패')
    }
  })
}
