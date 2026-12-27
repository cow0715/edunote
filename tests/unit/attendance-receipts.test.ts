import { afterEach,expect,it,vi } from 'vitest'
import { syncAttendanceReceipts } from '@/lib/attendance-receipts'

const mocks=vi.hoisted(()=>({rpc:vi.fn(),getMessages:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({rpc:mocks.rpc})}))
vi.mock('solapi',()=>({SolapiMessageService:class {getMessages=mocks.getMessages}}))
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()})
function setup(){
  vi.stubEnv('VERCEL_ENV','production')
  vi.stubEnv('SOLAPI_API_KEY','test')
  vi.stubEnv('SOLAPI_API_SECRET','test')
  mocks.rpc.mockResolvedValueOnce({data:['a','b','c','d','e','f'].map(mid=>({mid,overdue:mid==='e',fallback:mid==='f'}))}).mockResolvedValue({error:null})
}
it('settles only final messages and flags overdue receipts for manual review',async()=>{
  setup()
  mocks.getMessages.mockResolvedValue({messageList:{a:{statusCode:'4000'},b:{statusCode:'3107'},c:{statusCode:'3000'},d:{statusCode:'2000'},f:{statusCode:'3107'}}})
  await syncAttendanceReceipts()
  expect(mocks.rpc).toHaveBeenLastCalledWith('apply_attendance_receipts',{results:[{mid:'a',state:'delivered'},{mid:'b',state:'failed'},{mid:'e',state:'unknown'}]})
})
it('does not overwrite a pending result on network failure',async()=>{
  setup()
  mocks.getMessages.mockRejectedValue(Error('timeout'))
  await expect(syncAttendanceReceipts()).rejects.toThrow('timeout')
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
})
