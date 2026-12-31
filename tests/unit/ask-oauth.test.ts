import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/auth/course/[step]/route'
import { proxy } from '@/proxy'

const ctx=vi.hoisted(()=>({
  jar:new Map<string,string>(), fetch:vi.fn(), insert:vi.fn(), rpc:vi.fn(), from:vi.fn(), getUser:vi.fn(),
  pending:new Map<string,string>(), issue:vi.fn(),
}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({cookies:async()=>({
  get:(name:string)=>({value:ctx.jar.get(name)}),
  set:(name:string,value:string)=>ctx.jar.set(name,value),
  delete:(name:string)=>ctx.jar.delete(name),
})}))
vi.mock('@/lib/course-access',()=>({cookieOptions:{},courseToken:()=>'course-state',hashToken:(s:string)=>'hash-'+s,sessionCookie:'edunote_course'}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:ctx.from,rpc:ctx.rpc})}))
vi.mock('@supabase/ssr',()=>({createServerClient:()=>({auth:{getUser:ctx.getUser}})}))

const origin='https://school.example'
const base=origin+'/api/auth/course/'
const visit=(step:string,query:string)=>GET(new NextRequest(base+step+'?'+query),{params:Promise.resolve({step})})
const start=async(query='intent=ask')=>new URL((await visit('login',query)).headers.get('location')!)
const finish=(state:string,rest='code=ok')=>visit('callback','state='+state+'&'+rest)
const begin=async(view='mine')=>(await start('intent=ask&view='+view)).searchParams.get('state')!
const success=(id=321)=>ctx.fetch.mockResolvedValueOnce(Response.json({access_token:'verified'}))
  .mockResolvedValueOnce(Response.json({id,expires_in:300,app_id:123}))
const existing={edunote_course:'student',edunote_guardian:'parent',course_verify:'challenge',course_oauth_state:'assistant.prior',staff:'admin'}
beforeEach(()=>{
  vi.resetAllMocks()
  ctx.jar.clear()
  ctx.pending.clear()
  for(const [k,v] of Object.entries(existing))ctx.jar.set(k,v)
  vi.stubEnv('HOMEPAGE_ASK_ENABLED','true')
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED','false')
  vi.stubEnv('COURSE_KAKAO_REST_KEY','test')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI',base+'callback')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://db.example')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','test')
  vi.stubGlobal('fetch',ctx.fetch)
  ctx.issue.mockResolvedValue({error:null})
  ctx.from.mockImplementation((table:string)=>{
    if(table==='course_session')return {insert:ctx.insert}
    if(table==='homepage_ask_session')return {
      insert:ctx.issue,delete:()=>({lte:async()=>({error:null}),eq:async()=>({error:null})}),
    }
    if(table!=='ask_oauth_state')throw Error('unexpected data access')
    return {
      insert:async(row:{proof_hash:string;view:string})=>{
        ctx.pending.set(row.proof_hash,row.view)
        return {error:null}
      },
      delete:()=>({
        lte:async()=>({error:null}),
        eq:(_:string,hash:string)=>({gt:()=>({select:()=>({maybeSingle:async()=>{
          const view=ctx.pending.get(hash)
          ctx.pending.delete(hash)
          return {data:view?{view}:null,error:null}
        }})})}),
      }),
    }
  })
})
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()})

