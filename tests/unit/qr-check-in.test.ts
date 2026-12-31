vi.mock('@/lib/services/course-roster',()=>({loginAndScan:mocks.login}))
import {afterEach,expect,it,vi} from 'vitest'
import {checkIn,chooseFromReceipt} from '@/app/join/class/actions'
import {finishDirectPortal} from '@/app/api/auth/course/direct-portal'

const mocks=vi.hoisted(()=>({scan:vi.fn(),login:vi.fn(),rpc:vi.fn(),schedule:vi.fn(),student:vi.fn(),set:vi.fn()}))
const queued=vi.hoisted(()=>vi.fn())
vi.mock('next/server',async importOriginal=>({...await importOriginal<typeof import('next/server')>(),after:queued}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({
  headers:async()=>new Headers({origin:'https://student.chujihye.com'}),cookies:async()=>({set:mocks.set,get:()=>undefined}),
}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({rpc:mocks.rpc,from:()=>({select(){return this},eq(){return this},single:async()=>({data:{class_id:'class'}})})})}))
vi.mock('@/lib/course-access',()=>({studentAccount:mocks.student,courseToken:()=>'session',hashToken:()=>'hash',sessionCookie:'student',cookieOptions:{}}))
vi.mock('@/lib/parent-session',()=>({parentCookie:'parent',parentLifetime:1}))
vi.mock('@/lib/attendance-delivery',()=>({scheduleAttendance:mocks.schedule}))
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()})

const qr='r'.repeat(32)
const path='/join/class?qr='+qr
const origin='https://student.chujihye.com'
it('resumes the QR and offers roster linking before signup',async()=>{
  mocks.login.mockResolvedValueOnce({status:'linked',attendance:{status:'present',id:'arrival',time:'17:59'}}).mockResolvedValueOnce({status:'consent'})
  const login=()=>finishDirectPortal('student',123,false,null,origin+'/api/auth/kakao/callback',path)
  expect((await login()).headers.get('location')).toBe(origin+path+'&checked=1')
  expect((await login()).headers.get('location')).toBe(origin+path+'&connect=1')
  expect(mocks.set).toHaveBeenCalledTimes(2)
  expect(mocks.schedule).toHaveBeenCalledTimes(1)
})
it('only accepts the session student and schedules a single first arrival',async()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  mocks.student.mockResolvedValueOnce(null).mockResolvedValue('session-student')
  expect(await checkIn(qr)).toMatchObject({message:expect.stringContaining('로그인'),login:'/api/auth/kakao/login?returnTo='+encodeURIComponent(path)})
  expect(mocks.scan).not.toHaveBeenCalled()
  for(const status of ['late','duplicate','review','other','holiday','outside']){
    mocks.scan.mockResolvedValueOnce({status,id:'id',time:'18:23'})
    const result=await checkIn(qr)
    expect(result.time).toBe(['duplicate','late'].includes(status)?'18:23':undefined)
  }
  expect(mocks.scan).toHaveBeenCalledWith(qr,'session-student',undefined)
  expect(mocks.schedule).toHaveBeenCalledTimes(1)
  expect(mocks.schedule).toHaveBeenCalledWith([{id:'id',revision:0}])
})

it('offers overlapping lessons and keeps clinic records out of regular notices',async()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  mocks.student.mockResolvedValue('session-student')
  const choices=[{id:'regular',label:'정규수업'},{id:'slot',label:'클리닉'}]
  mocks.scan.mockResolvedValueOnce({status:'choose',choices})
  expect((await checkIn(qr)).choices).toEqual(choices)
  for(const status of ['present','duplicate','review']){
    mocks.scan.mockResolvedValueOnce({kind:'clinic',status,time:'12:10'})
    expect((await checkIn(qr,'slot')).time).toBe(status==='review'?undefined:'12:10')
  }
  expect(mocks.scan).toHaveBeenCalledWith(qr,'session-student','slot')
  expect(mocks.schedule).not.toHaveBeenCalled()
})

it('keeps the original class QR through phone consent and account retries without registering a student',async()=>{
  mocks.login.mockResolvedValueOnce({status:'mismatch'}).mockResolvedValueOnce({status:'linked',attendance:{status:'present',id:'arrival',time:'17:59'}})
  const connect=(phone:string|null)=>finishDirectPortal('student',123,true,phone,origin+'/api/auth/kakao/callback',path)
  expect((await connect(null)).headers.get('location')).toBe(origin+path+'&connect=phone')
  expect((await connect('01011112222')).headers.get('location')).toBe(origin+path+'&connect=mismatch')
  expect(mocks.set).not.toHaveBeenCalled()
  expect(queued).not.toHaveBeenCalled()
  expect((await connect('01022223333')).headers.get('location')).toBe(origin+path+'&checked=1')
  expect(queued).toHaveBeenCalledOnce()
  expect(mocks.login).toHaveBeenLastCalledWith('class',qr,{kakao:'123',session:'hash',phone:'01022223333'})
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.set).toHaveBeenCalledTimes(2)
  expect(mocks.schedule).toHaveBeenCalledTimes(1)
})

it('does not issue a session or send a notice on an arrival error',async()=>{
  mocks.login.mockRejectedValueOnce(new Error('failed'))
  const response=await finishDirectPortal('student',123,false,null,origin+'/api/auth/kakao/callback',path)
  expect(response.headers.get('location')).toContain('login=retry')
  expect(mocks.set).not.toHaveBeenCalled()
  expect(mocks.schedule).not.toHaveBeenCalled()
})

it('rejects stale completion choices without scanning',async()=>{
  expect((await chooseFromReceipt(qr,'regular')).message).toContain('다시 스캔')
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.scan).not.toHaveBeenCalled()
})

it('leaves ordinary student logins independent of attendance',async()=>{
  mocks.rpc.mockResolvedValueOnce({data:'linked'})
  await finishDirectPortal('student',123,false,null,origin+'/api/auth/kakao/callback','/')
  expect(mocks.rpc).toHaveBeenCalledWith('portal_direct_login',expect.objectContaining({p_role:'student'}))
  expect(mocks.schedule).not.toHaveBeenCalled()
})
vi.mock('@/lib/services/lesson-attendance',()=>({scanLesson:mocks.scan}))
