import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { cookieOptions, courseToken, hashToken, sessionCookie } from '@/lib/course-access'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import { parentCookie, parentLifetime } from '@/lib/parent-session'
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
  if (linking && !phone) return back('phone')

  const value = courseToken()
  const { data, error } = await createServiceClient().rpc('portal_direct_login', {
    p_role: role, p_kakao: String(kakaoId), p_session: hashToken(value), p_phone: phone,
  })
  if (error) return back('retry')
  if(role==='student'&&backPath.startsWith('/join/class?qr=')&&(data==='mismatch'||data==='consent')){
    return NextResponse.redirect(new URL(backPath+'&register=1',callback))
  }
  if (data === 'consent' && !linking) return back('connect')
  if (data !== 'linked') return back('mismatch')
  const ttl = role === 'parent' ? parentLifetime : 7 * 86400
  const jar = await cookies()
  jar.set(role === 'parent' ? parentCookie : sessionCookie, value, { ...cookieOptions, maxAge: ttl })
  const home = new URL(backPath, callback)
  if (notice) home.searchParams.set('notice', notice)
  return NextResponse.redirect(home)
}