it('issues only an ask session for a visitor without phone, profile or enrollment',async()=>{
  const url=await start()
  expect(url.searchParams.has('scope')).toBe(false)
  expect(url.searchParams.get('prompt')).toBe('select_account')
  expect(url.searchParams.get('redirect_uri')).toBe(base+'callback')
  expect(url.searchParams.has('view')).toBe(false)
  success()
  const result=await finish(url.searchParams.get('state')!)
  expect(result.headers.get('location')).toBe(origin+'/ask?view=mine')
  expect(ctx.fetch.mock.calls[1][0]).toBe('https://kapi.kakao.com/v1/user/access_token_info')
  expect(ctx.issue).toHaveBeenCalledWith(expect.objectContaining({
    owner_key:createHash('sha256').update('homepage-question:321').digest('hex'),
  }))
  expect(ctx.jar.get('edunote_ask')).toMatch(/^[\w-]{43}$/)
  expect(Object.fromEntries(ctx.jar)).toMatchObject(existing)
  expect(ctx.rpc).not.toHaveBeenCalled()
  expect(new Set(ctx.from.mock.calls.map(([name])=>name))).toEqual(new Set(['ask_oauth_state','homepage_ask_session']))
})

it.each(['intent=','intent=other','view=write','intent=ask&view=','intent=ask&view=other','intent=ask&intent=ask',
  'intent=ask&view=mine&view=write','intent=ask&invite=x','intent=ask&role=assistant','intent=ask&guardian=mother',
  'intent=ask&share=x','intent=ask&notice=absent','intent=ask&return=https://elsewhere.example'])('rejects mixed input %s',async query=>{
  expect((await visit('login',query)).status).toBe(400)
  expect(ctx.from).not.toHaveBeenCalled()
  expect(Object.fromEntries(ctx.jar)).toEqual(existing)
})
it('does not refresh staff credentials in the login proxy',async()=>{
  for(const path of ['login?intent=ask','callback?state=ask.invalid']){
    expect((await proxy(new NextRequest(base+path))).headers.get('x-middleware-next')).toBe('1')
  }
  expect(ctx.getUser).not.toHaveBeenCalled()
})
it('pauses login before start and again before callback without touching a student login',async()=>{
  const state=await begin('write')
  vi.stubEnv('HOMEPAGE_ASK_ENABLED','false')
  expect((await visit('login','intent=ask')).status).toBe(503)
  expect((await finish(state)).status).toBe(503)
  expect(ctx.fetch).not.toHaveBeenCalled()
  expect(ctx.rpc).not.toHaveBeenCalled()
  expect(Object.fromEntries(ctx.jar)).toMatchObject(existing)
})
it('refuses to send the browser to a different callback host',async()=>{
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','https://other.example/api/auth/course/callback')
  expect((await visit('login','intent=ask')).status).toBe(503)
  expect(ctx.from).not.toHaveBeenCalled()
})
it('keeps a course login and two question tabs independent, including cancellation and replay',async()=>{
  await start('role=student')
  const saved=ctx.jar.get('course_oauth_state')
  const write=await begin('write')
  const mine=await begin('mine')
  const original=new Map(ctx.jar)
  expect((await finish(write,'error=access_denied')).headers.get('location')).toBe(origin+'/ask?view=write&login=retry')
  expect(ctx.fetch).not.toHaveBeenCalled()
  for(const [key,value] of original)ctx.jar.set(key,value)
  expect((await finish(write)).headers.get('location')).toContain('login=retry')
  expect(ctx.fetch).not.toHaveBeenCalled()
  success()
  expect((await finish(mine)).headers.get('location')).toBe(origin+'/ask?view=mine')
  expect(ctx.issue).toHaveBeenCalledTimes(1)
  expect(ctx.jar.get('course_oauth_state')).toBe(saved)
  expect(ctx.rpc).not.toHaveBeenCalled()
  ctx.insert.mockResolvedValueOnce({error:null})
  success()
  await finish('course-state')
  expect(ctx.insert).toHaveBeenCalledWith(expect.objectContaining({token_hash:expect.any(String),kakao_id:expect.any(String),expires_at:expect.any(String)}))
})
it('does not consume an unrelated state on malformed callbacks or accept a forged return view',async()=>{
  const state=await begin('write')
  const original=new Map(ctx.jar)
  for(const query of ['code=x&view=mine','code=x&role=parent','code=x&code=y','state=prior&code=x','code=x&error=denied']){
    expect((await finish(state,query)).headers.get('location')).toContain('login=retry')
    expect(ctx.jar).toEqual(original)
  }
  for(const query of ['state=prior&state=y&code=x','state=prior&intent=ask&code=x','state=prior&code=x&code=y']){
    await visit('callback',query)
    expect(ctx.jar).toEqual(original)
  }
  const name=[...ctx.jar.keys()].find(k=>k.startsWith('edunote_ask_oauth_'))!
  ctx.jar.set(name,'z'.repeat(43))
  await finish(state)
  expect(ctx.fetch).not.toHaveBeenCalled()
  ctx.jar.set(name,original.get(name)!)
  success()
  expect((await finish(state)).headers.get('location')).toBe(origin+'/ask?view=write')
  expect(ctx.jar.get('course_oauth_state')).toBe(existing.course_oauth_state)
})
it('consumes just once even under concurrent callbacks',async()=>{
  const state=await begin()
  success()
  const results=await Promise.all([finish(state),finish(state)])
  expect(results.map(r=>r.headers.get('location')).sort()).toEqual([origin+'/ask?view=mine',origin+'/ask?view=mine&login=retry'])
  expect(ctx.issue).toHaveBeenCalledTimes(1)
})
it.each(['invalid-id','expired','network','storage'])('keeps the saved write destination on failure: %s',async failure=>{
  const state=await begin('write')
  if(failure==='expired')ctx.fetch.mockResolvedValueOnce(Response.json({access_token:'token'})).mockResolvedValueOnce(Response.json({id:321,expires_in:0}))
  else if(failure==='network')ctx.fetch.mockRejectedValueOnce(Error('offline'))
  else success(failure==='invalid-id'?0:321)
  if(failure==='storage')ctx.issue.mockResolvedValueOnce({error:Error('storage')})
  expect((await finish(state)).headers.get('location')).toBe(origin+'/ask?view=write&login=retry')
  expect(ctx.jar.has('edunote_ask')).toBe(false)
  expect(ctx.rpc).not.toHaveBeenCalled()
  expect(Object.fromEntries(ctx.jar)).toEqual(existing)
})

