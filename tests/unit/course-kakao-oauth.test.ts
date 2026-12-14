import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'

const auth = vi.hoisted(() => ({ jar: new Map<string,string>(), rpc: vi.fn(), fetch: vi.fn() }))
vi.mock('server-only',()=>({}))
vi.mock('next/headers', () => ({ cookies: async () => ({
  get: (name:string) => ({ value: auth.jar.get(name) }),
  set: (name:string,value:string) => auth.jar.set(name,value),
  delete: (name:string) => auth.jar.delete(name),
}) }))
vi.mock('@/lib/course-access', () => ({ cookieOptions:{}, sessionCookie:'course', courseToken:()=>'random', hashToken:(s:string)=>'hash-'+s }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc:auth.rpc }) }))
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
  auth.fetch.mockReset()
  auth.rpc.mockReset().mockResolvedValue({error:null})
  vi.stubEnv('COURSE_KAKAO_REST_KEY','test')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','https://app.example/api/auth/course/callback')
  vi.stubGlobal('fetch',auth.fetch)
})
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('requests phone consent at student signup and uses only the verified Kakao profile', async () => {
  const start = new URL((await visit('login')).headers.get('location')!)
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
it('offers consent again when the phone is unavailable and rejects a mismatched state', async () => {
  await visit('login')
  expect((await visit('callback','?state=other&code=code')).headers.get('location')).toContain('login=retry')
  expect(auth.fetch).not.toHaveBeenCalled()
  expect(auth.jar.get('course_oauth_state')).toBe('student.random')
  kakaoUser()
  expect((await visit('callback','?state=random&code=code')).headers.get('location')).toContain('login=phone')
  expect(auth.rpc).toHaveBeenCalledWith('save_course_kakao_login',expect.objectContaining({p_student_login:true,p_phone:null}))
})

it('explains invalid student phone scope only for a matching login state', async () => {
  await visit('login')
  expect((await visit('callback','?state=random&error=invalid_scope')).headers.get('location')).toContain('login=scope')
  expect((await visit('callback','?state=random&error=invalid_scope')).headers.get('location')).toContain('login=retry')
  expect(auth.fetch).not.toHaveBeenCalled()
  expect(auth.rpc).not.toHaveBeenCalled()
})

it('skips phone consent only for local development and preserves previously stored numbers', async () => {
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI','http://127.0.0.1:3038/api/auth/course/callback')
  vi.stubEnv('NODE_ENV','development')
  const start = new URL((await visit('login')).headers.get('location')!)
  expect(start.searchParams.has('scope')).toBe(false)
  kakaoUser()
  expect(new URL((await visit('callback','?state=random&code=code')).headers.get('location')!).search).toBe('')
  expect(auth.rpc).toHaveBeenCalledWith('save_course_kakao_login',expect.objectContaining({p_student_login:false,p_phone:null}))
  vi.stubEnv('NODE_ENV','production')
  expect(new URL((await visit('login')).headers.get('location')!).searchParams.get('scope')).toBe('phone_number')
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
    const start=new URL((await visit('login','?role=parent&share='+share)).headers.get('location')!)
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
  expect(res.headers.get('location')).toContain('/course/verify')
  expect(auth.jar.has('course_verify')).toBe(true)
})

it('binds the guardian challenge to the parent selected before OAuth',async()=>{
  guardian.active=true
  const share='11111111-1111-1111-1111-111111111111'
  await visit('login','?role=parent&guardian=father&share='+share)
  kakaoUser('01055554444')
  auth.rpc.mockResolvedValueOnce({data:{status:'challenge'}})
  const res=await visit('callback','?state=random&code=code&guardian=mother')
  expect(auth.rpc).toHaveBeenCalledWith('course_contact_step',expect.objectContaining({p_relation:'father',p_kakao:'123'}))
  expect(res.headers.get('location')).toContain('/course/verify')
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
  const start=await visit('login','?role=parent&share='+share+'&notice=absent')
  expect(start.headers.get('location')).not.toContain(share)
  kakaoUser('01012345678')
  auth.rpc.mockResolvedValueOnce({data:{status:'linked'}})
  const res=await visit('callback','?state=random&code=code')
  expect(res.headers.get('location')).toBe('https://app.example/share/'+share+'?notice=absent')
})
