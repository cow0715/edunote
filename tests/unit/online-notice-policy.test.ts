import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {roster,send} from '@/app/course/online/notice'
import type {Exam} from '@/app/course/online/service'

const mocks=vi.hoisted(()=>({resolve:vi.fn(),send:vi.fn(),update:vi.fn(),insert:vi.fn(),from:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:mocks.from})}))
vi.mock('@/app/course/online/service',()=>({isOpen:()=>true,now:()=>new Date().toISOString()}))
vi.mock('@/lib/course-retry-delivery',()=>({submitCourseAlimtalk:mocks.send,solapiDeliveryStatus:()=> 'accepted'}))
vi.mock('@/lib/costs/record',()=>({recordUsage:vi.fn()}))
const test={id:'00000000-0000-4000-8000-000000000001',title:'온라인',item_count:10,week:{class_id:'c',id:'w',week_number:1,start_date:'2026-12-25',course_policy:null}} as Exam
const recipient={sid:'s',recipient_role:'student',mobile:'01011111111',reason:null}
beforeEach(()=>{
  vi.resetAllMocks()
  for(const [k,v] of Object.entries({NODE_ENV:'production',VERCEL_ENV:'production',COURSE_ALIMTALK_RELEASE:'approved',ONLINE_VOCAB_RELEASE:'approved',
    COURSE_REVIEW_TEACHER_ID:'teacher',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy',SOLAPI_KAKAO_PF_ID:'dummy',SOLAPI_ONLINE_VOCAB_TEMPLATE_ID:'dummy'}))vi.stubEnv(k,v)
  mocks.from.mockImplementation((table:string)=>{
    const chain=()=>vi.fn().mockReturnThis()
    return {data:table==='class_student'?[{student_id:'s',joined_at:'2026-12-01',student:{phone:recipient.mobile,name:'학생'}}]:[],
      select:chain(),eq:chain(),is:chain(),lte:chain(),match:chain(),maybeSingle:()=>({data:{}}),
      insert:mocks.insert.mockReturnThis(),update:mocks.update.mockReturnThis()}
  })
  mocks.send.mockImplementation(async()=>Response.json({messageId:'test',statusCode:'2000'}))
})
afterEach(()=>vi.unstubAllEnvs())
it('disables unverified recipients and refuses forged target selections',async()=>{
  mocks.resolve.mockResolvedValue({data:[{...recipient,reason:'unregistered',mobile:null}]})
  expect((await roster(test))[0]).toMatchObject({canSend:false,status:'unregistered'})
  expect(mocks.resolve.mock.calls[0][4]).toBe(false)
  await send(test,['s'])
  expect(mocks.insert).not.toHaveBeenCalled()
  expect(mocks.send).not.toHaveBeenCalled()
})
it('rechecks a selected student after claiming and suppresses a changed number',async()=>{
  mocks.resolve.mockResolvedValueOnce({data:[recipient]}).mockResolvedValueOnce({data:[{...recipient,mobile:'01022222222'}]})
  await send(test,['s'])
  expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({status:'skipped'}))
  expect(mocks.send).not.toHaveBeenCalled()
})
it('allows a verified current number and only calls the simulated transport',async()=>{
  mocks.resolve.mockResolvedValue({data:[recipient]})
  await send(test,['s'])
  expect(mocks.send).toHaveBeenCalledTimes(1)
  expect(mocks.send.mock.calls[0][1]).toBe(recipient.mobile)
})
vi.mock('@/lib/services/learning-notices',()=>({resolveRecipients:async(...args:unknown[])=>{
  const result=await mocks.resolve(...args)
  if(result.error)throw result.error
  return result.data
}}))
