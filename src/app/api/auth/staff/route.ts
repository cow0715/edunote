import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { createClient } from '@supabase/supabase-js'
import { createServiceClient } from '@/lib/supabase/service'
import { cookieOptions, courseToken, hashToken } from '@/lib/course-access'
import { requestOrigin, allowsLegacyOAuth, siteFor, kakaoCallback } from '@/lib/portal-urls'

export async function POST(req: NextRequest) {
  const origin=requestOrigin(req)
  const site=siteFor(origin)
  const fallback=process.env.COURSE_KAKAO_REDIRECT_URI
  const callback=site==='admin'?origin+kakaoCallback:
    !site&&allowsLegacyOAuth()&&fallback&&URL.canParse(fallback)&&new URL(fallback).origin===origin?fallback:null
  const key=process.env.COURSE_KAKAO_REST_KEY
  const fail=(error:string)=>NextResponse.json({error},{status:400})
  if(req.headers.get('origin')!==origin || (site&&site!=='admin'))return new NextResponse(null,{status:403})
  if(!key||!callback)return fail('카카오 로그인 설정을 준비 중이에요. 이메일로 로그인해 주세요.')
  const body=await req.json().catch(()=>null)
  if(!['link','staff'].includes(body?.mode))return fail('로그인 방식을 선택해 주세요.')
  const state=courseToken()
  if(body.mode==='link'){
    if(typeof body.email!=='string'||typeof body.password!=='string')return fail('이메일과 비밀번호를 입력해 주세요.')
    const auth=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,{auth:{persistSession:false,autoRefreshToken:false}}).auth
    const {data,error}=await auth.signInWithPassword({email:body.email,password:body.password})
    if(error||!data.user)return fail('이메일과 비밀번호를 확인해 주세요.')
    const uid=data.user.id
    const mfa=data.user.factors?.some(f=>f.status==='verified')
    const logout=await auth.signOut({scope:'local'})
    if(logout.error||mfa)return fail('기존 이메일 로그인을 이용해 주세요.')
    const db=createServiceClient()
    const teacher=await db.from('teacher').select('id').eq('auth_id',uid).eq('approval_status','approved').single()
    if(!teacher.data)return fail('승인된 강사 계정만 연결할 수 있어요.')
    await db.from('staff_link_request').delete().lt('expires_at',new Date().toISOString())
    const saved=await db.from('staff_link_request').insert({state_hash:hashToken(state),auth_id:uid,expires_at:new Date(Date.now()+600000).toISOString()})
    if(saved.error)return fail('연결 준비에 실패했어요. 잠시 후 다시 시도해 주세요.')
  }
  const jar=await cookies()
  jar.set('course_oauth_state',body.mode+'.'+state,{...cookieOptions,maxAge:600})
  const url=new URL('https://kauth.kakao.com/oauth/authorize')
  url.search=new URLSearchParams({client_id:key,redirect_uri:callback,response_type:'code',state,...(body.mode==='link'?{prompt:'login'}:{})}).toString()
  return NextResponse.json({url:url.href})
}
