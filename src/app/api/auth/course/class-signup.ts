import { signupOutcome, studentLifetime } from '@/lib/services/course-identity'
import {runLessonNotices} from '@/lib/lesson-notices'
import {registerAndScan} from '@/lib/services/course-roster'
import { cookies } from 'next/headers'
import { notifyQrStudent } from '@/lib/course-signup-alimtalk'
import { after, NextResponse } from 'next/server'
import { createServiceClient } from '@/lib/supabase/service'
import { cookieOptions, courseToken, hashToken, sessionCookie } from '@/lib/course-access'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { processArrival } from '@/lib/course-qr-arrival'
import { saveArrival } from '@/lib/course-qr-receipt'
import { classSignupDraft, classSignupCookie, classSignupPath, classSignupToken } from '@/lib/course-class-signup'

export async function finishClassSignup(draft: string, kakaoId: number, rawPhone: unknown, callback: string) {
  const phone = koreanKakaoMobile(rawPhone)
  const back = (reason: string) => NextResponse.redirect(new URL(classSignupPath+'?error='+reason, callback))
  if (!phone) return back('phone')
  const jar = await cookies()
  if (!classSignupToken.test(draft) || jar.get(classSignupCookie)?.value !== draft) return back('retry')
  const qr=(await classSignupDraft())?.qr_token
  if (!qr) return back('retry')
  const value = courseToken()
  const {data:code,error}=await createServiceClient().from('course_class_qr').select('class_id').eq('token',qr).single()
  if(error||!code)return back('retry')
  const data=await registerAndScan(code.class_id,qr,{
    draft:hashToken(draft),kakao:String(kakaoId),phone,session:hashToken(value),
  }).catch(()=>null)
  const outcome = signupOutcome(data?.status)
  if (data?.status !== 'linked' && data?.status !== 'existing') return back(outcome)
  jar.delete(classSignupCookie)
  jar.set(sessionCookie, value, { ...cookieOptions, maxAge: studentLifetime })
  await saveArrival(qr, value, processArrival(data.attendance))
  if (outcome === 'attendance') {
    return NextResponse.redirect(new URL(classSignupPath+'?qr='+qr+'&checked=1', callback))
  }
  after(async () => {
    try {
      const result = await notifyQrStudent(data.student, data.class, phone, String(kakaoId))
      if (!result?.ready) console.warn('QR student notice unavailable')
    } catch {
      console.error('QR student notice dispatch failed')
    }
  })
  after(async()=>runLessonNotices(String(kakaoId)).catch(()=>console.error('Guardian notice unavailable')))
  return NextResponse.redirect(new URL(classSignupPath+'?done='+encodeURIComponent(data.class)+'&qr='+qr, callback))
}
