import { startAsk, finishAsk } from '../ask-oauth'
import {readNotice,withNotice} from '@/lib/notice-links'
import { parentLifetime, parentCookie } from '@/lib/parent-session'
import { resolveShareToken, canViewShareByStudentId } from '@/lib/share-access'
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
  const query=req.nextUrl.searchParams
  if(step==='login'&&(query.has('intent')||query.has('view')))return startAsk(req,key,callback)
  if(step==='callback'){
    if(query.getAll('state').some(value=>value.startsWith('ask.')))return finishAsk(req,key,callback)
    if(query.has('intent')||query.has('view')||query.getAll('state').length!==1||
      query.getAll('code').length>1||query.getAll('error').length>1||(query.has('code')&&query.has('error'))){
      return NextResponse.redirect(new URL('/course?login=retry',callback))
    }
  }
  const jar = await cookies()
  if (step === 'login') {
    const state = courseToken()
    const share=req.nextUrl.searchParams.get('share')??''
    const parent=req.nextUrl.searchParams.get('role')==='parent'
    if(parent&&!/^[a-f0-9-]{36}$/i.test(share)) return new NextResponse('잘못된 공유 링크입니다.',{status:400})
    const role = parent?'parent':req.nextUrl.searchParams.get('role') === 'assistant' ? 'assistant' : 'student'
    const invite=req.nextUrl.searchParams.get('invite')??''
    const join=role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(invite)
    const who=req.nextUrl.searchParams.get('guardian')
    const guardian=who==='mother'||who==='father'?who:'parent'
    const destination=role==='assistant'?'':readNotice(req.nextUrl.searchParams.get('notice'))?.value
    const stateValue=role + '.' + state+(parent?'.'+share+'.'+guardian:join?'.'+invite:'')
    jar.set('course_oauth_state',stateValue+(destination?'|'+destination:''),{ ...cookieOptions,maxAge:600 })
    const url = new URL('https://kauth.kakao.com/oauth/authorize')
    url.search = new URLSearchParams({client_id:key,redirect_uri:callback,response_type:'code',state}).toString()
    if (parent || join || (role === 'student' && requiresCoursePhone())) url.searchParams.set('scope', 'phone_number')
    if (req.nextUrl.searchParams.get('switch') === '1') url.searchParams.set('prompt', 'login')
    return NextResponse.redirect(url)
  }
  if (step !== 'callback') return new NextResponse(null,{status:404})
  const [saved,destination]=(jar.get('course_oauth_state')?.value??'').split('|')
  const [role,state,share,guardian]=saved.split('.')
  const resume=(path:string)=>withNotice(path,destination)
  if (!state || state !== query.get('state') || !['student','parent','assistant'].includes(role)) {
    return NextResponse.redirect(new URL('/course?login=retry',callback))
  }
  jar.delete('course_oauth_state')
  if (role === 'student' && query.get('error') === 'invalid_scope') {
    return NextResponse.redirect(new URL(resume('/course?login=scope'), callback))
  }
  const parent=role==='parent'&&/^[a-f0-9-]{36}$/i.test(share??'')
  const retry=parent?'/share/'+share+'?login=retry':'/course?login=retry'
  const code = req.nextUrl.searchParams.get('code')
  if (!code) return NextResponse.redirect(new URL(resume(retry),callback))
  const secret = process.env.COURSE_KAKAO_CLIENT_SECRET
  const result = await fetch('https://kauth.kakao.com/oauth/token',{method:'POST',cache:'no-store',body:new URLSearchParams({grant_type:'authorization_code',client_id:key,redirect_uri:callback,code,...(secret?{client_secret:secret}:{})})})
  if (!result.ok) return NextResponse.redirect(new URL(resume(retry),callback))
  const token = await result.json()
  const me = await fetch('https://kapi.kakao.com/v2/user/me',{cache:'no-store',headers:{Authorization:'Bearer '+token.access_token}})
  if (!me.ok) return NextResponse.redirect(new URL(resume(retry),callback))
  const { id, kakao_account } = await me.json()
  if (!Number.isSafeInteger(id) || id <= 0) return new NextResponse('카카오 계정 확인 실패',{status:403})
  if(role==='parent'){
    if(!parent)return new NextResponse(null,{status:400})
    const phone=koreanKakaoMobile(kakao_account?.phone_number)
    const back=(reason:string)=>NextResponse.redirect(new URL(resume('/share/'+share+reason),callback))
    if(!phone)return back('?login=phone')
    const db=createServiceClient()
    const found=await resolveShareToken<{id:string;mother_phone:string|null;father_phone:string|null}>(db,share,'id,mother_phone,father_phone')
    if(found.status!=='ok'||!await canViewShareByStudentId(db,found.student.id))return back('?login=mismatch')
    const value=courseToken(),challenge=courseToken()
    const link=await db.rpc('course_contact_step',{p_op:'start',p_token:hashToken(challenge),
      p_relation:guardian==='mother'||guardian==='father'?guardian:'parent',p_student:found.student.id,
      p_kakao:String(id),p_phone:phone,p_share:share,p_guardian:hashToken(value)})
    if(link.error)return back('?login=retry')
    if(link.data?.status==='challenge'){
      jar.set('course_verify',challenge,{...cookieOptions,maxAge:900})
      return NextResponse.redirect(new URL(resume('/course/verify'),callback))
    }
    if(link.data?.status!=='linked')return back(link.data?.status==='choose'?'?login=choose':'?login=mismatch')
    jar.set(parentCookie,value,{...cookieOptions,maxAge:parentLifetime})
    return back('')
  }
  const value=courseToken()
  // The RPC updates stored phone consent only when p_student_login is true.
  const join=role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(share??'')
  const studentLogin = role === 'student' && (join||requiresCoursePhone())
  const phone = studentLogin ? koreanKakaoMobile(kakao_account?.phone_number) : null
  const { error } = await createServiceClient().rpc('save_course_kakao_login', {
    p_token_hash: hashToken(value), p_kakao_id: String(id), p_student_login: studentLogin, p_phone: phone,
  })
  if (error?.code === 'PGRST202') return new NextResponse('학생 가입 설정을 준비 중입니다. 담당 강사에게 문의해 주세요.',{status:503})
  if(error) return new NextResponse('학생 로그인 저장 실패',{status:503})
  jar.set(sessionCookie,value,{...cookieOptions,maxAge:7*86400})
  if(join&&phone){
    const result=await createServiceClient().rpc('claim_student_phone_invite',{p_session:hashToken(value),p_invite:'phone:'+hashToken(share)})
    if(!result.error&&result.data==='mismatch'){
      const challenge=courseToken()
      const verification=await createServiceClient().rpc('course_contact_step',{p_op:'start',p_token:hashToken(challenge),
        p_relation:'student',p_session:hashToken(value),p_invite:'phone:'+hashToken(share)})
      if(!verification.error&&verification.data?.status==='challenge'){
        jar.set('course_verify',challenge,{...cookieOptions,maxAge:900})
        return NextResponse.redirect(new URL(resume('/course/verify'),callback))
      }
    }
    if(result.error||result.data!=='linked')return NextResponse.redirect(new URL('/course?login=invite',callback))
  }
  return NextResponse.redirect(new URL(resume(studentLogin && !phone ? '/course?login=phone' : '/course'),callback))
}
