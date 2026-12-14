import {afterEach, expect, it, vi} from 'vitest'
import {NextRequest} from 'next/server'
import {GET, POST} from '@/app/api/homepage/questions/route'

const service=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/supabase/service',()=>({createServiceClient:service}))
afterEach(()=>{vi.unstubAllEnvs();service.mockReset()})
const url='https://example.com/api/homepage/questions'
it('keeps the board closed without the course integration',async()=>{
  vi.stubEnv('COURSE_KAKAO_REST_KEY','')
  expect(await (await GET(new NextRequest(url))).json()).toEqual({login:false})
  const r=await POST(new NextRequest(url,{method:'POST',headers:{origin:'https://example.com','x-homepage':'ask'}}))
  expect(r.status).toBe(401)
  expect(service).not.toHaveBeenCalled()
})
it('rejects cross-site submissions before authentication',async()=>{
  expect((await POST(new NextRequest(url,{method:'POST',headers:{origin:'https://elsewhere.com','x-homepage':'ask'}}))).status).toBe(403)
  expect(service).not.toHaveBeenCalled()
})
it('accepts a Kakao session without a student membership and ignores client ownership and approval',async()=>{
  for(const k of ['COURSE_KAKAO_REST_KEY','COURSE_KAKAO_REDIRECT_URI','SUPABASE_SERVICE_ROLE_KEY'])vi.stubEnv(k,'test')
  const insert=vi.fn().mockResolvedValue({error:null})
  const table={select:()=>table,eq:()=>table,gt:()=>table,maybeSingle:async()=>({data:{kakao_id:'123'}}),gte:async()=>({count:0}),insert}
  const from=vi.fn(()=>table)
  service.mockReturnValue({from,storage:{from:()=>({})}})
  const body=new FormData()
  for(const [key,val] of Object.entries({category:'학습',title:'질문',body:'공부 방법',owner_key:'bad',published:'yes'}))body.set(key,val)
  const req=new NextRequest(url,{method:'POST',headers:{origin:'https://example.com','x-homepage':'ask',cookie:'edunote_course=test'},body})
  expect((await POST(req)).status).toBe(201)
  expect(from).not.toHaveBeenCalledWith('course_membership')
  expect(insert.mock.calls[0][0]).toEqual({owner_key:expect.stringMatching(/^[a-f0-9]{64}$/),category:'학습',title:'질문',body:'공부 방법',requested_public:false,photo:null})
})
