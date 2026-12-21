import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const auth = vi.hoisted(() => ({ jar: new Map<string,string>(), expiry: vi.fn(), rpc: vi.fn(), fetch: vi.fn() }))
vi.mock('server-only',()=>({}))
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (name:string) => ({ value: auth.jar.get(name) }),
  set: (name:string,value:string) => auth.jar.set(name,value),
  delete: (name:string) => auth.jar.delete(name),
}) }))
vi.mock('@/lib/course-access', () => ({ cookieOptions:{}, sessionCookie:'course', courseToken:()=>'random', hashToken:(s:string)=>'hash-'+s }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc:auth.rpc, from:()=>({select:()=>({eq:()=>({maybeSingle:auth.expiry})})}) }) }))
import { GET } from '@/app/api/auth/course/[step]/route'

function visit(step:string, query = '') {
  return GET(new NextRequest('https://app.example/api/auth/course/'+step+query), { params:Promise.resolve({step}) })
}
function kakaoUser(phone?: string) {
  auth.fetch.mockResolvedValueOnce(Response.json({access_token:'test'}))
    .mockResolvedValueOnce(Response.json({id:123,kakao_account:{phone_number:phone}}))
}
beforeEach(() => {
  auth.jar.clear()
  auth.expiry.mockReset().mockResolvedValue({data:null})
  auth.fetch.mockReset()
  auth.rpc.mockReset().mockResolvedValue({error:null})
  vi.stubEnv('COURSE_KAKAO_REST_KEY','test')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','https://app.example/api/auth/course/callback')
  vi.stubGlobal('fetch',auth.fetch)
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('requests phone consent at student signup and uses only the verified Kakao profile', async () => {
  const start = new URL((await visit('login','?invite='+'a'.repeat(32))).headers.get('location')!)
  expect(start.searchParams.get('scope')).toBe('phone_number')
  kakaoUser('+82 10-1234-5678')
  await visit('callback','?state=random&code=code&phone=01099999999')
  expect(auth.rpc).toHaveBeenCalledWith('save_course_kakao_login',{
    p_token_hash:'hash-random',p_kakao_id:'123',p_student_login:true,p_phone:'01012345678',
  })
})
it('keeps assistant access independent of phone consent and ignores a profile phone on that path', async () => {
  const start = new URL((await visit('login','?role=assistant')).headers.get('location')!)
  expect(start.searchParams.has('scope')).toBe(false)
  kakaoUser('01012345678')
  await visit('callback','?state=random&code=code&role=student')
  expect(auth.rpc).toHaveBeenCalledWith('save_course_kakao_login',expect.objectContaining({p_student_login:false,p_phone:null}))
})
it('blocks enrollment when the phone is unavailable and rejects a mismatched state', async () => {
  await visit('login','?invite='+'a'.repeat(32))
  expect((await visit('callback','?state=other&code=code')).headers.get('location')).toContain('login=retry')
  expect(auth.fetch).not.toHaveBeenCalled()
  expect(auth.jar.get('course_oauth_state')).toBe('student.random.'+'a'.repeat(32))
  kakaoUser()
  expect((await visit('callback','?state=random&code=code')).headers.get('location')).toContain('login=phone')
  expect(auth.jar.has('course_verify')).toBe(false)
  expect(auth.rpc).not.toHaveBeenCalled()
})

it('explains invalid student phone scope only for a matching login state', async () => {
  await visit('login')
  expect((await visit('callback','?state=random&error=invalid_scope')).headers.get('location')).toContain('login=scope')
  expect((await visit('callback','?state=random&error=invalid_scope')).headers.get('location')).toContain('login=retry')
  expect(auth.fetch).not.toHaveBeenCalled()
  expect(auth.rpc).not.toHaveBeenCalled()
})

it('skips phone consent on ordinary logins in all environments and preserves previously stored numbers', async () => {
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','http://127.0.0.1:3038/api/auth/course/callback')
  vi.stubEnv('NODE_ENV','development')
  const start = new URL((await visit('login')).headers.get('location')!)
  expect(start.searchParams.has('scope')).toBe(false)
  kakaoUser()
  expect(new URL((await visit('callback','?state=random&code=code')).headers.get('location')!).search).toBe('')
  expect(auth.rpc).toHaveBeenCalledWith('save_course_kakao_login',expect.objectContaining({p_student_login:false,p_phone:null}))
  vi.stubEnv('NODE_ENV','production')
  expect(new URL((await visit('login')).headers.get('location')!).searchParams.get('scope')).toBeNull()
})

const guardian=vi.hoisted(()=>({contact:'01012345678',active:true}))
vi.mock('@/lib/share-access',()=>({
  resolveShareToken:async()=>({status:'ok',student:{id:'child',mother_phone:guardian.contact}}),
  canViewShareByStudentId:async()=>guardian.active,
}))
it('keeps parent login separate and refuses missing consent, unrelated phones and closed enrollment',async()=>{
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','unit-test-key')
  const share='11111111-1111-1111-1111-111111111111'
  for(const [phone,active,allowed] of [[undefined,true,false],['01099999999',true,false],['01012345678',false,false],['01012345678',true,true]] as const){
    guardian.active=active
    auth.rpc.mockResolvedValue({error:null,data:{status:allowed?'linked':'choose'}})
    const start=new URL((await visit('login','?role=parent&connect=1&share='+share)).headers.get('location')!)
    expect(start.searchParams.get('scope')).toBe('phone_number')
    expect(start.href).not.toContain(share)
    kakaoUser(phone)
    const result=await visit('callback','?state=random&code=code&role=student')
    expect(new URL(result.headers.get('location')!).pathname).toBe('/share/'+share)
    expect(auth.jar.has('edunote_guardian')).toBe(allowed)
    expect(auth.jar.has('course')).toBe(false)
  }
})

it('isolates phone-verified invite links from manual codes and binds them to the login state',async()=>{
  const invite='q'.repeat(32)
  const start=new URL((await visit('login','?invite='+invite)).headers.get('location')!)
  expect(start.href).not.toContain(invite)
  expect(start.searchParams.get('scope')).toBe('phone_number')
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({data:'mismatch'}).mockResolvedValueOnce({data:{status:'challenge'}})
  const res=await visit('callback','?state=random&code=code&invite=other')
  expect(auth.rpc).toHaveBeenCalledWith('claim_student_phone_invite',{p_session:'hash-random',p_invite:'phone:hash-'+invite})
  expect(res.headers.get('location')).toContain('login=mismatch')
  expect(auth.jar.has('course_verify')).toBe(false)
  expect(auth.jar.has('course')).toBe(false)
})

it.each([undefined,'01055554444'])('restricts account linking to the parent selected before OAuth (%s)',async phone=>{
  guardian.active=true
  const share='11111111-1111-1111-1111-111111111111'
  await visit('login','?role=parent&guardian=father&share='+share)
  kakaoUser(phone)
  auth.rpc.mockResolvedValueOnce({data:{status:'challenge'}})
  const res=await visit('callback','?state=random&code=code&guardian=mother')
  expect(auth.rpc).not.toHaveBeenCalled()
  expect(res.headers.get('location')).toContain(phone?'login=mismatch':'login=phone')
  expect(auth.jar.has('edunote_guardian')).toBe(false)
})

it('resumes the original notice after student OAuth and ignores callback destinations',async()=>{
  const notice='mock~01234567-1234-1234-1234-123456789abc'
  await visit('login','?notice='+notice)
  kakaoUser('01012345678')
  const res=await visit('callback','?state=random&code=code&notice=absent')
  expect(res.headers.get('location')).toBe('https://app.example/course?notice='+notice)
})

it('preserves a guardian destination without passing the report URL to Kakao',async()=>{
  const share='11111111-1111-1111-1111-111111111111'
  guardian.active=true
  const start=await visit('login','?role=parent&connect=1&share='+share+'&notice=absent')
  expect(start.headers.get('location')).not.toContain(share)
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({data:{status:'linked'}})
  const res=await visit('callback','?state=random&code=code')
  expect(res.headers.get('location')).toBe('https://app.example/share/'+share+'?notice=absent')
})

const roleVisit=(role:string,step:string,query='')=>GET(new NextRequest('https://'+role+'.chujihye.com/api/auth/kakao/'+step+query),{params:Promise.resolve({step})})
it.each([
  ['student','?returnTo=/exams','/exams'],
  ['student','?returnTo=https://other.example/test','/'],
  ['student','?returnTo=//other.example','/'],
  ['admin','?role=assistant','/course/manage?role=assistant'],
  ['parent','?role=parent&connect=1&share=11111111-1111-1111-1111-111111111111&returnTo=/weekly','/weekly'],
])('uses the registered host on both exchanges and a trusted return for %s %s',async(role,q,path)=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  guardian.active=true
  const origin='https://'+role+'.chujihye.com'
  const start=new URL((await roleVisit(role,'login',q)).headers.get('location')!)
  expect(start.searchParams.get('redirect_uri')).toBe(origin+'/api/auth/kakao/callback')
  expect(start.searchParams.has('returnTo')).toBe(false)
  kakaoUser('01012345678')
  if(role==='parent')auth.rpc.mockResolvedValueOnce({data:{status:'linked'}})
  const response=await roleVisit(role,'callback','?state=random&code=ok&returnTo=https://other.example')
  expect(auth.fetch.mock.calls[0][1].body.get('redirect_uri')).toBe(origin+'/api/auth/kakao/callback')
  expect(response.headers.get('location')).toBe(origin+path)
  if(role==='parent')expect(auth.jar.get('edunote_report_choice')).toBe('11111111-1111-1111-1111-111111111111')
})
it('keeps in-flight legacy callbacks and rejects cross-role requests',async()=>{
  await visit('login')
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  expect((await roleVisit('parent','callback','?state=random&code=ok')).status).toBe(400)
  expect((await roleVisit('student','login','?role=assistant')).status).toBe(400)
  expect((await roleVisit('student','login','?intent=ask')).status).toBe(400)
  expect(auth.fetch).not.toHaveBeenCalled()
  kakaoUser('01012345678')
  expect((await visit('callback','?state=random&code=ok')).headers.get('location')).toBe('https://app.example/course')
})

it.each(['staff','link'])('refuses %s callbacks outside admin before exchanging code',async mode=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  for(const role of ['student','parent']){
    auth.jar.set('course_oauth_state',mode+'.random')
    expect((await roleVisit(role,'callback','?state=random&code=ok')).status).toBe(400)
    expect(auth.fetch).not.toHaveBeenCalled()
  }
})
it('blocks a mismatched staff state and handles cancellation without granting a session',async()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  auth.jar.set('course_oauth_state','staff.random')
  const wrong=await roleVisit('admin','callback','?state=wrong&code=test')
  expect(wrong.headers.get('location')).toContain('/login?login=retry')
  const cancel=await roleVisit('admin','callback','?state=random&error=access_denied')
  expect(cancel.headers.get('location')).toContain('/login?staff=retry')
  expect(auth.jar.has('course_oauth_state')).toBe(false)
  expect(auth.fetch).not.toHaveBeenCalled()
})