it.each(['write','mine'])('returns to the homepage %s path without account linking',async view=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  const home='https://chujihye.com'
  const call=(step:string,q:string)=>GET(new NextRequest(home+'/api/auth/kakao/'+step+'?'+q),{params:Promise.resolve({step})})
  const url=new URL((await call('login','intent=ask&view='+view)).headers.get('location')!)
  expect(url.searchParams.get('redirect_uri')).toBe(home+'/api/auth/kakao/callback')
  expect(url.searchParams.has('scope')).toBe(false)
  success()
  const result=await call('callback','state='+url.searchParams.get('state')+'&code=ok')
  expect(result.headers.get('location')).toBe(home+'/ask/'+view)
  expect(ctx.fetch.mock.calls[0][1].body.get('redirect_uri')).toBe(home+'/api/auth/kakao/callback')
  expect(Object.fromEntries(ctx.jar)).toMatchObject(existing)
  expect(ctx.rpc).not.toHaveBeenCalled()
})

it('serves homepage OAuth on the custom domain without falling back to a hosting-provider origin',async()=>{
  vi.stubEnv('NODE_ENV','production')
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  vi.stubEnv('HOMEPAGE_PRIVACY_CONTACT','테스트 문의처')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI',base+'callback')
  expect((await visit('login','intent=ask&view=write')).status).toBe(400)
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','')
  const home='https://chujihye.com'
  const result=await GET(new NextRequest(home+'/api/auth/kakao/login?intent=ask&view=write'),{params:Promise.resolve({step:'login'})})
  const authorize=new URL(result.headers.get('location')!)
  expect(authorize.searchParams.get('redirect_uri')).toBe(home+'/api/auth/kakao/callback')
  expect(authorize.searchParams.has('scope')).toBe(false)
})
