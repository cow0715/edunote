import {directPortalEnabled} from '@/lib/direct-portal'
import {finishDirectPortal} from '../direct-portal'
import {courseSmsEnabled} from '@/lib/course-channel-policy'
import { requestOrigin, allowsLegacyOAuth, acceptsRole, allowedReturn, kakaoCallback, reportChoice, siteFor } from '@/lib/portal-urls'
import { portalCallback } from '@/lib/portal-host'
import { finishStaff } from '../staff-oauth'
import { startAsk, finishAsk } from '../ask-oauth'
import {readNotice,withNotice} from '@/lib/notice-links'
import { parentLifetime, parentCookie } from '@/lib/parent-session'
import { resolveShareToken, canViewShareByStudentId } from '@/lib/share-access'
import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { cookieOptions, courseToken, hashToken, sessionCookie } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'

export async function GET(req: NextRequest, { params }: { params: Promise<{ step: string }> }) {
  const { step } = await params
  const key = process.env.COURSE_KAKAO_REST_KEY
  const origin=requestOrigin(req)
  const site=siteFor(origin)
  const canonical=req.nextUrl.pathname.startsWith('/api/auth/kakao/')
  const fallback=process.env.COURSE_KAKAO_REDIRECT_URI
  if(!site && !allowsLegacyOAuth())return new NextResponse(null,{status:400})
  if(!site && (canonical||process.env.EDUNOTE_DOMAIN) && (!fallback||!URL.canParse(fallback)||new URL(fallback).origin!==origin))return new NextResponse(null,{status:400})
  const callback = site ? origin+(canonical||step==='login'?kakaoCallback:'/api/auth/course/callback') : portalCallback(origin,fallback)
  if (!key || !callback) return new NextResponse('학생 카카오 로그인이 설정되지 않았습니다.', { status: 503 })
  const query=req.nextUrl.searchParams
  const loginRetry=site?'/login?login=retry':'/course?login=retry'
  const reject=()=>new NextResponse('로그인 주소와 계정 종류를 확인해 주세요.',{status:400})
  const allowPhoneLink = process.env.VERCEL_ENV !== 'production' || process.env.COURSE_KAKAO_PHONE_RELEASE === 'approved'
  const phoneLinkUnavailable = () => new NextResponse('카카오 계정 연결은 준비 중입니다. 이미 연결한 계정은 로그인할 수 있어요.', {status:503, headers:{'Cache-Control':'no-store'}})
  if(step==='login'&&(query.has('intent')||query.has('view')))return acceptsRole(site,'ask')?startAsk(req,key,callback):reject()
  if(step==='callback'){
    if(query.getAll('state').some(value=>value.startsWith('ask.')))return acceptsRole(site,'ask')?finishAsk(req,key,callback):reject()
    if(query.has('intent')||query.has('view')||query.getAll('state').length!==1||
      query.getAll('code').length>1||query.getAll('error').length>1||(query.has('code')&&query.has('error'))){
      return NextResponse.redirect(new URL(loginRetry,callback))
    }
  }
  const jar = await cookies()
  if (step === 'login') {
    const state = courseToken()
    const share=req.nextUrl.searchParams.get('share')??''
    const direct=directPortalEnabled&&(site==='student'||site==='parent')
    const parent=direct?site==='parent':query.get('role')==='parent'
    if(parent&&!direct&&!/^[a-f0-9-]{36}$/i.test(share)) return new NextResponse('잘못된 공유 링크입니다.',{status:400})
    const role = parent?'parent':req.nextUrl.searchParams.get('role') === 'assistant' ? 'assistant' : 'student'
    if(!acceptsRole(site,role)||query.getAll('role').length>1)return reject()
    const assistantLink=query.get('assistantInvite')
    if(query.has('assistantInvite')&&(role!=='assistant'||query.getAll('assistantInvite').length!==1||
      !/^[a-zA-Z0-9_-]{32}$/.test(assistantLink??'')))return reject()
    const returnPath=allowedReturn(site,query.get('returnTo'))
    const retryJoin=role==='student'&&query.get('retryJoin')==='1'
    const invite=retryJoin?jar.get('course_join_retry')?.value??'':query.get('invite')??''
    if(retryJoin&&!/^[a-zA-Z0-9_-]{32}$/.test(invite))return NextResponse.redirect(new URL('/course?login=phone',callback))
    const join=role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(invite)
    const who=req.nextUrl.searchParams.get('guardian')
    const guardian=who==='mother'||who==='father'?who:query.get('connect')==='1'?'parent':'resume'
    const destination=role==='assistant'?'':readNotice(req.nextUrl.searchParams.get('notice'))?.value
    const directLink=direct&&query.get('connect')==='1'
    const requestPhone = Boolean(assistantLink || (direct ? directLink : (parent && guardian !== 'resume') || join))
    if (requestPhone && !allowPhoneLink) return phoneLinkUnavailable()
    // Only the digest is held in the HTTP-only state cookie. Kakao receives a random state.
    const stateValue=assistantLink?'assistant.'+state+'.'+hashToken(assistantLink)+'.invite':direct?role+'.'+state+'..'+(directLink?'direct-link':'direct'):role + '.' + state+(parent?'.'+share+'.'+guardian:join?'.'+invite:'')
    jar.set('course_oauth_state',stateValue+(destination?'|'+destination:returnPath?'||'+returnPath:''),{ ...cookieOptions,maxAge:600 })
    const url = new URL('https://kauth.kakao.com/oauth/authorize')
    url.search = new URLSearchParams({client_id:key,redirect_uri:callback,response_type:'code',state}).toString()
    if (requestPhone) url.searchParams.set('scope', 'phone_number')
    if (req.nextUrl.searchParams.get('switch') === '1') url.searchParams.set('prompt', 'login')
    const response=NextResponse.redirect(url)
    if(assistantLink)response.headers.set('Referrer-Policy','no-referrer')
    return response
  }
  if (step !== 'callback') return new NextResponse(null,{status:404})
  const [saved,destination,requested]=(jar.get('course_oauth_state')?.value??'').split('|')
  const [role,state,share,guardian]=saved.split('.')
  const staff=role==='link'||role==='staff'
  if(staff && (site?site!=='admin':!fallback||!URL.canParse(fallback)||new URL(fallback).origin!==origin))return reject()
  if(role&&!staff&&!acceptsRole(site,role))return reject()
  const backPath=allowedReturn(site,requested)??'/'
  const resume=(path:string)=>withNotice(path,destination)
  if (!state || state !== query.get('state') || (!staff&&!['student','parent','assistant'].includes(role))) {
    return NextResponse.redirect(new URL(loginRetry,callback))
  }
  jar.delete('course_oauth_state')
  const direct=directPortalEnabled&&(site==='student'||site==='parent')&&site===role&&(guardian==='direct'||guardian==='direct-link')
  if(direct&&query.get('error')==='access_denied'&&guardian==='direct-link'){
    return NextResponse.redirect(new URL(resume('/login?login=phone'),callback))
  }
  if(direct&&query.get('error')==='invalid_scope'){
    return NextResponse.redirect(new URL(resume('/login?login=retry'),callback))
  }
  if (role === 'student' && query.get('error') === 'invalid_scope') {
    return NextResponse.redirect(new URL(resume('/course?login=scope'), callback))
  }
  const parent=role==='parent'&&/^[a-f0-9-]{36}$/i.test(share??'')
  const accepting=role==='assistant'&&guardian==='invite'&&/^[0-9a-f]{64}$/.test(share??'')
  const assistantResult=(reason:string)=>NextResponse.redirect(new URL('/course/assistant-invite?result='+reason,callback))
  if(accepting&&query.has('error'))return assistantResult('phone')
  const retry=accepting?'/course/assistant-invite?result=retry':staff?'/login?staff=retry':parent?'/share/'+share+'?login=retry':loginRetry+(backPath!=='/'?'&returnTo='+encodeURIComponent(backPath):'')
  const joining=role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(share??'')
  const relation=guardian==='mother'||guardian==='father'?'&guardian='+guardian:''
  if(joining)jar.set('course_join_retry',share,{...cookieOptions,maxAge:600})
  if(query.get('error')==='access_denied'&&(joining||(parent&&guardian!=='resume'))){
    return NextResponse.redirect(new URL(resume(parent?'/share/'+share+'?login=phone'+relation:'/course?login=phone'),callback))
  }
  const code = req.nextUrl.searchParams.get('code')
  if (!code) return NextResponse.redirect(new URL(resume(retry),callback))
  const linking=accepting || (direct?guardian==='direct-link':(role==='parent'&&guardian!=='resume')||(role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(share??'')))
  if (linking && !allowPhoneLink) return phoneLinkUnavailable()
  const secret = process.env.COURSE_KAKAO_CLIENT_SECRET
  const result = await fetch('https://kauth.kakao.com/oauth/token',{method:'POST',cache:'no-store',body:new URLSearchParams({grant_type:'authorization_code',client_id:key,redirect_uri:callback,code,...(secret?{client_secret:secret}:{})})})
  if (!result.ok) return NextResponse.redirect(new URL(resume(retry),callback))
  const token = await result.json()
  const me = await fetch(linking?'https://kapi.kakao.com/v2/user/me':'https://kapi.kakao.com/v1/user/access_token_info',{cache:'no-store',headers:{Authorization:'Bearer '+token.access_token}})
  if (!me.ok) return NextResponse.redirect(new URL(resume(retry),callback))
  const { id, kakao_account } = await me.json()
  if (!Number.isSafeInteger(id) || id <= 0) return new NextResponse('카카오 계정 확인 실패',{status:403})
  if(accepting){
    const phone=koreanKakaoMobile(kakao_account?.phone_number)
    if(!phone)return assistantResult('phone')
    const session=courseToken()
    const {data:assigned,error}=await createServiceClient().rpc('accept_assistant_invitation',{
      p_hash:share,p_kakao:String(id),p_phone:phone,p_session:hashToken(session),
    })
    if(error||typeof assigned!=='string')return assistantResult('retry')
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(assigned))
      return assistantResult(['duplicate','mismatch','expired'].includes(assigned)?assigned:'retry')
    jar.set(sessionCookie,session,{...cookieOptions,maxAge:7*86400})
    return NextResponse.redirect(new URL('/course/manage?role=assistant&classId='+assigned,callback))
  }
  if(direct&&(role==='student'||role==='parent'))return finishDirectPortal(role,id,linking,kakao_account?.phone_number,callback,backPath,destination)
  if(staff)return finishStaff(role,state,String(id),callback)
  if(role==='parent'){
    if(!parent)return new NextResponse(null,{status:400})
    const phone=koreanKakaoMobile(kakao_account?.phone_number)
    const back=(reason:string)=>NextResponse.redirect(new URL(resume('/share/'+share+reason+((reason==='?login=phone'||reason==='?login=mismatch')?relation:'')),callback))
    const db=createServiceClient()
    const found=await resolveShareToken<{id:string;mother_phone:string|null;father_phone:string|null}>(db,share,'id,mother_phone,father_phone')
    if(found.status!=='ok'||!await canViewShareByStudentId(db,found.student.id))return back('?login=mismatch')
    const value=courseToken(),challenge=courseToken()
    if(guardian==='resume'){
      const links=await db.from('course_contact_link').select('relation,roster_phone')
        .eq('student_id',found.student.id).eq('kakao_id',String(id)).in('relation',['mother','father'])
      if(links.error)return back('?login=retry')
      if(!links.data.some(row=>row.roster_phone===koreanKakaoMobile(row.relation==='mother'?found.student.mother_phone:found.student.father_phone)))return back('?login=connect')
      const session=await db.from('course_guardian_session').insert({token_hash:hashToken(value),kakao_id:String(id),expires_at:new Date(Date.now()+parentLifetime*1000).toISOString()})
      if(session.error)return back('?login=retry')
    }else{
    if (!courseSmsEnabled()) {
      if (!phone) return back('?login=phone')
      const mother=koreanKakaoMobile(found.student.mother_phone)
      const father=koreanKakaoMobile(found.student.father_phone)
      const matches=guardian==='mother'?phone===mother:guardian==='father'?phone===father:phone===mother||phone===father
      if (!matches) return back('?login=mismatch')
    }
    const link=await db.rpc('course_contact_step',{p_op:'start',p_token:hashToken(challenge),
      p_relation:guardian==='mother'||guardian==='father'?guardian:'parent',p_student:found.student.id,
      p_kakao:String(id),p_phone:phone,p_share:share,p_guardian:hashToken(value)})
    if(link.error)return back('?login=retry')
    if(link.data?.status==='challenge'){
      if (!courseSmsEnabled()) return back('?login=mismatch')
      jar.set('course_verify',challenge,{...cookieOptions,maxAge:900})
      return NextResponse.redirect(new URL(resume('/course/verify'),callback))
    }
    if(link.data?.status!=='linked')return back(link.data?.status==='choose'?'?login=choose':'?login=mismatch')
    }
    jar.set(parentCookie,value,{...cookieOptions,maxAge:parentLifetime})
    if(site==='parent'){
      jar.set(reportChoice,share,{...cookieOptions,maxAge:parentLifetime})
      return NextResponse.redirect(new URL(resume(backPath),callback))
    }
    return back('')
  }
  const value=courseToken()
  // The RPC updates stored phone consent only when p_student_login is true.
  const join=role==='student'&&/^[a-zA-Z0-9_-]{32}$/.test(share??'')
  const studentLogin = join
  const phone = studentLogin ? koreanKakaoMobile(kakao_account?.phone_number) : null
  if(join&&!phone&&!courseSmsEnabled())return NextResponse.redirect(new URL(resume('/course?login=phone'),callback))
  const { error } = await createServiceClient().rpc('save_course_kakao_login', {
    p_token_hash: hashToken(value), p_kakao_id: String(id), p_student_login: studentLogin, p_phone: phone,
  })
  if (error?.code === 'PGRST202') return new NextResponse('학생 가입 설정을 준비 중입니다. 담당 강사에게 문의해 주세요.',{status:503})
  if(error) return new NextResponse('학생 로그인 저장 실패',{status:503})
  if(courseSmsEnabled())jar.set(sessionCookie,value,{...cookieOptions,maxAge:7*86400})
  if(join){
    const result=await createServiceClient().rpc('claim_student_phone_invite',{p_session:hashToken(value),p_invite:'phone:'+hashToken(share)})
    if(courseSmsEnabled()&&!result.error&&(result.data==='mismatch'||(!phone&&result.data==='phone_required'))){
      const challenge=courseToken()
      const verification=await createServiceClient().rpc('course_contact_step',{p_op:'start',p_token:hashToken(challenge),
        p_relation:'student',p_session:hashToken(value),p_invite:'phone:'+hashToken(share)})
      if(!verification.error&&verification.data?.status==='challenge'){
        jar.set('course_verify',challenge,{...cookieOptions,maxAge:900})
        return NextResponse.redirect(new URL(resume('/course/verify'),callback))
      }
    }
    if(result.error)return NextResponse.redirect(new URL(resume('/course?login=retry'),callback))
    if(result.data==='mismatch')return NextResponse.redirect(new URL(resume('/course?login=mismatch'),callback))
    jar.delete('course_join_retry')
    if(result.data!=='linked'){
      // The claim RPC also returns invalid for reused/replaced links and conflicts.
      const {data:member}=await createServiceClient().from('course_membership')
        .select('invite_expires').eq('invite_hash','phone:'+hashToken(share)).maybeSingle()
      const expired=member?.invite_expires && Date.parse(member.invite_expires)<=Date.now()
      return NextResponse.redirect(new URL(expired?'/course?login=expired':'/course?login=invite',callback))
    }
  }
  if(!courseSmsEnabled())jar.set(sessionCookie,value,{...cookieOptions,maxAge:7*86400})
  const home=site==='admin'?'/course/manage?role=assistant':site==='student'?backPath:'/course'
  return NextResponse.redirect(new URL(resume(home),callback))
}
