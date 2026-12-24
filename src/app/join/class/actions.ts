'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { courseToken, cookieOptions, hashToken } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { kakaoLogin, siteFor } from '@/lib/portal-urls'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { classSignupCookie, classSignupInfo } from '@/lib/course-class-signup'

export async function startClassSignup(_: string, form: FormData) {
  const origin = (await headers()).get('origin') ?? ''
  if (siteFor(origin) !== 'student') return '학생 가입 화면을 다시 열어 주세요.'
  const value = (key: string) => String(form.get(key) ?? '').trim()
  const qr = value('qr')
  const name = value('name')
  const school = value('school')
  const relation = value('relation')
  const phone = koreanKakaoMobile(value('phone'))
  if (!name || name.length > 60 || !school || school.length > 80 || !phone || !['mother', 'father'].includes(relation)) {
    return '이름, 학교와 학부모 전화번호를 확인해 주세요.'
  }
  const now = new Date()
  const db = createServiceClient()
  try {
    if (!await classSignupInfo(qr)) return '가입 QR이 만료됐어요. 선생님께 새 QR을 요청해 주세요.'
    const token = courseToken()
    const { error } = await db.from('course_class_qr_draft').insert({
      token_hash: hashToken(token), qr_token: qr, name, school, guardian_phone: phone, relation,
      expires_at: new Date(now.getTime() + 20 * 60_000).toISOString(),
    })
    if (error) throw error
    const jar = await cookies()
    jar.set(classSignupCookie, token, { ...cookieOptions, maxAge: 1200 })
  } catch {
    return '가입 정보를 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
  }
  redirect(kakaoLogin + '?classSignup=1')
}
