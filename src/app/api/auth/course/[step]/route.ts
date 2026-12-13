import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { cookieOptions, courseToken, hashToken, sessionCookie } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { koreanKakaoMobile, requiresCoursePhone } from '@/lib/course-kakao-phone'

export async function GET(req: NextRequest, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params
  const key = process.env.COURSE_KAKAO_REST_KEY
  const callback = process.env.COURSE_KAKAO_REDIRECT_URI
  if (!key || !callback) return new NextResponse('학생 카카오 로그인이 설정되지 않았습니다.', { status: 503 })
  const jar = await cookies()
  if (step === 'login') {
    const state = courseToken()
    const role = req.nextUrl.searchParams.get('role') === 'assistant' ? 'assistant' : 'student'
    jar.set('course_oauth_state',role + '.' + state,{ ...cookieOptions,maxAge:600 })
    const url = new URL('https://kauth.kakao.com/oauth/authorize')
    url.search = new URLSearchParams({client_id:key,redirect_uri:callback,response_type:'code',state}).toString()
    if (role === 'student' && requiresCoursePhone()) url.searchParams.set('scope', 'phone_number')
    if (req.nextUrl.searchParams.get('switch') === '1') url.searchParams.set('prompt', 'login')
    return NextResponse.redirect(url)
  }
  if (step !== 'callback') return new NextResponse(null,{status:404})
  const [role, state] = (jar.get('course_oauth_state')?.value ?? '').split('.')
  jar.delete('course_oauth_state')
  if (role === 'student' && state && state === req.nextUrl.searchParams.get('state')
    && req.nextUrl.searchParams.get('error') === 'invalid_scope') {
    return NextResponse.redirect(new URL('/course?login=scope', callback))
  }
  const code = req.nextUrl.searchParams.get('code')
  if (!state || state !== req.nextUrl.searchParams.get('state') || !code) return NextResponse.redirect(new URL('/course?login=retry',callback))
  const secret = process.env.COURSE_KAKAO_CLIENT_SECRET
  const result = await fetch('https://kauth.kakao.com/oauth/token',{method:'POST',cache:'no-store',body:new URLSearchParams({grant_type:'authorization_code',client_id:key,redirect_uri:callback,code,...(secret?{client_secret:secret}:{})})})
  if (!result.ok) return NextResponse.redirect(new URL('/course?login=retry',callback))
  const token = await result.json()
  const me = await fetch('https://kapi.kakao.com/v2/user/me',{cache:'no-store',headers:{Authorization:'Bearer '+token.access_token}})
  if (!me.ok) return NextResponse.redirect(new URL('/course?login=retry',callback))
  const { id, kakao_account } = await me.json()
  if (!Number.isSafeInteger(id) || id <= 0) return new NextResponse('카카오 계정 확인 실패',{status:403})
  const value=courseToken()
  // The RPC updates stored phone consent only when p_student_login is true.
  const studentLogin = role === 'student' && requiresCoursePhone()
  const phone = studentLogin ? koreanKakaoMobile(kakao_account?.phone_number) : null
  const { error } = await createServiceClient().rpc('save_course_kakao_login', {
    p_token_hash: hashToken(value), p_kakao_id: String(id), p_student_login: studentLogin, p_phone: phone,
  })
  if (error?.code === 'PGRST202') return new NextResponse('학생 가입 설정을 준비 중입니다. 담당 강사에게 문의해 주세요.',{status:503})
  if(error) return new NextResponse('학생 로그인 저장 실패',{status:503})
  jar.set(sessionCookie,value,{...cookieOptions,maxAge:7*86400})
  return NextResponse.redirect(new URL(studentLogin && !phone ? '/course?login=phone' : '/course',callback))
}
