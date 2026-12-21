import {it,expect,vi,afterEach} from 'vitest'
import sharp from 'sharp'
import {attachBanner,uploadBanner,reviewTalk} from '@/components/course/review-actions'
import {defaults} from '@/lib/notice-center'
import {copyFor,type Review} from '@/lib/talk-review'

const owner=vi.hoisted(()=>vi.fn())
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
