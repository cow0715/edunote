import 'server-only'
import { kakaoCallback,siteFor,requestOrigin } from '@/lib/portal-urls'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { NextResponse, type NextRequest } from 'next/server'
import { isAskEnabled, issueAskSession } from '@/app/api/homepage/ask-session'
import { cookieOptions } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'

const pending = 'ask_oauth_state'
const headers = { 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer' }
const invalid = () => new NextResponse('질문 로그인 요청을 확인해 주세요.', {status:400,headers})
const paused = () => new NextResponse('질문 로그인을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.', {status:503,headers})
const random = () => randomBytes(32).toString('base64url')
const proof = (state:string, secret:string) =>
  createHash('sha256').update('ask:'+state+':'+secret).digest('hex')
const cookieName = (state:string) => 'edunote_ask_oauth_'+state.slice(4)
const go = (url:URL) => NextResponse.redirect(url,{status:302,headers})

function configured(req:NextRequest,callback:string) {
  if (!isAskEnabled() || req.method!=='GET' || !URL.canParse(callback)) return false
  const cb = new URL(callback)
  return (cb.pathname==='/api/auth/course/callback'||cb.pathname===kakaoCallback) && !cb.search && !cb.hash &&
    !cb.username && !cb.password && cb.host===(req.headers.get('host')??req.nextUrl.host) &&
    (cb.protocol==='https:' || (process.env.NODE_ENV!=='production' && cb.protocol==='http:' && (['localhost','127.0.0.1'].includes(cb.hostname)||siteFor(cb.origin)==='homepage')))
}

export async function startAsk(req:NextRequest,key:string,callback:string) {
  const q=req.nextUrl.searchParams
  const view=q.get('view')??'mine'
  if(q.getAll('intent').length!==1 || q.get('intent')!=='ask' || q.getAll('view').length>1 ||
    (view!=='write'&&view!=='mine') || [...q.keys()].some(k=>k!=='intent'&&k!=='view'))return invalid()
  if(!configured(req,callback))return paused()
  // A separate proof per tab. Neither the login purpose nor the return view is taken from callback parameters.
  const state='ask.'+random()
  const secret=random()
  try {
    const db=createServiceClient()
    const expired=await db.from(pending).delete().lte('expires_at',new Date().toISOString())
    if(expired.error)return paused()
    const saved=await db.from(pending).insert({proof_hash:proof(state,secret),view})
    if(saved.error)return paused()
    const jar=await cookies()
    jar.set(cookieName(state),secret,{...cookieOptions,maxAge:600})
    const url=new URL('https://kauth.kakao.com/oauth/authorize')
    url.search=new URLSearchParams({client_id:key,redirect_uri:callback,response_type:'code',state,prompt:'select_account'}).toString()
    return go(url)
  } catch {return paused()}
}

async function verifiedId(code:string,key:string,callback:string) {
  const secret=process.env.COURSE_KAKAO_CLIENT_SECRET
  const result=await fetch('https://kauth.kakao.com/oauth/token',{
    method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),
    body:new URLSearchParams({grant_type:'authorization_code',client_id:key,redirect_uri:callback,code,
      ...(secret?{client_secret:secret}:{})}),
  })
  if(!result.ok)return
  const {access_token:token}=await result.json()
  if(typeof token!=='string'||!token)return
  // Token metadata is sufficient. Do not request a profile or phone, even for existing students.
  const info=await fetch('https://kapi.kakao.com/v1/user/access_token_info',{
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token},
  })
  if(!info.ok)return
  const {id,expires_in:expires}=await info.json()
  if(Number.isSafeInteger(id)&&id>0&&Number.isFinite(expires)&&expires>0)return String(id)
}

export async function finishAsk(req:NextRequest,key:string,callback:string) {
  if(!configured(req,callback))return paused()
  const q=req.nextUrl.searchParams
  const state=q.get('state')??''
  const back=(view:string)=>siteFor(requestOrigin(req))==='homepage'?'/ask/'+view:'/ask?view='+view
  const retry=(view='mine')=>go(new URL(back(view)+(back(view).includes('?')?'&':'?')+'login=retry',callback))
  if(!/^ask\.[\w-]{43}$/.test(state)||[...q.keys()].some(k=>
    !['state','code','error','error_description','error_uri'].includes(k)||q.getAll(k).length!==1)||
    (q.has('error')&&q.has('code')))return retry()
  const jar=await cookies()
  const name=cookieName(state)
  const secret=jar.get(name)?.value
  if(!secret||!/^[-\w]{43}$/.test(secret))return retry()
  let view='mine'
  try {
    // One atomic consume across tabs, retries and concurrent server instances.
    const used=await createServiceClient().from(pending).delete().eq('proof_hash',proof(state,secret))
      .gt('expires_at',new Date().toISOString()).select('view').maybeSingle()
    if(used.error)return paused()
    if(used.data?.view!=='write'&&used.data?.view!=='mine')return retry()
    view=used.data.view
    jar.delete(name)
    const code=q.get('code')
    if(!code||q.has('error'))return retry(view)
    const id=await verifiedId(code,key,callback)
    if(!id)return retry(view)
    await issueAskSession(id)
    return go(new URL(back(view),callback))
  } catch {return retry(view)}
}
