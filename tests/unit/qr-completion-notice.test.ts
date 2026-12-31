import {afterEach,expect,it,vi} from 'vitest'
import {notifyQrStudent} from '@/lib/course-signup-alimtalk'

const mocks=vi.hoisted(()=>({from:vi.fn(),send:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:mocks.from})}))
vi.mock('@/lib/course-access',()=>({hashToken:vi.fn()}))
vi.mock('@/lib/direct-portal',()=>({directPortalEnabled:true}))
vi.mock('@/lib/course-retry-delivery',()=>({submitCourseAlimtalk:mocks.send,solapiDeliveryStatus:()=> 'accepted'}))
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()})

function setup(status='APPROVED',applied?:string|null){
  for(const [key,value] of Object.entries({NODE_ENV:'production',VERCEL_ENV:'production',COURSE_SIGNUP_ALIMTALK_RELEASE:'approved',
    SOLAPI_API_KEY:'k',SOLAPI_API_SECRET:'s',SOLAPI_KAKAO_PF_ID:'channel',COURSE_REVIEW_TEACHER_ID:'teacher'}))vi.stubEnv(key,value)
  const origin='https://student.chujihye.com'
  const latest={id:'id',status,origin,channel:'channel',copy:{format:'plain',url:origin+'/login',content:'수강 등록이 완료되었습니다.'}}
  const live=applied?{...latest,status:'APPROVED',id:applied}:null
  if(applied)latest.copy={...latest.copy,content:'새 초안'}
  const records:Record<string,unknown>={student:{phone:'01012345678',mother_phone:'01011112222'},class_student:{class_id:'c'},
    course_membership:{kakao_id:'42'},course_contact_link:[],course_notice_settings:[{scope:'review:invite',config:{latest,approved:latest,...(applied===undefined?{}:{live})}}],course_notice_hold:[]}
  const keys=new Set<string>()
  mocks.from.mockImplementation((table:string)=>{
    const chain=()=>vi.fn().mockReturnThis()
    return {data:records[table],select:chain(),eq:chain(),is:chain(),lte:chain(),in:chain(),maybeSingle:chain(),limit:chain(),update:chain(),match:chain(),
      insert:({event_key:key}:{event_key:string})=>{
        if(keys.has(key))return {error:{code:'23505'}}
        keys.add(key)
        return {error:null}
      }}
  })
  return keys
}
const send=(group='c')=>notifyQrStudent('student',group,'01012345678','42')
it('claims one student notice across parallel QR registrations and multiple classes',async()=>{
  const keys=setup()
  mocks.send.mockResolvedValue(Response.json({messageId:'test'}))
  await Promise.all([send(),send('other')])
  expect([...keys]).toEqual(['signup-v1:student:qr-complete'])
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({templateId:'id'}),'01012345678',{})
})
it('does not retry a provider timeout',async()=>{
  setup()
  mocks.send.mockRejectedValue(new Error('timeout'))
  await send()
  await send()
  expect(mocks.send).toHaveBeenCalledOnce()
})
it('rejects a different phone, account or unapproved template',async()=>{
  setup()
  await notifyQrStudent('student','c','01011112222','42')
  await notifyQrStudent('student','c','01012345678','99')
  setup('PENDING')
  await send()
  expect(mocks.send).not.toHaveBeenCalled()
})

it('uses both the applied text and ID for QR registration until a replacement is applied',async()=>{
  setup('APPROVED',null)
  await send()
  expect(mocks.send).not.toHaveBeenCalled()
  setup('APPROVED','previous')
  await send()
  expect(mocks.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({templateId:'previous'}),'01012345678',{})
})