it.each(['student','mother','father'])('blocks both missing and declined phone profiles (%s)',async relation=>{
  guardian.active=true
  const student=relation==='student'
  const query=student?'?invite='+'a'.repeat(32):'?role=parent&guardian='+relation+'&share=11111111-1111-1111-1111-111111111111'
  for(const account of [{has_phone_number:true,phone_number_needs_agreement:true},{has_phone_number:false}]){
    auth.jar.clear()
    await visit('login',query)
    auth.fetch.mockResolvedValueOnce(Response.json({access_token:'mock'}))
      .mockResolvedValueOnce(Response.json({id:123,kakao_account:account}))
    const res=await visit('callback','?state=random&code=code')
    expect(res.headers.get('location')).toContain('login=phone')
    expect(auth.rpc).not.toHaveBeenCalled()
    expect(auth.jar.has('course_verify')).toBe(false)
    expect(auth.jar.has('course')).toBe(false)
    expect(auth.jar.has('edunote_guardian')).toBe(false)
  }
})

it.each(['mother','father'] as const)('rejects a mismatched %s even if the service would grant a challenge',async relation=>{
  guardian.active=true
  await visit('login','?role=parent&guardian='+relation+'&share=11111111-1111-1111-1111-111111111111')
  kakaoUser(relation==='father'?guardian.contact:'01077778888')
  const result=await visit('callback','?state=random&code=code')
  expect(result.headers.get('location')).toContain('login=mismatch')
  expect(auth.rpc).not.toHaveBeenCalled()
  expect(auth.jar.has('course_verify')).toBe(false)
  expect(auth.jar.has('edunote_guardian')).toBe(false)
})

