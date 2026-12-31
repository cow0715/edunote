import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET as purge } from '@/app/api/homepage/maintenance/route'
import { GET as photo } from '@/app/api/homepage/admin/questions/[id]/photo/route'
import { DELETE as erase } from '@/app/api/homepage/admin/questions/[id]/route'

const changeState=vi.hoisted(()=>vi.fn().mockResolvedValue(true))
vi.mock('@/lib/services/question-state',()=>({changeQuestionState:changeState}))
const clients=vi.hoisted(()=>({service:vi.fn(),browser:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:clients.service}))
vi.mock('@/lib/supabase/server',()=>({createClient:clients.browser}))

const id='ab765432-1234-1234-1234-123456789abc'
const file=id+'.webp'
const ctx={params:Promise.resolve({id})}
const origin='https://test.example'
const request=(source=origin)=>new NextRequest(origin+'/api/homepage/admin/questions/'+id,{
  method:'DELETE',headers:{origin:source,'x-homepage':'inbox'},
})
const cron=(secret='test')=>new Request(origin+'/api/homepage/maintenance',{headers:{authorization:'Bearer '+secret}})
const remove=vi.fn()
const download=vi.fn()
const bucket=vi.fn(()=>({remove,download}))
const rpc=vi.fn()
function staff(allowed=true,expiry='2100-01-01T00:00:00Z') {
  const query={
    select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),
    maybeSingle:vi.fn().mockResolvedValueOnce({data:allowed?{auth_id:'teacher'}:null})
      .mockResolvedValueOnce({data:{id,photo:file,photo_expires_at:expiry}}),
  }
  clients.browser.mockResolvedValue({
    auth:{getUser:async()=>({data:{user:{id:'teacher'}}})},from:()=>query,
  })
  return query
}

beforeEach(()=>{
  clients.service.mockReturnValue({rpc,storage:{from:bucket}})
  rpc.mockResolvedValue({data:true})
  vi.stubEnv('HOMEPAGE_ASK_PURGE_ENABLED','true')
  vi.stubEnv('CRON_SECRET','test')
})
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks();rpc.mockReset()})

describe('question inbox permissions',()=>{
  it('checks the editor before using a service credential',async()=>{
    staff(false)
    expect((await photo(request(),ctx)).status).toBe(404)
    staff(false)
    expect((await erase(request(),ctx)).status).toBe(404)
    expect(clients.service).not.toHaveBeenCalled()
  })
  it('denies expired photos even before cleanup runs',async()=>{
    staff(true,'2001-01-01T00:00:00Z')
    expect((await photo(request(),ctx)).status).toBe(404)
    expect(download).not.toHaveBeenCalled()
  })
  it('uses the stored name, never creates a shareable link, and prevents caching',async()=>{
    const query=staff()
    download.mockResolvedValue({data:new Blob(['image'])})
    const response=await photo(request(),ctx)
    expect(query.eq).toHaveBeenCalledWith('id',id)
    expect(download).toHaveBeenCalledWith(file)
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(await response.text()).toBe('image')
  })
  it('denies cross-site deletion and puts an approved request in the queue',async()=>{
    staff()
    expect((await erase(request('https://other.example'),ctx)).status).toBe(403)
    expect(changeState).not.toHaveBeenCalled()
    expect((await erase(request(),ctx)).status).toBe(202)
    expect(changeState).toHaveBeenCalledWith(id,{action:'editor-delete'})
    expect(remove).not.toHaveBeenCalled()
  })
})

describe('homepage-only maintenance',()=>{
  it('does nothing without the retention flag or the cron credential',async()=>{
    vi.stubEnv('HOMEPAGE_ASK_PURGE_ENABLED',undefined)
    expect((await purge(cron())).status).toBe(204)
    vi.stubEnv('HOMEPAGE_ASK_PURGE_ENABLED','true')
    expect((await purge(cron('fake'))).status).toBe(401)
    vi.stubEnv('CRON_SECRET',undefined)
    expect((await purge(cron())).status).toBe(401)
    expect(clients.service).not.toHaveBeenCalled()
  })
  it('only completes tasks without photos if Storage fails',async()=>{
    rpc.mockResolvedValueOnce({data:[{id,photo:file},{id:'second',photo:null}]}).mockResolvedValueOnce({data:[]})
    remove.mockResolvedValueOnce({error:{}})
    expect((await purge(cron())).status).toBe(503)
    expect(rpc).toHaveBeenCalledTimes(3)
    expect(rpc).toHaveBeenLastCalledWith('homepage_purge_finish',{p_id:'second',p_photo:null})
  })
  it('removes due photos and confirmed orphans in the private bucket before finishing',async()=>{
    const other='12345678-1234-1234-1234-123456789abc.webp'
    rpc.mockResolvedValueOnce({data:[{id,photo:file}]}).mockResolvedValueOnce({data:[{photo:other}]})
    remove.mockResolvedValueOnce({error:null})
    expect((await purge(cron())).status).toBe(204)
    expect(bucket).toHaveBeenCalledWith('homepage-inquiries')
    expect(remove).toHaveBeenCalledWith([file,other])
    expect(rpc).toHaveBeenLastCalledWith('homepage_purge_finish',{p_id:id,p_photo:file})
  })
  it('leaves invalid file references unprocessed',async()=>{
    rpc.mockResolvedValueOnce({data:[{id,photo:'not-a-photo'}]}).mockResolvedValueOnce({data:[]})
    expect((await purge(cron())).status).toBe(503)
    expect(remove).not.toHaveBeenCalled()
  })
})
