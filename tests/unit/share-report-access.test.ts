import { beforeEach, expect, it, vi } from 'vitest'
import { loadReport } from '@/app/api/share/[token]/report'

const mock = vi.hoisted(()=>({resolve:vi.fn(),access:vi.fn(),from:vi.fn()}))
vi.mock('@/lib/supabase/server',()=>({createServiceClient:()=>({from:mock.from})}))
vi.mock('@/lib/question-concept-service',()=>({loadConceptReviews:vi.fn()}))
vi.mock('@/lib/share-access',()=>({
  resolveShareToken:mock.resolve, loadShareAccess:mock.access,
  SHARE_CLOSED_ERROR:'closed', SHARE_EXPIRED_ERROR:'expired', SHARE_NOT_FOUND_ERROR:'not found',
}))

beforeEach(()=>vi.clearAllMocks())
it.each([['expired',410],['not_found',404]] as const)('rejects %s without querying student records',async(status,code)=>{
  mock.resolve.mockResolvedValue({status})
  expect((await loadReport('token',null)).status).toBe(code)
  expect(mock.access).not.toHaveBeenCalled()
  expect(mock.from).not.toHaveBeenCalled()
})
it('rejects closed enrollment before loading a requested period',async()=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student'}})
  mock.access.mockResolvedValue({canView:false})
  expect((await loadReport('token','period')).status).toBe(403)
  expect(mock.from).not.toHaveBeenCalled()
})

vi.mock('@/lib/parent-access',()=>({canReadReport:async()=>false}))
it('does not disclose an active report on possession of a link alone',async()=>{
  mock.resolve.mockResolvedValue({status:'ok',student:{id:'student'}})
  mock.access.mockResolvedValue({canView:true})
  expect((await loadReport('token',null)).status).toBe(401)
  expect(mock.from).not.toHaveBeenCalled()
})