it('retries denied consent with the original student invitation and clears it after success',async()=>{
  const invite='z'.repeat(32)
  await visit('login','?invite='+invite)
  expect((await visit('callback','?state=random&error=access_denied')).headers.get('location')).toContain('login=phone')
  expect(auth.fetch).not.toHaveBeenCalled()
  const next=new URL((await visit('login','?retryJoin=1&switch=1')).headers.get('location')!)
  expect(next.searchParams.get('prompt')).toBe('login')
  expect(next.searchParams.get('scope')).toBe('phone_number')
  expect(next.href).not.toContain(invite)
  expect(auth.jar.get('course_oauth_state')).toBe('student.random.'+invite)
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({data:'linked'})
  await visit('callback','?state=random&code=code')
  expect(auth.jar.has('course_join_retry')).toBe(false)
})
it('retains the intended guardian on a cancelled parent consent screen',async()=>{
  const token='a'.repeat(36)
  await visit('login','?role=parent&guardian=father&share='+token)
  expect((await visit('callback','?state=random&error=access_denied')).headers.get('location')).toContain('/share/'+token+'?login=phone&guardian=father')
  expect(auth.jar.has('course_join_retry')).toBe(false)
})
it('never retries an unusable invitation as a normal login',async()=>{
  await visit('login','?invite='+'a'.repeat(32))
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({data:'invalid'})
  expect((await visit('callback','?state=random&code=ok')).headers.get('location')).toContain('login=invite')
  expect(auth.jar.has('course_join_retry')).toBe(false)
  expect((await visit('login','?retryJoin=1')).headers.get('location')).toContain('/course?login=phone')
})

it('only labels a confirmed expired link as expired',async()=>{
  await visit('login','?invite='+'a'.repeat(32))
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({error:null}).mockResolvedValueOnce({data:'invalid'})
  auth.expiry.mockResolvedValueOnce({data:{invite_expires:'2020-01-01T00:00:00Z'}})
  expect((await visit('callback','?state=random&code=ok')).headers.get('location')).toContain('login=expired')
  expect(auth.jar.has('course')).toBe(false)
})
