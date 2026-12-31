import {it,expect,vi,afterEach} from 'vitest'
import sharp from 'sharp'
import {attachBanner,uploadBanner,reviewTalk,reviewOptions} from '@/components/course/review-actions'
import {defaults} from '@/lib/notice-center'
import {copyFor,type Review} from '@/lib/talk-review'

const owner=vi.hoisted(()=>vi.fn())
vi.mock('server-only',()=>({}))
vi.mock('@/components/course/notice-data',()=>({noticeOwner:owner}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs()})
const copy=copyFor(defaults(),'mock')
it('blocks external calls even for a direct action while held',async()=>{
  const api=vi.fn()
  vi.stubGlobal('fetch',api)
  owner.mockResolvedValue({teacher:'t'})
  vi.stubEnv('COURSE_ALIMTALK_REVIEW_RELEASE','')
  expect(await reviewTalk('mock','submit',0,copy,'003001','')).toContain('잠겨')
  expect(api).not.toHaveBeenCalled()
})
it('registers once, requests inspection, then binds approval on refresh without sending',async()=>{
  vi.stubEnv('COURSE_REVIEW_STUDENT_ORIGIN','https://student.example.org')
  const responses=['PENDING','INSPECTING','APPROVED']
  const api=vi.fn(async(url:string)=>url.endsWith('/categories')?Response.json([{code:'003001',name:'주문/결제'}]):Response.json({status:responses.shift(),templateId:'TP1',channelId:'CH1',content:copy.content}))
  vi.stubGlobal('fetch',api)
  for(const [k,v] of Object.entries({COURSE_ALIMTALK_REVIEW_RELEASE:'approved',COURSE_REVIEW_TEACHER_ID:'t',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy',SOLAPI_KAKAO_PF_ID:'CH1'}))vi.stubEnv(k,v)
  type Row={config:Review,updated_at:string}
  const rows:Row[]=[]
  function save(row:Row){rows.push(row);return table}
  const table={select:()=>table,match:()=>table,eq:()=>table,insert:save,update:save,
    maybeSingle:()=>({data:rows.at(-1)}),single:()=>({data:rows.at(-1)})}
  owner.mockResolvedValue({teacher:'t',db:{from:()=>table}})
  expect(await reviewTalk('mock','submit',0,copy,'003001','')).toBe('')
  expect(rows.at(-1)?.config.latest.status).toBe('INSPECTING')
  expect(await reviewTalk('mock','submit',0,copy,'003001','')).toContain('새로고침')
  vi.stubEnv('COURSE_ALIMTALK_REVIEW_RELEASE','held')
  expect(await reviewTalk('mock','refresh',1,copy,'003001','')).toBe('')
  expect(rows.at(-1)?.config.approved?.id).toBe('TP1')
  const root='https://api.solapi.com/kakao/v2/templates'
  expect(api.mock.calls).toEqual([[root+'/categories',expect.objectContaining({method:'GET'})],[root,expect.objectContaining({method:'POST'})],[root+'/TP1/inspection',expect.objectContaining({method:'PUT'})],[root+'/TP1',expect.objectContaining({method:'GET'})]])
})

it('validates ATA images locally and uploads only on explicit request',async()=>{
  const api=vi.fn(async()=>Response.json({fileId:'ST01'}))
  vi.stubGlobal('fetch',api)
  for(const [key,value] of Object.entries({COURSE_REVIEW_TEACHER_ID:'t',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy'}))vi.stubEnv(key,value)
  let asset:unknown
  const table={upsert:(rows:{config:unknown}[])=>{asset=rows[1].config;expect(rows[0].config).toEqual(defaults());return {}},select:()=>table,match:()=>table,single:()=>({data:{config:asset}}),update:()=>table,eq:()=>table}
  owner.mockResolvedValue({teacher:'t',db:{from:()=>table}})
  const data=new FormData()
  for(const width of [600,800]){
    const png=await sharp({create:{width,height:400,channels:3,background:'white'}}).png().toBuffer()
    data.set('file',new File([new Uint8Array(png)],'banner.png'))
    const result=await attachBanner('answer',data,defaults())
    if(width===600)expect(result).toBeNull()
    else{
      expect(api).not.toHaveBeenCalled()
      expect((await uploadBanner('answer',result!.src))?.id).toBe('ST01')
      expect(api).toHaveBeenCalledWith('https://api.solapi.com/storage/v1/files',expect.objectContaining({method:'POST'}))
    }
  }
  data.set('remove','yes')
  expect((await attachBanner('answer',data,defaults()))?.src).toBe('')
  expect(api).toHaveBeenCalledTimes(1)
})

it('applies an approved attendance template on import',async()=>{
  const {existingTemplates}=await import('@/components/course/review-actions')
  const {messageCopy}=await import('@/lib/operational-talk')
  const attendance=messageCopy('attendance')
  for(const [k,v] of Object.entries({COURSE_ALIMTALK_REVIEW_RELEASE:'approved',COURSE_REVIEW_TEACHER_ID:'t',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy',SOLAPI_KAKAO_PF_ID:'CH1'}))vi.stubEnv(k,v)
  const approved={templateId:'TP1',channelId:'CH1',status:'APPROVED',messageType:'BA',emphasizeType:'NONE',categoryCode:'003001',content:attendance.content}
  const api=vi.fn(async(url:string)=>Response.json(url.endsWith('/TP1')?approved:{templateList:[approved,{...approved,channelId:'CH2'},{...approved,content:'지원하지 않는 문구'}]}))
  vi.stubGlobal('fetch',api)
  const rows:{config:Review,updated_at:string}[]=[]
  function save(row:typeof rows[number]){rows.push(row);return table}
  const table={select:()=>table,match:()=>table,eq:()=>table,insert:save,update:save,
    maybeSingle:()=>({data:rows.at(-1)}),single:()=>({data:rows.at(-1)})}
  owner.mockResolvedValue({teacher:'t',db:{from:()=>table}})
  expect(await existingTemplates('attendance')).toEqual([{id:'TP1',status:'APPROVED',copy:attendance}])
  expect(await reviewTalk('attendance','import',0,attendance,'','','TP1')).toBe('')
  expect(rows.at(-1)?.config.live?.id).toBe('TP1')
  expect(api.mock.calls.map(([url])=>url)).toEqual([
    'https://api.solapi.com/kakao/v2/templates?channelId=CH1&limit=100',
    'https://api.solapi.com/kakao/v2/templates/TP1',
  ])
})

it.each(['invite','guardian','homework','vocab'] as const)('auto-applies validated approvals and verifies rollback for %s',async key=>{
  const {registration}=await import('@/lib/talk-review')
  const student='https://student.chujihye.com',parent='https://parent.chujihye.com'
  const origin=key==='guardian'?parent:student
  for(const [k,value] of Object.entries({COURSE_REVIEW_STUDENT_ORIGIN:student,COURSE_REVIEW_PARENT_ORIGIN:parent,COURSE_ALIMTALK_REVIEW_RELEASE:'approved',COURSE_REVIEW_TEACHER_ID:'t',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy',SOLAPI_KAKAO_PF_ID:'CH'}))vi.stubEnv(k,value)
  const copy=copyFor(defaults(),key)
  if(key==='invite'||key==='guardian'){
    copy.content='수강 등록이 완료되었습니다.'
    copy.url=origin+'/login'
  }
  const latest={copy,n:2,category:'003001',id:'T2',status:'INSPECTING' as const,origin,channel:'CH',image:''}
  const live={...latest,status:'APPROVED' as const,id:'T1',n:1,copy:{...copy,content:copy.content+' 이전'}}
  const rows:{config:Review,updated_at:string}[]=[{config:{latest,live},updated_at:new Date().toISOString()}]
  function save(row:typeof rows[number]){rows.push(row);return table}
  const table={select:()=>table,match:()=>table,eq:()=>table,update:save,
    maybeSingle:()=>({data:rows.at(-1)}),single:()=>({data:rows.at(-1)})}
  owner.mockResolvedValue({teacher:'t',db:{from:()=>table}})
  const remote={...registration(key,latest,'CH',origin),templateId:'T2',status:'APPROVED'}
  const api=vi.fn(async()=>Response.json(remote))
  vi.stubGlobal('fetch',api)
  const restore=()=>reviewTalk(key,'restore',2,live.copy,live.category,'','T1')
  expect(await restore()).toBeTruthy()
  expect(api).not.toHaveBeenCalled()
  const button=remote.buttons[0]
  const link=button.linkMo
  button.linkMo='https://other.example.org'
  expect(await reviewTalk(key,'refresh',2,copy,latest.category,'')).toBe('')
  expect(rows.at(-1)?.config.live?.id).toBe('T1')
  button.linkMo=link
  expect(await reviewTalk(key,'refresh',2,copy,latest.category,'')).toBe('')
  expect(rows.at(-1)?.config.live?.id).toBe('T2')
  expect(await restore()).toBeTruthy()
  expect(rows.at(-1)?.config.live?.id).toBe('T2')
  remote.templateId='T1'
  remote.content=live.copy.content
  expect(await restore()).toBe('')
  expect(rows.at(-1)?.config.live?.id).toBe('T1')
  expect(await reviewTalk(key,'refresh',2,copy,latest.category,'')).toBeTruthy()
  expect(rows.at(-1)?.config.live?.id).toBe('T1')
})

it('uses the packaged weekly image only when no custom image exists',async()=>{
  const request=vi.fn()
  vi.stubGlobal('fetch',request)
  let config:unknown=null
  const table={select:()=>table,match:()=>table,maybeSingle:()=>({data:config?{config}:null})}
  owner.mockResolvedValue({teacher:'test-only',db:{from:()=>table}})
  const weekly=await reviewOptions('weekly')
  expect(weekly.asset).toMatchObject({src:'/course/weekly-report.jpg',id:''})
  expect((await reviewOptions('material')).asset).toBeNull()
  config={src:'data:image/jpeg;base64,example',id:'custom'}
  expect((await reviewOptions('weekly')).asset).toEqual(config)
  expect(request).not.toHaveBeenCalled()
})

it('passes the packaged JPEG to the mocked storage API only on confirmed weekly upload',async()=>{
  for(const [key,value] of Object.entries({COURSE_REVIEW_TEACHER_ID:'t',SOLAPI_API_KEY:'dummy',SOLAPI_API_SECRET:'dummy'}))vi.stubEnv(key,value)
  const insert=vi.fn().mockResolvedValue({error:null})
  const table={select:()=>table,match:()=>table,maybeSingle:()=>({data:null}),insert}
  owner.mockResolvedValue({teacher:'t',db:{from:()=>table}})
  const api=vi.fn(async (_path:string,options:RequestInit)=>{
    const payload=JSON.parse(String(options.body))
    const bytes=Buffer.from(payload.file,'base64')
    expect(payload.type).toBe('ATA')
    expect(bytes.length).toBeLessThan(500*1024)
    expect(await sharp(bytes).metadata()).toMatchObject({width:800,height:400,format:'jpeg'})
    return Response.json({fileId:'test_report'})
  })
  vi.stubGlobal('fetch',api)
  expect(await uploadBanner('weekly','/wrong.jpg')).toBeNull()
  expect(api).not.toHaveBeenCalled()
  expect((await uploadBanner('weekly','/course/weekly-report.jpg'))?.id).toBe('test_report')
  expect(api).toHaveBeenCalledExactlyOnceWith('https://api.solapi.com/storage/v1/files',expect.objectContaining({method:'POST'}))
  expect(insert).toHaveBeenCalledOnce()
})
