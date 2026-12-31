import { afterEach,expect,it,vi } from 'vitest'
import { syncAttendanceReceipts } from '@/lib/attendance-receipts'

const mocks=vi.hoisted(()=>({claim:vi.fn(),apply:vi.fn(),getMessages:vi.fn()}))
vi.mock('server-only',()=>({}))

vi.mock('solapi',()=>({SolapiMessageService:class {getMessages=mocks.getMessages}}))
afterEach(()=>{vi.unstubAllEnvs();vi.resetAllMocks()})
function setup(){
  vi.stubEnv('COURSE_REVIEW_TEACHER_ID','teacher')
  vi.stubEnv('VERCEL_ENV','production')
  vi.stubEnv('SOLAPI_API_KEY','test')
  vi.stubEnv('SOLAPI_API_SECRET','test')
  mocks.claim.mockResolvedValueOnce(['a','b','c','d','e','f'].map(mid=>({mid,overdue:mid==='e',fallback:mid==='f'})))
}
it('settles only final messages and flags overdue receipts for manual review',async()=>{
  setup()
  mocks.getMessages.mockResolvedValue({messageList:{a:{statusCode:'4000'},b:{statusCode:'3107'},c:{statusCode:'3000'},d:{statusCode:'2000'},f:{statusCode:'3107'}}})
  await syncAttendanceReceipts()
  expect(mocks.apply).toHaveBeenLastCalledWith('teacher',[{mid:'a',state:'delivered'},{mid:'b',state:'failed'},{mid:'e',state:'unknown'}])
})
it('does not overwrite a pending result on network failure',async()=>{
  setup()
  mocks.getMessages.mockRejectedValue(Error('timeout'))
  await expect(syncAttendanceReceipts()).rejects.toThrow('timeout')
  expect(mocks.claim).toHaveBeenCalledTimes(1)
  expect(mocks.apply).not.toHaveBeenCalled()
})
vi.mock('@/lib/services/lesson-receipts',()=>({claimReceipts:mocks.claim,applyReceipts:mocks.apply}))
