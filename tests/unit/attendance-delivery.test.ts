import {afterEach,expect,it,vi} from 'vitest'
import {dispatchAttendance} from '@/lib/attendance-delivery'

const mocks=vi.hoisted(()=>({finish:vi.fn(),from:vi.fn(),send:vi.fn(),resolve:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:mocks.from})}))
vi.mock('@/lib/course-access',()=>({hashToken:(s:string)=>s}))
vi.mock('@/lib/course-retry-delivery',()=>({lessonDispatchEnabled:()=>true,submitCourseAlimtalk:mocks.send,solapiDeliveryStatus:()=> 'accepted'}))
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()})

function setup(){
  for(const [key,value] of Object.entries({VERCEL_ENV:'production',COURSE_ATTENDANCE_RELEASE:'approved',
    SOLAPI_API_KEY:'k',SOLAPI_API_SECRET:'s',SOLAPI_KAKAO_PF_ID:'channel',COURSE_REVIEW_TEACHER_ID:'teacher',
    SOLAPI_ATTENDANCE_TEMPLATE_ID:'arrival',SOLAPI_ATTENDANCE_CORRECTION_TEMPLATE_ID:'fix'}))vi.stubEnv(key,value)
  mocks.resolve.mockResolvedValue({data:[{sid:'s',recipient_role:'mother',mobile:'01022222222',reason:null}]})
  const student={name:'학생',phone:'01011111111',mother_phone:'01022222222',father_phone:'010-2222-2222'}
  const row={student_id:'s',class_id:'c',date:'2026-12-27',scanned_at:'2026-12-27T05:01:00Z',status:'present'}
  const history:{recipient:string;state:string}[]=[]
  const records:Record<string,unknown>={student,class:{name:'A반'},attendance:row,attendance_delivery:history}
  const states:string[]=[]
  mocks.finish.mockImplementation((_group:string,_id:string,_revision:number,state:string)=>states.push(state))
  mocks.from.mockImplementation((table:string)=>{
    const chain=()=>vi.fn().mockReturnThis()
    return {data:records[table],select:chain(),eq:chain(),is:chain(),maybeSingle:chain(),match:chain(),in:chain(),
      update(data:{qr_notice?:string}){if(data.qr_notice)states.push(data.qr_notice);return this},
      insert:()=>({error:null})}
  })
  mocks.send.mockImplementation(()=>Promise.resolve(Response.json({messageId:'test'})))
  return {student,states,history,row}
}
it('uses the existing guardian contacts, removes duplicates and never sends to the student',async()=>{
  const {student,states}=setup()
  await dispatchAttendance({id:'a',revision:0})
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({templateId:'arrival'}),'01022222222',
    {'#{학생명}':'학생','#{수업명}':'A반','#{등원시각}':expect.stringContaining('2:01')})
  student.mother_phone=student.phone
  student.father_phone=''
  await dispatchAttendance({id:'a',revision:0})
  expect(states.at(-1)).toBe('no_phone')
  expect(mocks.send).toHaveBeenCalledTimes(1)
})
it('never dispatches before approval or without a template',async()=>{
  const {states}=setup()
  vi.stubEnv('COURSE_ATTENDANCE_RELEASE','')
  await dispatchAttendance({id:'a',revision:0})
  vi.stubEnv('COURSE_ATTENDANCE_RELEASE','approved')
  vi.stubEnv('SOLAPI_ATTENDANCE_TEMPLATE_ID','')
  await dispatchAttendance({id:'a',revision:0})
  expect(states).toEqual(['sending','disabled','sending','disabled'])
  expect(mocks.send).not.toHaveBeenCalled()
})
it('does not send a correction to an unrelated new guardian number',async()=>{
  const {student,history,row}=setup()
  history.push({recipient:'a:01022222222',state:'accepted'})
  // The history filter for revision 1 should not see revision 0 claims.
  const from=mocks.from.getMockImplementation()!
  mocks.from.mockImplementation((table:string)=>{
    const result=from(table)
    if(table==='attendance_delivery')result.eq=(column:string,value:unknown)=>{
      if(column==='revision'&&value===1)result.data=[]
      return result
    }
    return result
  })
  student.father_phone='01033333333'
  row.status='absent'
  await dispatchAttendance({id:'a',revision:1,previous:'late'})
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({templateId:'fix'}),'01022222222',
    expect.objectContaining({'#{기존출결}':'지각','#{변경출결}':'결석'}))
})

it('does not contact an unlinked father when only the mother is verified',async()=>{
  const {student}=setup()
  student.father_phone='01033333333'
  mocks.resolve.mockResolvedValue({data:[
    {sid:'s',recipient_role:'mother',mobile:student.mother_phone,reason:null},
    {sid:'s',recipient_role:'father',mobile:null,reason:'unregistered'},
  ]})
  await dispatchAttendance({id:'a',revision:0})
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(mocks.send.mock.calls[0][1]).toBe(student.mother_phone)
})
it.each(['unregistered','inactive','phone_changed','before_signup'])('blocks ineligible arrival recipients: %s',async reason=>{
  const {states}=setup()
  mocks.resolve.mockResolvedValue({data:[{sid:'s',recipient_role:'mother',mobile:'01022222222',reason}]})
  await dispatchAttendance({id:'a',revision:0})
  expect(mocks.send).not.toHaveBeenCalled()
  expect(states.at(-1)).toBe(reason)
})
it('fails closed on a missing migration',async()=>{
  setup()
  mocks.resolve.mockResolvedValue({error:Error('missing')})
  await expect(dispatchAttendance({id:'a',revision:0})).rejects.toThrow()
  expect(mocks.send).not.toHaveBeenCalled()
})
vi.mock('@/lib/services/learning-notices',()=>({resolveRecipients:async(...args:unknown[])=>{
  const result=await mocks.resolve(...args)
  if(result.error)throw result.error
  return result.data
}}))
vi.mock('@/lib/services/lesson-receipts',()=>({finishAttendance:mocks.finish}))
