import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {syncTalkReviews} from '@/lib/talk-sync'
import {messageCopy,studentOrigin} from '@/lib/operational-talk'
import {channelKeys,type Channel} from '@/lib/notice-dashboard'
import {defaults} from '@/lib/notice-center'
import {copyFor,registration,type Review,type Version} from '@/lib/talk-review'
import {isOperational} from '@/lib/operational-talk'
import {switchVersion} from '@/lib/talk-application'
import {POST} from '@/app/api/cron/talk-reviews/route'

const mocks=vi.hoisted(()=>({from:vi.fn(),verify:vi.fn(),rpc:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({from:mocks.from,rpc:mocks.rpc})}))
vi.mock('jose',()=>({createRemoteJWKSet:vi.fn(),jwtVerify:mocks.verify}))

const parent='https://parent.chujihye.com'
function pending(key:Channel){
  const origin=['guardian','again','weekly','absent'].includes(key)?parent:studentOrigin
  const copy=isOperational(key)?messageCopy(key):copyFor(defaults(),key)
  if(key==='invite'||key==='guardian'){
    copy.content='로그인 안내'
    copy.url=origin+'/login'
  }
  const latest:Version={n:2,id:key,category:'003001',copy,image:copy.format==='image'?'WEEKLY_1':'',origin,channel:'CH',status:'INSPECTING'}
  const live:Version={...latest,id:key+'-old',n:1,status:'APPROVED'}
  return {latest,live}
}
beforeEach(()=>{
  for(const [k,v] of Object.entries({VERCEL_ENV:'production',COURSE_REVIEW_STUDENT_ORIGIN:studentOrigin,COURSE_REVIEW_PARENT_ORIGIN:parent,
    COURSE_REVIEW_TEACHER_ID:'owner',COURSE_ALIMTALK_REVIEW_RELEASE:'approved',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy',SOLAPI_KAKAO_PF_ID:'CH'}))vi.stubEnv(k,v)
})
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();vi.resetAllMocks()})

function setup(){
  const rows=channelKeys.map(key=>({scope:'review:'+key,config:pending(key) as Review,updated_at:'2026-10-01T00:00:00Z'}))
  const writes=vi.fn()
  const upsert=vi.fn(({scope,config}:{scope:string;config:Review})=>{
    if(!rows.some(row=>row.scope===scope))rows.push({scope,config,updated_at:new Date().toISOString()})
    return {}
  })
  mocks.from.mockImplementation(()=>({
    upsert,
    select:()=>({eq:()=>({in:()=>({data:rows})})}),
    update:({config}:{config:Review})=>({match:(match:{scope:string;updated_at:string})=>{
      writes(match)
      const row=rows.find(r=>r.scope===match.scope&&r.updated_at===match.updated_at)
      if(row)row.config=config
      return {}
    }}),
  }))
  const api=vi.fn(async(url:string)=>{
    const key=url.split('/').at(-1) as Channel
    const {latest}=pending(key)
    return Response.json({...registration(key,latest,'CH',latest.origin!),templateId:key,status:'APPROVED'})
  })
  vi.stubGlobal('fetch',api)
  return {rows,writes,api,upsert}
}
it('switches all senders once and never overwrites a restoration or paused settings',async()=>{
  const {rows,writes,api}=setup()
  await syncTalkReviews()
  expect(writes).toHaveBeenCalledTimes(channelKeys.length)
  for(const {scope,config} of rows){
    expect(config.live?.id).toBe(scope.slice(7))
    expect(config.history?.[0].id).toBe(scope.slice(7)+'-old')
  }
  for(const row of rows)row.config=switchVersion(row.config,row.config.history![0],false)
  await syncTalkReviews()
  expect(api).toHaveBeenCalledTimes(channelKeys.length)
  expect(writes).toHaveBeenCalledTimes(channelKeys.length)
  expect(mocks.from.mock.calls.every(([table])=>table==='course_notice_settings')).toBe(true)
})
it('isolates a failed request, retains the old sender and retries only the failed template',async()=>{
  const {rows,api}=setup()
  api.mockRejectedValueOnce(Error('timeout'))
  await expect(syncTalkReviews()).rejects.toThrow()
  expect(rows[0].config.live?.n).toBe(1)
  expect(rows[1].config.live?.n).toBe(2)
  await syncTalkReviews()
  expect(api).toHaveBeenCalledTimes(channelKeys.length+1)
  expect(rows[0].config.live?.n).toBe(2)
})
it('checks workflow identity and ignores previews',async()=>{
  const {api}=setup()
  const req=new Request('https://admin.chujihye.com/api/cron/talk-reviews',{method:'POST',headers:{authorization:'Bearer token'}})
  const payload={repository:'cow0715/edunote',ref:'refs/heads/main',workflow_ref:'cow0715/edunote/.github/workflows/talk-reviews.yml@refs/heads/main',event_name:'schedule'}
  mocks.verify.mockResolvedValueOnce({payload:{...payload,ref:'refs/heads/other'}})
    .mockResolvedValueOnce({payload}).mockResolvedValue({payload:{...payload,event_name:'workflow_dispatch'}})
  expect((await POST(req)).status).toBe(401)
  expect((await POST(req)).status).toBe(401)
  expect(api).not.toHaveBeenCalled()
  expect((await POST(req)).status).toBe(204)
  vi.stubEnv('VERCEL_ENV','preview')
  expect((await POST(req)).status).toBe(404)
})

it('only accepts a fresh DB ticket for ordinary scheduled sync',async()=>{
  const {api}=setup()
  const ticket='a'.repeat(64)
  const req=(suffix='')=>new Request('https://admin.chujihye.com/api/cron/talk-reviews'+suffix,
    {method:'POST',headers:{authorization:'Bearer tick.'+ticket}})
  for(const q of ['?import=1','?verify=1','?submit=answer-v1','?submit=attendance-v1']){
    expect((await POST(req(q))).status).toBe(401)
  }
  vi.stubEnv('VERCEL_ENV','preview')
  expect((await POST(req())).status).toBe(404)
  expect(mocks.rpc).not.toHaveBeenCalled()
  vi.stubEnv('VERCEL_ENV','production')
  mocks.rpc.mockResolvedValueOnce({error:{}}).mockResolvedValueOnce({data:true}).mockResolvedValue({data:false})
  expect((await POST(req())).status).toBe(503)
  expect(api).not.toHaveBeenCalled()
  expect((await POST(req())).status).toBe(204)
  expect(mocks.rpc).toHaveBeenCalledWith('claim_talk_review_tick',{p_ticket:ticket})
  expect(api).toHaveBeenCalled()
  api.mockClear()
  expect((await POST(req())).status).toBe(401)
  expect(api).not.toHaveBeenCalled()
  expect(mocks.verify).not.toHaveBeenCalled()
})

it('checks the production channel and templates read-only even with no pending reviews',async()=>{
  const {writes}=setup()
  const api=vi.fn(async(url:string)=>Response.json(url.endsWith('/channels/CH')?{channelId:'CH'}:{templateList:[]}))
  vi.stubGlobal('fetch',api)
  mocks.verify.mockResolvedValue({payload:{repository:'cow0715/edunote',ref:'refs/heads/main',workflow_ref:'cow0715/edunote/.github/workflows/talk-reviews.yml@refs/heads/main',event_name:'push'}})
  const request=(query:string)=>new Request('https://admin.chujihye.com/api/cron/talk-reviews'+query,{method:'POST',headers:{authorization:'Bearer token'}})
  expect((await POST(request(''))).status).toBe(401)
  expect(await (await POST(request('?verify=1'))).json()).toEqual({status:'ready'})
  expect(api).toHaveBeenCalledTimes(2)
  expect(writes).not.toHaveBeenCalled()
  vi.stubEnv('COURSE_ALIMTALK_REVIEW_RELEASE','')
  expect(await (await POST(request('?verify=1'))).json()).toEqual({status:'review-locked'})
})

it('imports both exact legacy senders once without overwriting concurrent edits',async()=>{
  const {rows,api,upsert}=setup()
  rows.length=0
  vi.stubEnv('SOLAPI_ATTENDANCE_TEMPLATE_ID','attendance')
  vi.stubEnv('SOLAPI_ATTENDANCE_CORRECTION_TEMPLATE_ID','correction')
  await syncTalkReviews()
  expect(rows).toHaveLength(2)
  for(const key of ['attendance','correction' ] as const){
    const config=rows.find(row=>row.scope==='review:'+key)!.config
    expect(config.live).toMatchObject({n:1,id:key,copy:messageCopy(key),status:'APPROVED'})
    expect(config.latest).toEqual(config.live)
    expect(config.approved).toEqual(config.live)
    expect(upsert).toHaveBeenCalledWith({teacher_id:'owner',scope:'review:'+key,config},
      {onConflict:'teacher_id,scope',ignoreDuplicates:true})
  }
  await syncTalkReviews()
  expect(api).toHaveBeenCalledTimes(2)
  expect(upsert).toHaveBeenCalledTimes(2)
})

it.each([{status:'INSPECTING'},{channelId:'other'},{templateId:'other'},{isDeleted:true},{content:'invalid'}])(
  'leaves the original sender alone on failed import %j',async invalid=>{
    const {rows,api,upsert}=setup()
    rows.length=0
    vi.stubEnv('SOLAPI_ATTENDANCE_TEMPLATE_ID','attendance')
    api.mockResolvedValueOnce(Response.json({...registration('attendance',pending('attendance').latest,'CH',studentOrigin),
      templateId:'attendance',status:'APPROVED',...invalid}))
    await expect(syncTalkReviews()).rejects.toThrow()
    expect(upsert).not.toHaveBeenCalled()
    await syncTalkReviews()
    expect(upsert).toHaveBeenCalledTimes(1)
  })

it('limits discovery to explicit manual imports and checks the unique candidate again',async()=>{
  const {rows,api,upsert}=setup()
  rows.length=0
  const template=(key:'attendance'|'correction')=>({
    ...registration(key,pending(key).latest,'CH',studentOrigin),templateId:key,status:'APPROVED',
  })
  const payload={repository:'cow0715/edunote',ref:'refs/heads/main',workflow_ref:'cow0715/edunote/.github/workflows/talk-reviews.yml@refs/heads/main'}
  const req=new Request('https://admin.chujihye.com/api/cron/talk-reviews?import=1',{method:'POST',headers:{authorization:'Bearer token'}})
  mocks.verify.mockResolvedValueOnce({payload:{...payload,event_name:'schedule'}})
    .mockResolvedValue({payload:{...payload,event_name:'workflow_dispatch'}})
  expect((await POST(req)).status).toBe(401)
  await syncTalkReviews()
  expect(api).not.toHaveBeenCalled()
  api.mockResolvedValueOnce(Response.json({templateList:[template('attendance'),template('correction')],nextKey:'next'}))
    .mockResolvedValueOnce(Response.json({templateList:[{...template('attendance'),templateId:'duplicate'},
      {...template('correction'),channelId:'other'}]}))
  expect(await (await POST(req)).json()).toEqual({report:{attendance:'ambiguous',correction:'processed'}})
  expect(upsert).toHaveBeenCalledTimes(1)
  expect(rows[0].config.live?.id).toBe('correction')
  expect(api).toHaveBeenCalledTimes(3)
})

it('requires a manual dispatch and verifies the two first submissions without duplicate registration',async()=>{
  const req=new Request('https://admin.chujihye.com/api/cron/talk-reviews?submit=attendance-v1',{method:'POST',headers:{authorization:'Bearer token'}})
  const payload={repository:'cow0715/edunote',ref:'refs/heads/main',workflow_ref:'cow0715/edunote/.github/workflows/talk-reviews.yml@refs/heads/main'}
  mocks.verify.mockResolvedValueOnce({payload:{...payload,event_name:'schedule'}})
    .mockResolvedValue({payload:{...payload,event_name:'workflow_dispatch'}})
  expect((await POST(req)).status).toBe(401)
  const saved=new Map<string,{config:Review;updated_at:string}>()
  mocks.from.mockImplementation(()=>{
    let scope=''
    const write=(row:{config:Review;updated_at:string;scope?:string})=>{
      const q={match:(match:{scope:string})=>{scope=match.scope;return q},eq:()=>q,select:()=>q,
        single:()=>{saved.set(row.scope??scope,row);return {data:row}}}
      return q
    }
    return {insert:write,update:write,select:()=>({match:(match:{scope:string})=>({maybeSingle:()=>({data:saved.get(match.scope)})})})}
  })
  const approvedCopy=messageCopy('attendance')
  const templates=[{...registration('attendance',{...pending('attendance').latest,copy:approvedCopy},'CH',studentOrigin),status:'PENDING',templateId:'A'}]
  const api=vi.fn(async(url:string,options:RequestInit)=>{
    if(url.endsWith('/categories'))return Response.json([{code:'003001',name:'출결'},{code:'004001',name:'교육'}])
    if(url.includes('?'))return Response.json({templateList:templates})
    if(options.method==='POST'){
      const item={...JSON.parse(String(options.body)),status:'PENDING',templateId:templates.length===1?'B':'C'}
      templates.push(item)
      return Response.json(item)
    }
    const t=templates.find(item=>url.includes('/'+item.templateId))!
    if(options.method==='PUT')t.status='INSPECTING'
    return Response.json(t)
  })
  vi.stubGlobal('fetch',api)
  for(let i=0;i<2;i++)expect(await (await POST(req)).json()).toEqual({report:{attendance:'INSPECTING',correction:'INSPECTING'}})
  expect(api.mock.calls.filter(([,o])=>o.method==='POST')).toHaveLength(1)
  expect(api.mock.calls.filter(([,o])=>o.method==='PUT')).toHaveLength(2)
  expect(saved.get('review:correction')?.config.latest.copy).toEqual(messageCopy('correction'))
  const answer=new Request(req.url.replace('attendance-v1','answer-v1'),req)
  for(let i=0;i<2;i++)expect(await (await POST(answer)).json()).toEqual({report:{answer:'INSPECTING'}})
  expect(saved.get('review:answer')?.config.latest.copy).toEqual(messageCopy('answer'))
  expect(api.mock.calls.filter(([,o])=>o.method==='PUT')).toHaveLength(3)
})
