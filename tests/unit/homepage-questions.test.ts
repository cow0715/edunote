import {createHash} from 'node:crypto'
import {afterEach, expect, it, vi} from 'vitest'
import {NextRequest} from 'next/server'
import {GET, POST} from '@/app/api/homepage/questions/route'

vi.mock('server-only',()=>({}))
const service=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/supabase/service',()=>({createServiceClient:service}))
afterEach(()=>{vi.unstubAllEnvs();service.mockReset()})
const url='https://example.com/api/homepage/questions'
it('keeps the board closed without the course integration',async()=>{
  vi.stubEnv('COURSE_KAKAO_REST_KEY','')
  expect(await (await GET(new NextRequest(url))).json()).toEqual({login:false})
  const r=await POST(new NextRequest(url,{method:'POST',headers:{origin:'https://example.com','x-homepage':'ask'}}))
  expect(r.status).toBe(503)
  expect(service).not.toHaveBeenCalled()
})
it('rejects cross-site submissions before authentication',async()=>{
  expect((await POST(new NextRequest(url,{method:'POST',headers:{origin:'https://elsewhere.com','x-homepage':'ask'}}))).status).toBe(403)
  expect(service).not.toHaveBeenCalled()
})
it('accepts a Kakao session without a student membership and ignores client ownership and approval',async()=>{
  for (const key of ['COURSE_KAKAO_REST_KEY', 'HOMEPAGE_ASK_REDIRECT_URI', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) vi.stubEnv(key, 'test')
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'true')
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED', 'true')
  const token = 'a'.repeat(43)
  const owner = 'b'.repeat(64)
  const digest = (value: string) => createHash('sha256').update(value).digest('hex')
  const rpc = vi.fn().mockResolvedValue({data:true, error:null})
  const table = {select:()=>table,eq:()=>table,gt:()=>table,maybeSingle:async()=>({data:{owner_key:owner}}),gte:async()=>({count:0})}
  const from = vi.fn(()=>table)
  service.mockReturnValue({from,rpc,storage:{from:()=>({})}})
  const body = new FormData()
  for (const [key,value] of Object.entries({category:'학습',title:'질문',body:'공부 방법',owner_key:'bad',published:'yes'})) body.set(key,value)
  const req = new NextRequest(url, {method:'POST',headers:{
    origin:'https://example.com', 'x-homepage':'ask', cookie:'edunote_ask='+token,
    'x-ask-nonce':digest('homepage-ask-write:'+token),
  },body})
  expect((await POST(req)).status).toBe(201)
  expect(from).not.toHaveBeenCalledWith('course_membership')
  expect(rpc).toHaveBeenCalledWith('homepage_submit_question',{
    p_token_hash:digest(token),p_owner:owner,p_category:'학습',p_title:'질문',
    p_body:'공부 방법',p_photo:null,p_public:false,
  })
})
