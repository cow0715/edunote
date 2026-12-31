import * as policy from '@/lib/course-channel-policy'
import {smsReleased} from '@/lib/course-otp'
import {it,expect,vi,afterEach} from 'vitest'
import {sendSignupTest} from '@/lib/signup-delivery'
import {invitationRecipient} from '@/lib/invite-delivery'
import {submitCourseAlimtalk} from '@/lib/course-retry-delivery'
import {noticePath} from '@/lib/notice-links'

vi.mock('server-only',()=>({}))
const sms=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/solapi',()=>({sendMessages:sms}))
vi.mock('@/lib/supabase/service',()=>({}))
vi.mock('@/lib/costs/record',()=>({}))
const row={id:'a',name:'테스트',phone:'01011111111',mother_phone:'01022222222',father_phone:'01033333333'}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.unstubAllEnvs();sms.mockReset()})
it.each(['student','mother','father'] as const)('limits signup SMS to one allowed %s and never sends ATA',async role=>{
  const to=invitationRecipient(row,role).phone!
  const path=role==='student'?'join?invite=fake':'join?role=parent&share=fake&guardian='+role
  const origin='https://'+(role==='student'?'student':'parent')+'.example.invalid'
  const network=vi.fn()
  vi.stubGlobal('fetch',network)
  vi.stubEnv('NODE_ENV','development')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://otlyfjciikngdoazjusq.supabase.co')
  vi.stubEnv('SOLAPI_SENDER','0212345678')
  vi.stubEnv('SOLAPI_API_KEY','test')
  vi.stubEnv('SOLAPI_API_SECRET','test')
  vi.stubEnv('COURSE_TEST_PHONE',to)
  vi.stubEnv('COURSE_REVIEW_STUDENT_ORIGIN','https://student.example.invalid')
  vi.stubEnv('COURSE_REVIEW_PARENT_ORIGIN','https://parent.example.invalid')
  vi.stubEnv('COURSE_INVITE_SMS_RELEASE','')
  expect(await sendSignupTest(row,role,'',path)).toBe(false)
  vi.stubEnv('COURSE_INVITE_SMS_RELEASE','approved')
  vi.stubEnv('COURSE_SIGNUP_SMS_RELEASE','approved')
  expect(smsReleased()).toBe(false)
  expect(await sendSignupTest(row,role,'',path)).toBe(false)
  expect(sms).not.toHaveBeenCalled()
  // Preserve the dormant SMS adapter's regression coverage in isolation.
  vi.spyOn(policy,'courseSmsEnabled').mockReturnValue(true)
  for(const success of [true,false]){
    sms.mockResolvedValueOnce([{success}])
    expect(await sendSignupTest(row,role,'',path)).toBe(success)
    expect(sms).toHaveBeenLastCalledWith([expect.objectContaining({phone:to,message:expect.stringContaining(origin+'/'+path)})])
  }
  vi.stubEnv('NODE_ENV','production')
  expect(await sendSignupTest(row,role,'',path)).toBe(false)
  vi.stubEnv('NODE_ENV','development')
  vi.stubEnv('COURSE_TEST_PHONE','01099999999')
  expect(await sendSignupTest(row,role,'',path)).toBe(false)
  expect(sms).toHaveBeenCalledTimes(2)
  expect(network).not.toHaveBeenCalled()
})
it('only opts attendance into provider fallback with separate production approval',async()=>{
  vi.stubEnv('SOLAPI_SENDER','0212345678')
  vi.stubEnv('VERCEL_ENV','production')
  vi.stubEnv('COURSE_ATTENDANCE_SMS_RELEASE','approved')
  const provider=vi.fn(async (_url:string,request:RequestInit)=>Response.json(JSON.parse(String(request.body))))
  vi.stubGlobal('fetch',provider)
  const config={pfId:'test',templateId:'attendance',key:'k',secret:'s'}
  const send=async(attendanceFallback:boolean)=>(await (await submitCourseAlimtalk({...config,attendanceFallback},row.mother_phone,{})).json()).message
  expect(await send(true)).toMatchObject({from:'0212345678',kakaoOptions:{disableSms:false}})
  expect(await send(false)).toMatchObject({kakaoOptions:{disableSms:true}})
  vi.stubEnv('COURSE_ATTENDANCE_SMS_RELEASE','')
  expect(await send(true)).toMatchObject({kakaoOptions:{disableSms:true}})
})
it.each(['student','mother','father'] as const)('never falls back to SMS for %s',async role=>{
  vi.stubEnv('SOLAPI_SENDER','02-1234-5678')
  const to=invitationRecipient(row,role).phone!
  const parent=role!=='student'
  const path=noticePath(parent?'weekly':'homework',undefined,parent?'01234567-1234-1234-1234-123456789abc':undefined).slice(1)
  const config={pfId:'test',templateId:parent?'weekly':'homework',key:'test',secret:'test'}
  for(const outcome of ['talk','failed','unknown']){
    const deliveries:string[]=[]
    const provider=vi.fn(async (_url:string,request:RequestInit)=>{
      const {message}=JSON.parse(String(request.body))
      if(outcome==='unknown')throw Error('timeout')
      deliveries.push(message.type)
      expect(message).not.toHaveProperty('from')
      expect(message.kakaoOptions.disableSms).toBe(true)
      return Response.json({statusCode:outcome==='failed'?'3001':'4000'})
    })
    vi.stubGlobal('fetch',provider)
    const request=submitCourseAlimtalk(config,to,{'#{이동경로}':path})
    if(outcome==='unknown') await expect(request).rejects.toThrow('timeout')
    else expect((await (await request).json()).statusCode).toBe(outcome==='failed'?'3001':'4000')
    expect(provider).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(provider.mock.calls[0][1].body)).message).toMatchObject({to,kakaoOptions:{templateId:config.templateId,variables:{'#{이동경로}':path}}})
    expect(deliveries).toEqual(outcome==='unknown'?[]:['ATA'])
    expect(sms).not.toHaveBeenCalled()
  }
})

it('blocks non-test numbers and other projects before SOLAPI in development',async()=>{
  vi.stubEnv('NODE_ENV','development')
  vi.stubEnv('SOLAPI_SENDER','0212345678')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://otlyfjciikngdoazjusq.supabase.co')
  vi.stubEnv('COURSE_TEST_PHONE',row.phone)
  const network=vi.fn()
  vi.stubGlobal('fetch',network)
  const send=(to:string)=>submitCourseAlimtalk({key:'test',secret:'test',pfId:'test',templateId:'test'},to,{})
  await expect(send(row.mother_phone)).rejects.toThrow()
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://other.invalid')
  await expect(send(row.phone)).rejects.toThrow()
  expect(network).not.toHaveBeenCalled()
})
