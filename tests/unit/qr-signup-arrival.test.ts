import {beforeEach,expect,it,vi} from 'vitest'
import {finishClassSignup} from '@/app/api/auth/course/class-signup'
import {savedArrival} from '@/lib/course-qr-receipt'

const m=vi.hoisted(()=>({
  jar:new Map<string,string>(),register:vi.fn(),after:vi.fn(),notify:vi.fn(),schedule:vi.fn(),
  draft:'d'.repeat(32),qr:'q'.repeat(32),
}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({cookies:async()=>({
  get:(name:string)=>({value:m.jar.get(name)}),
  set:(name:string,value:string)=>m.jar.set(name,value),
  delete:(name:string)=>m.jar.delete(name),
})}))
vi.mock('next/server',async importOriginal=>({...await importOriginal<typeof import('next/server')>(),after:m.after}))
vi.mock('@/lib/course-class-signup',()=>({
  classSignupCookie:'draft',classSignupToken:/^[a-z]{32}$/,classSignupPath:'/join/class',
  classSignupDraft:async()=>({qr_token:m.qr}),
}))
vi.mock('@/lib/course-access',()=>({courseToken:()=>'session',hashToken:()=>'hash',sessionCookie:'student',cookieOptions:{}}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:()=>({
  select(){return this},eq(){return this},single:async()=>({data:{class_id:'group'}}),
})})}))
vi.mock('@/lib/services/course-roster',()=>({registerAndScan:m.register}))
vi.mock('@/lib/attendance-delivery',()=>({scheduleAttendance:m.schedule}))
const guardian=vi.hoisted(()=>vi.fn(async ()=>undefined))
vi.mock('@/lib/lesson-notices',()=>({runLessonNotices:guardian}))
vi.mock('@/lib/course-signup-alimtalk',()=>({notifyQrStudent:m.notify}))

const finish=()=>finishClassSignup(m.draft,123,'01012345678','https://student.chujihye.com/api/auth/kakao/callback')
beforeEach(()=>{
  vi.resetAllMocks()
  m.jar.clear()
  m.jar.set('draft',m.draft)
})
it('only schedules the arrival for existing students and binds its receipt to the QR and session',async()=>{
  m.register.mockResolvedValue({status:'existing',attendance:{status:'late',id:'arrival',time:'18:10'}})
  expect((await finish()).headers.get('location')).toContain('qr='+m.qr+'&checked=1')
  expect(m.register).toHaveBeenCalledWith('group',m.qr,{kakao:'123',draft:'hash',session:'hash',phone:'01012345678'})
  expect(m.schedule).toHaveBeenCalledWith([{id:'arrival',revision:0}])
  expect(m.after).not.toHaveBeenCalled()
  expect(await savedArrival(m.qr)).toMatchObject({time:'18:10',message:'지각으로 기록했어요'})
  expect(await savedArrival('other')).toBeUndefined()
  m.jar.set('student','different-session')
  expect(await savedArrival(m.qr)).toBeUndefined()
  expect(m.schedule).toHaveBeenCalledTimes(1)
})
it('keeps signup and lesson selection separate when two lessons overlap',async()=>{
  const choices=[{id:'regular',label:'정규수업',time:'18:00'},{id:'clinic',label:'클리닉',time:'18:00'}]
  m.register.mockResolvedValue({status:'linked',student:'id',class:'group',attendance:{status:'choose',choices}})
  expect((await finish()).headers.get('location')).toContain('done=group')
  expect(await savedArrival(m.qr)).toMatchObject({choices})
  expect(m.schedule).not.toHaveBeenCalled()
  m.notify.mockResolvedValue({ready:true})
  await m.after.mock.calls[0][0]()
  expect(m.notify).toHaveBeenCalledTimes(1)
  await m.after.mock.calls[1][0]()
  expect(guardian).toHaveBeenCalledExactlyOnceWith('123')
})
it('keeps the draft and schedules nothing if the transaction fails',async()=>{
  m.register.mockRejectedValue(Error('retry'))
  expect((await finish()).headers.get('location')).toContain('error=retry')
  expect(m.jar.get('draft')).toBe(m.draft)
  expect(m.jar.has('student')).toBe(false)
  expect(m.schedule).not.toHaveBeenCalled()
  expect(m.after).not.toHaveBeenCalled()
})
