import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { koreanKakaoMobile } from '@/lib/course-kakao-phone'
import {dispatchAnswerNotice,courseTemplate} from '@/lib/course-retry-delivery'

const mocks = vi.hoisted(() => ({
  template:vi.fn(),recipients:vi.fn(),allowed:vi.fn(),fetch: vi.fn(), getMessages: vi.fn(), claim: vi.fn(), update: vi.fn(), recordUsage: vi.fn(), from: vi.fn(),
}))
vi.mock('@/lib/operational-delivery',()=>({operationalTemplate:mocks.template}))
vi.mock('@/lib/notice-recipients',()=>({noticeRecipients:mocks.recipients,studentNoticeAllowed:mocks.allowed}))
vi.mock('solapi', async (load) => ({
  ...await load<typeof import('solapi')>(),
  SolapiMessageService: class { getMessages = mocks.getMessages },
}))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({ from: mocks.from }),
}))
vi.mock('@/lib/costs/record', () => ({ recordUsage: mocks.recordUsage }))
import { dispatchCourseRetryNotice, dispatchHomeworkNotice, maintainCourseRetryDelivery, solapiDeliveryStatus, pendingNoticeLabel, retryDeliveryLabels } from '@/lib/course-retry-delivery'

it('normalizes a consented Korean Kakao mobile number and rejects missing or unusable numbers', () => {
  expect(koreanKakaoMobile('+82 10-1234-5678')).toBe('01012345678')
  expect(koreanKakaoMobile(' 010-1234-5678 ')).toBe('01012345678')
  expect(koreanKakaoMobile('+821012345678')).toBe('01012345678')
  for (const invalid of [null, 1012345678, '+1 555-555-5555', '02-1234-5678', '01012']) {
    expect(koreanKakaoMobile(invalid)).toBeNull()
  }
})

