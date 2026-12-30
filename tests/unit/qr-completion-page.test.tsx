// @vitest-environment jsdom
import {render,cleanup,screen,fireEvent} from '@testing-library/react'
import {it,expect,vi,afterEach,beforeEach} from 'vitest'
import Page from '@/app/join/class/page'
import {saveArrival} from '@/lib/course-qr-receipt'

const m=vi.hoisted(()=>({
  jar:new Map<string,string>(),scan:vi.fn(),choose:vi.fn(),
  cls:'11111111-1111-1111-1111-111111111111',qr:'q'.repeat(32),
}))
vi.mock('server-only',()=>({}))
vi.mock('next/headers',()=>({
  cookies:async()=>({set:(k:string,v:string)=>m.jar.set(k,v),get:(k:string)=>({value:m.jar.get(k)})}),
  headers:async()=>new Headers({host:'student.chujihye.com'}),
}))
vi.mock('@/lib/course-access',()=>({sessionCookie:'session',cookieOptions:{},studentAccount:async()=>'student',activeClasses:async()=>[m.cls],hashToken:()=>''}))
vi.mock('@/lib/course-class-signup',()=>({classSignupInfo:async()=>({classId:m.cls,name:'반'}),classSignupDraft:async()=>null}))
vi.mock('@/app/join/class/actions',()=>({checkIn:m.scan,chooseFromReceipt:m.choose}))
vi.mock('@/components/course/student-install',()=>({StudentInstall:()=>null}))
vi.mock('@/components/course/signup-progress',()=>({SignupLink:()=>null}))
vi.mock('@/app/join/class/form',()=>({ClassSignupForm:()=>null}))
vi.mock('@/components/course/kakao-button',()=>({AttendanceLogin:()=>null}))

beforeEach(()=>{
  vi.stubEnv('EDUNOTE_DOMAIN','chujihye.com')
  m.jar.clear()
  m.jar.set('session','abc')
  m.scan.mockResolvedValue({message:'새 출석 요청'})
})
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.clearAllMocks();vi.unstubAllEnvs()})
const view=async(query:{done?:string;checked?:string})=>render(await Page({searchParams:Promise.resolve({qr:m.qr,...query})}))

it.each([{done:m.cls},{checked:'1'}])('never rescans on a completion reload, including after expiry %j',async query=>{
  const at=Date.now()
  vi.spyOn(Date,'now').mockReturnValue(at)
  await saveArrival(m.qr,'abc',{message:'시간 외'})
  await view(query)
  expect(screen.getByText('시간 외')).toBeTruthy()
  cleanup()
  vi.mocked(Date.now).mockReturnValue(at+61000)
  await view(query)
  fireEvent(document,new Event('visibilitychange'))
  expect(screen.getByText(/다시 스캔/)).toBeTruthy()
  expect(m.scan).not.toHaveBeenCalled()
})
it('does not scan on stale session, invalid class or missing receipt',async()=>{
  await saveArrival(m.qr,'abc',{message:'출석'})
  await view({done:'invalid'})
  cleanup()
  m.jar.set('session','new')
  await view({checked:'1'})
  cleanup()
  m.jar.clear()
  await view({done:m.cls})
  expect(m.scan).not.toHaveBeenCalled()
})
it('requires an explicit lesson choice on the receipt',async()=>{
  await saveArrival(m.qr,'abc',{message:'선택',choices:[{id:'regular',time:'17:00',label:'정규수업'}]})
  m.choose.mockResolvedValue({message:'출석 완료'})
  await view({checked:'1'})
  expect(m.choose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:/정규수업/}))
  expect(await screen.findByText('출석 완료')).toBeTruthy()
  expect(m.choose).toHaveBeenCalledWith(m.qr,'regular')
  expect(m.scan).not.toHaveBeenCalled()
})
it('still scans a fresh QR for a signed-in student',async()=>{
  await view({})
  expect(await screen.findByText('새 출석 요청')).toBeTruthy()
  expect(m.scan).toHaveBeenCalledTimes(1)
})
