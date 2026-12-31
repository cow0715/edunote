import { portalDecision, studentLifetime } from '@/lib/services/course-identity'
import {runLessonNotices} from '@/lib/lesson-notices'
import { after, NextResponse } from 'next/server'
import { loginAndScan } from '@/lib/services/course-roster'
import { cookies } from 'next/headers'
import { cookieOptions, courseToken, hashToken, sessionCookie } from '@/lib/course-access'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { parentCookie, parentLifetime } from '@/lib/parent-session'
import { processArrival } from '@/lib/course-qr-arrival'
import { saveArrival } from '@/lib/course-qr-receipt'
import { createServiceClient } from '@/lib/supabase/service'

export async function finishDirectPortal(
  role: 'student' | 'parent', kakaoId: number, linking: boolean, rawPhone: unknown,
  callback: string, backPath: string, notice?: string,
) {
  const phone = linking ? koreanKakaoMobile(rawPhone) : null
  const back = (reason: string) => {
    const path = new URL('/login', callback)
    path.searchParams.set('login', reason)
    if (backPath !== '/') path.searchParams.set('returnTo', backPath)
    if (notice) path.searchParams.set('notice', notice)
    return NextResponse.redirect(path)
  }
  const qr = role === 'student' ? /^\/join\/class\?qr=([A-Za-z0-9_-]{32})$/.exec(backPath)?.[1] : undefined
  const reconnect = (reason: string) => NextResponse.redirect(new URL(backPath+'&connect='+reason, callback))
  if (linking && !phone) return qr ? reconnect('phone') : back('phone')

  const value = courseToken()
  const db = createServiceClient()
  const kakao = String(kakaoId)
  const session = hashToken(value)
  let status: string
  let attendance: Parameters<typeof processArrival>[0] | undefined
  if (qr) {
    const code = await db.from('course_class_qr').select('class_id').eq('token', qr).single()
    if (code.error || !code.data) return back('retry')
    const result = await loginAndScan(code.data.class_id, qr, { kakao, session, phone }).catch(() => null)
    if (!result) return back('retry')
    status = result.status
    attendance = result.attendance
  } else {
    const { data, error } = await db.rpc('portal_direct_login', { p_kakao: kakao, p_session: session, p_phone: phone, p_role: role })
    if (error) return back('retry')
    status = data
  }
  // An unlinked roster student can connect even when the class has stopped admitting new students.
  const decision = portalDecision(role, !!qr, linking, status)
  if (decision === 'qr-connect') return reconnect('1')
  if (decision === 'qr-mismatch') return reconnect('mismatch')
  if (decision !== 'linked') return back(decision)
  if (qr) {
    if (!attendance) return back('retry')
    await saveArrival(qr, value, processArrival(attendance))
  }
  if(role==='student'&&linking)after(async()=>runLessonNotices(String(kakaoId)).catch(()=>console.error('Guardian notice unavailable')))
  const ttl = role === 'parent' ? parentLifetime : studentLifetime
  const jar = await cookies()
  jar.set(role === 'parent' ? parentCookie : sessionCookie, value, { ...cookieOptions, maxAge: ttl })
  const home = new URL(backPath, callback)
  if (qr) home.searchParams.set('checked', '1')
  if (notice) home.searchParams.set('notice', notice)
  return NextResponse.redirect(home)
}
