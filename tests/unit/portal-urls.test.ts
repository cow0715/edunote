import {afterEach,it,expect,vi} from 'vitest'
import {NextRequest} from 'next/server'
import {allowedReturn,allowsLegacyOAuth,portalRoute,requestOrigin,siteFor,siteOrigin,pathTab,tabPath,registrationUrl,joinAction} from '@/lib/portal-urls'
import {proxy} from '@/proxy'

afterEach(()=>vi.unstubAllEnvs())
it('allows only an exact class QR return path on the student portal',()=>{
  const path='/join/class?qr='+'a'.repeat(32)
  expect(allowedReturn('student',path)).toBe(path)
  for(const bad of [path+'&register=1',path+'|abc','//example.org'+path,path.slice(0,-1)])expect(allowedReturn('student',bad)).toBeUndefined()
  expect(allowedReturn('parent',path)).toBeUndefined()
})
const domain='chujihye.com'
it('is opt-in and never accepts lookalikes, unexpected ports or HTTP in production',()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','')
  expect(siteFor('https://student.chujihye.com')).toBeNull()
  vi.stubEnv('EDUNOTE_DOMAIN',domain)
  for(const origin of ['https://student.chujihye.com.other.example','https://chujihye.com:8080','http://admin.chujihye.com','http://student.edunote.localhost:3172','https://user@chujihye.com'])expect(siteFor(origin)).toBeNull()
  expect(siteOrigin('admin','https://parent.chujihye.com')).toBe('https://admin.chujihye.com')
  expect(portalRoute('admin','/')).toBe('/dashboard')
  expect(portalRoute('student','/weekly')).toBeNull()
  expect(portalRoute('parent','/exams')).toBeNull()
})
it('only recognizes local portal aliases in development',()=>{
  vi.stubEnv('NODE_ENV','development')
  const req=new NextRequest('http://localhost:3172/lessons',{headers:{host:'student.edunote.localhost:3172'}})
  expect(siteFor(requestOrigin(req))).toBe('student')
  expect(siteFor('http://student.edunote.localhost.invalid')).toBeNull()
})
it.each([
 ['student','/menu','/course','menu'],['student','/','/course','home'],['student','/lessons','/course','lessons'],
 ['student','/exams','/course','score'],['student','/analysis','/course','analysis'],
 ['student','/review','/course','wrongnote'],['student','/vocabulary','/course','vocab'],
 ['parent','/','/share','home'],['parent','/weekly','/share','score'],
 ['parent','/analysis','/share','analysis'],['parent','/attendance','/share','attendance']
] as const)('rewrites %s %s internally with a stable tab',async(role,path,target,tab)=>{
  vi.stubEnv('EDUNOTE_DOMAIN',domain)
  const origin='https://'+role+'.'+domain
  const response=await proxy(new NextRequest(origin+path+'?tab=other&periodId=fall'))
  const url=new URL(response.headers.get('x-middleware-rewrite')!)
  expect([url.origin,url.pathname,url.searchParams.get('tab'),url.searchParams.get('periodId')]).toEqual([origin,target,tab,'fall'])
  expect(pathTab(role,path)).toBe(tab)
  expect(tabPath(role,tab)).toBe(path)
})
it.each(['write','mine'])('pins the question view to %s',async view=>{
  vi.stubEnv('EDUNOTE_DOMAIN',domain)
  const response=await proxy(new NextRequest('https://chujihye.com/ask/'+view+'?view=invalid'))
  const url=new URL(response.headers.get('x-middleware-rewrite')!)
  expect(url.pathname).toBe('/ask')
  expect(url.searchParams.get('view')).toBe(view)
})
it('sends registrations to the intended portal without touching legacy origins',()=>{
  const admin='https://admin.chujihye.com'
  const invite='/api/auth/course/login?invite=sample'
  expect(registrationUrl(admin,invite,false)).toBe('https://student.chujihye.com/join?invite=sample')
  const guardian='/api/auth/course/login?role=parent&share=test&guardian=father'
  expect(registrationUrl(admin,guardian,true)).toBe('https://parent.chujihye.com/join?role=parent&share=test&guardian=father')
  for(const path of [invite,guardian])expect(registrationUrl('https://previous.example',path,path===guardian)).toBe('https://previous.example'+path.replace('/api/auth/course/login','/join'))
})
it('shows the public join page but keeps previously copied student codes',async()=>{
  vi.stubEnv('EDUNOTE_DOMAIN',domain)
  const code='a'.repeat(32)
  const visit=(suffix:string)=>proxy(new NextRequest('https://student.chujihye.com/join'+suffix))
  for(const suffix of ['', '?invite=invalid','?invite='+code+'&invite='+code])expect((await visit(suffix)).headers.get('location')).toBeNull()
  const result=await visit('?invite='+code+'&role=assistant')
  expect(result.headers.get('location')).toBeNull()
  expect(joinAction({invite:code,role:'assistant'},'student')).toBeNull()
  expect(joinAction({invite:[code,code]},null)).toBeNull()
  expect(joinAction({invite:code},'student')).toBe('/api/auth/kakao/login?invite='+code)
  const share='11111111-1111-1111-1111-111111111111'
  expect(joinAction({role:'parent',share,guardian:'father'},'parent')).toBe('/api/auth/kakao/login?role=parent&share='+share+'&guardian=father')
  expect(joinAction({invite:code},'parent')).toBeNull()
  expect(result.headers.get('referrer-policy')).toBe('no-referrer')
})

it('only accepts explicitly configured Preview aliases in the Vercel Preview environment', () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('EDUNOTE_DOMAIN', '')
  vi.stubEnv('EDUNOTE_PREVIEW_HOST_PREFIX', 'edunote-oauth-check')
  const student = 'https://edunote-oauth-check-student.vercel.app'
  const parent = 'https://edunote-oauth-check-parent.vercel.app'
  vi.stubEnv('VERCEL_ENV', 'production')
  expect(siteFor(student)).toBeNull()
  vi.stubEnv('VERCEL_ENV', 'preview')
  expect(siteFor(student)).toBe('student')
  expect(siteOrigin('parent', student)).toBe(parent)
  expect(siteFor('https://edunote-oauth-check-homepage.vercel.app')).toBe('homepage')
  expect(siteFor(student + '.example.org')).toBeNull()
  expect(siteFor('http://edunote-oauth-check-admin.vercel.app')).toBeNull()
  expect(siteFor('https://student.chujihye.com')).toBeNull()
  expect(allowsLegacyOAuth()).toBe(false)
})

it('preserves only the student question detail URL across login',()=>{
  const path='/questions?question=01234567-1234-1234-1234-123456789abc'
  expect(allowedReturn('student',path)).toBe(path)
  expect(allowedReturn('parent',path)).toBeUndefined()
  for(const bad of [path+'&write=1','//example.org'+path,path.slice(0,-1)])expect(allowedReturn('student',bad)).toBeUndefined()
})