describe('course retry Alimtalk', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    mocks.recipients.mockResolvedValue([{mobile:'01012345678'}])
    mocks.allowed.mockResolvedValue(true)
    vi.stubEnv('SOLAPI_SENDER','02-1234-5678')
    vi.stubEnv('COURSE_ALIMTALK_RELEASE','approved')
    vi.stubGlobal('fetch',mocks.fetch)
    mocks.from.mockReturnValue({ update: mocks.update })
    for (const key of ['SOLAPI_API_KEY','SOLAPI_API_SECRET','SOLAPI_KAKAO_PF_ID','SOLAPI_VOCAB_RETRY_TEMPLATE_ID']) {
      vi.stubEnv(key,'test')
    }
    mocks.claim.mockResolvedValue({ phone: '01012345678', title: '3주차', mistakes: 2 })
    mocks.update.mockReturnValue({ match: () => ({ eq: () => ({ error: null }) }) })
  })
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  it.each(['homework','mock','vocab'] as const)('selects only the current approved %s revision for the registered teacher',async kind=>{
    vi.stubEnv('COURSE_REVIEW_TEACHER_ID','teacher')
    const latest={n:2,id:'new',channel:'channel',origin:'https://student.chujihye.com',copy:{url:'#{이동경로}'},status:'INSPECTING'}
    const config={latest,approved:{id:'old'}}
    mocks.from.mockImplementation(table=>({select:()=>({match:(keys:Record<string,string>)=>({
      maybeSingle:()=>({data:table==='student'?(keys.id==='student'?{id:keys.id}:null):keys.scope==='review:'+kind?{config}:null})
    })})}))
    const choose=(student='student',channel='channel')=>courseTemplate(kind,student,channel,'old')
    expect(await choose()).toBeUndefined()
    latest.status='APPROVED'
    expect(await choose()).toBeUndefined()
    config.approved.id='new'
    expect(await choose()).toBe('new')
    expect(await choose('other')).toBeUndefined()
    expect(await choose('student','other')).toBeUndefined()
    latest.n=1
    expect(await choose()).toBeUndefined()
    latest.status='REJECTED'
    expect(await choose()).toBeUndefined()
    if(kind!=='mock'){
      Object.assign(config,{live:{...latest,n:2,id:'applied',status:'APPROVED'}})
      expect(await choose()).toBe('applied')
      latest.status='APPROVED'
      expect(await choose()).toBe('applied')
      expect(await choose('student','other')).toBeUndefined()
    }
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('never triggers real notices in a preview deployment',async()=>{
    vi.stubEnv('VERCEL_ENV','preview')
    await dispatchHomeworkNotice('notice','student')
    await dispatchCourseRetryNotice('v','student')
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it.each(['course_membership','class_student','week','none'])('checks enrollment and Kakao membership before a fresh vocabulary claim: %s',async missing=>{
    vi.stubEnv('VERCEL_ENV','production')
    vi.stubEnv('NODE_ENV','production')
    vi.stubEnv('COURSE_REVIEW_TEACHER_ID','teacher')
    if(missing!=='none')mocks.recipients.mockResolvedValue([])
    vi.stubEnv('COURSE_ALIMTALK_RELEASE','')
    const latest={n:2,id:'new',channel:'test',origin:'https://student.chujihye.com',copy:{url:'#{이동경로}'},status:'APPROVED'}
    mocks.from.mockImplementation((table:string)=>{
      const chain=()=>vi.fn().mockReturnThis()
      return {select:chain(),eq:chain(),lte:chain(),is:chain(),match:chain(),not:chain(),update:mocks.update,
        maybeSingle:()=>({data:table===missing?null:{student_id:'s',week_id:'w',class_id:'c',config:{latest,approved:{id:'new'}}}})}
    })
    mocks.fetch.mockResolvedValue(Response.json({messageId:'id',statusCode:'4000'}))
    await dispatchCourseRetryNotice('01234567-1234-1234-1234-123456789abc','s')
    expect(mocks.fetch).toHaveBeenCalledTimes(missing==='none'?1:0)
    expect(mocks.claim).toHaveBeenCalledTimes(missing==='none'?1:0)
    if(missing==='none')expect(JSON.parse(mocks.fetch.mock.calls[0][1].body).message.to).toBe('01012345678')
  })
  it('rechecks eligibility after a claim before sending or counting usage',async()=>{
    mocks.allowed.mockResolvedValue(false)
    await dispatchCourseRetryNotice('test','student')
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.recordUsage).not.toHaveBeenCalled()
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({delivery_status:'skipped'}))
  })
  it('does not need an SMS sender for Kakao-only delivery',()=>{
    vi.stubEnv('SOLAPI_SENDER','')
    expect(pendingNoticeLabel('vocab')).toBe('발송 대기')
  })
  it('labels pending notices as held until the release and the corresponding template are ready', () => {
    vi.stubEnv('SOLAPI_HOMEWORK_TEMPLATE_ID', '')
    expect(pendingNoticeLabel('homework')).toBe('보류 · 미발송')
    expect(retryDeliveryLabels.pending).toBe('발송 대기')
    vi.stubEnv('SOLAPI_HOMEWORK_TEMPLATE_ID', 'test')
    expect(pendingNoticeLabel('homework')).toBe('발송 대기')
    vi.stubEnv('COURSE_ALIMTALK_RELEASE', '')
    expect(retryDeliveryLabels.pending).toBe('보류 · 미발송')
    expect(pendingNoticeLabel('homework')).toBe('보류 · 미발송')
    expect(retryDeliveryLabels.delivered).toBe('전달 완료')
    expect(mocks.fetch).not.toHaveBeenCalled()
    expect(mocks.claim).not.toHaveBeenCalled()
  })
  it('does not claim or send while approval is pending even with credentials',async()=>{
    vi.stubEnv('COURSE_ALIMTALK_RELEASE','')
    await dispatchCourseRetryNotice('test','student')
    await dispatchHomeworkNotice('notice','student')
    expect(mocks.claim).not.toHaveBeenCalled()
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it.each([null,'02-0000-1111','잘못된 번호'])('marks each missing or invalid roster phone as failed without a Kakao fallback: %s',async phone=>{
    const updates:unknown[]=[]
    const q={select:()=>q,eq:()=>q,is:()=>q,match:()=>q,update:(value:unknown)=>{updates.push(value);return q},
      maybeSingle:()=>({data:{revision:1,course_homework_sheet:{revision:1,student_id:'s'}}})}
    mocks.from.mockImplementation((table:string)=>table==='student'?{...q,select:()=>({eq:()=>({maybeSingle:()=>({data:{phone,kakao_phone:'01012345678'}})})})}:q)
    await dispatchHomeworkNotice('notice','s')
    expect(updates).toEqual([{status:'no_phone'}])
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('submits only outstanding homework items to the roster number on recheck',async()=>{
    vi.stubEnv('SOLAPI_HOMEWORK_TEMPLATE_ID','homework')
    const finish=vi.fn().mockReturnValue({error:null})
    mocks.from.mockImplementation((table:string)=>table==='student'
      ? {select:()=>({eq:()=>({maybeSingle:()=>({data:{phone:'010-1234-5678',kakao_phone:'01000000000'}})})})}
      : {select:()=>({eq:()=>({maybeSingle:()=>({data:{revision:1,course_homework_sheet:{revision:1,week_id:'01234567-1234-1234-1234-123456789abc',student_id:'student'}}})})}),
        update:(row:{status:string})=>row.status==='sending'
        ? {eq:()=>({eq:()=>({select:()=>({maybeSingle:()=>({data:{stage:1,items:['듣기']}})})})})}
        : {eq:finish}})
    mocks.fetch.mockResolvedValue(Response.json({messageId:'homework-1',statusCode:'2000'}))
    await dispatchHomeworkNotice('notice','student')
    const message=JSON.parse(mocks.fetch.mock.calls[0][1].body).message
    expect(message.kakaoOptions).toMatchObject({templateId:'homework',variables:{'#{이동경로}':'course?notice=check~01234567-1234-1234-1234-123456789abc','#{확인단계}':'재확인','#{미완료항목}':'듣기'}})
    expect(message.to).toBe('01012345678')
    expect(finish).toHaveBeenCalledWith('id','notice')
  })
  it('blocks a homework notice when the verified account is missing',async()=>{
    vi.stubEnv('SOLAPI_HOMEWORK_TEMPLATE_ID','homework')
    mocks.allowed.mockResolvedValue(false)
    const changes:unknown[]=[]
    const q={select:()=>q,eq:()=>q,update:(v:unknown)=>{changes.push(v);return q},
      maybeSingle:()=>({data:{phone:'01012345678',revision:1,course_homework_sheet:{revision:1,week_id:'w',student_id:'s'}}})}
    mocks.from.mockReturnValue(q)
    await dispatchHomeworkNotice('event','s')
    expect(changes).toEqual([{status:'sending'},{status:'skipped'}])
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('does not send a stale reminder after the sheet was received',async()=>{
    vi.stubEnv('SOLAPI_HOMEWORK_TEMPLATE_ID','homework')
    const stop=vi.fn().mockReturnValue({eq:()=>({eq:()=>({error:null})})})
    mocks.from.mockImplementation((table:string)=>({
      select:()=>({eq:()=>({maybeSingle:()=>({data:table==='student'?{phone:'010-1234-5678',kakao_phone:'01000000000'}:
        {revision:0,course_homework_sheet:{revision:1,week_id:'01234567-1234-1234-1234-123456789abc',student_id:'student'}}})})}),
      update:stop,
    }))
    await dispatchHomeworkNotice('notice','student')
    expect(stop).toHaveBeenCalledWith({status:'superseded'})
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('sends only the consented phone with the approved template and records acceptance separately', async () => {
    mocks.fetch.mockResolvedValue(Response.json({ statusCode: '2000', messageId: 'receipt' }))
    await dispatchCourseRetryNotice('01234567-1234-1234-1234-123456789abc','student-id')
    const [endpoint, request] = mocks.fetch.mock.calls[0]
    expect(endpoint).toBe('https://api.solapi.com/messages/v4/send')
    const [,date,salt,signature] = request.headers.Authorization.match(/^HMAC-SHA256 apiKey=test, date=(.+), salt=([a-f0-9]+), signature=([a-f0-9]+)$/)
    expect(signature).toBe(createHmac('sha256','test').update(date+salt).digest('hex'))
    expect(JSON.parse(request.body).message).toEqual({ type: 'ATA', to: '01012345678', kakaoOptions: {
      pfId: 'test', templateId: 'test', disableSms: true, variables: { '#{이동경로}':'course?notice=vocab~01234567-1234-1234-1234-123456789abc', '#{시험명}': '3주차', '#{오답수}': '2' },
    } })
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ delivery_status: 'accepted', provider_message_id: 'receipt' }))
    expect(['2000','3000','4000','3014','1010','2011',''].map(solapiDeliveryStatus))
      .toEqual(['accepted','accepted','delivered','failed','failed','failed','unknown'])
  })
  it('leaves the notice queued until settings exist and ignores an already claimed notice', async () => {
    vi.stubEnv('SOLAPI_KAKAO_PF_ID','')
    await dispatchCourseRetryNotice('01234567-1234-1234-1234-123456789abc','b')
    expect(mocks.claim).not.toHaveBeenCalled()
    vi.stubEnv('SOLAPI_KAKAO_PF_ID','test')
    mocks.claim.mockResolvedValue(null)
    await dispatchCourseRetryNotice('01234567-1234-1234-1234-123456789abc','b')
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
  it('marks an ambiguous submission for verification without issuing a second request', async () => {
    mocks.fetch.mockRejectedValue(new Error('connection closed'))
    await dispatchCourseRetryNotice('01234567-1234-1234-1234-123456789abc','b')
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({ delivery_status: 'unknown' }))
    expect(mocks.fetch).toHaveBeenCalledTimes(1)
  })
  it.each(['ready','paused','unapproved','changed'])('uses only the first claim and verified question owner (%s)',async mode=>{
    vi.stubEnv('COURSE_REVIEW_TEACHER_ID','owner')
    mocks.template.mockResolvedValue(mode==='unapproved'?undefined:'answer-v1')
    mocks.recipients.mockResolvedValue([mode==='paused'?{reason:'paused'}:{mobile:'01012345678',recipient_role:'student'}])
    mocks.allowed.mockResolvedValue(mode!=='changed')
    const maybeSingle=vi.fn().mockResolvedValueOnce({data:{id:'hold'}}).mockResolvedValue({data:null})
    const q={match:()=>q,is:()=>q,select:()=>q,maybeSingle,eq:()=>q}
    mocks.update.mockReturnValue(q)
    mocks.fetch.mockResolvedValue(Response.json({messageId:'receipt',statusCode:'4000'}))
    for(let i=0;i<2;i++)await dispatchAnswerNotice('question','student','class','version')
    expect(mocks.fetch).toHaveBeenCalledTimes(mode==='ready'?1:0)
    if(mode==='ready'){
      expect(mocks.allowed).toHaveBeenCalledWith('answer','question','student','01012345678')
      expect(JSON.parse(mocks.fetch.mock.calls[0][1].body).message.kakaoOptions).toMatchObject({
        variables:{'#{이동경로}':'questions?question=question'},templateId:'answer-v1',disableSms:true,
      })
      expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({answer_status:'delivered',answer_message_id:'receipt'}))
    }
  })
  it('reconciles accepted messages with final SOLAPI results without sending them again', async () => {
    const checkStatus = vi.fn().mockReturnValue({ error:null })
    mocks.from.mockImplementation((table:string) => table === 'course_session'
      ? { delete: () => ({ lt: () => ({ error:null }) }) }
      : {
        select: () => ({ eq: (_column:string, status:string) => ({ order: () => ({ limit: () => ({
          data: status === 'accepted' ? [{provider_message_id:'id1'},{provider_message_id:'id2'}] : [], error:null,
        }) }) }) }),
        update: (row:{delivery_status:string}) => ({ eq: (_column:string, id:string) => ({
          lt: () => ({error:null}), eq: () => checkStatus(id,row.delivery_status),
        }) }),
      })
    mocks.getMessages.mockResolvedValue({messageList:{id1:{statusCode:'4000'},id2:{statusCode:'3014'}}})
    await maintainCourseRetryDelivery()
    expect(checkStatus.mock.calls).toEqual([['id1','delivered'],['id2','failed']])
    expect(mocks.fetch).not.toHaveBeenCalled()
  })
})
vi.mock('@/lib/services/learning-notices',()=>({claimRetry:mocks.claim}))
