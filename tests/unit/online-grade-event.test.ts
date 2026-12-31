import {beforeEach,expect,it,vi} from 'vitest'
import {grade} from '@/app/course/online/service'

const mocks=vi.hoisted(()=>({evaluate:vi.fn(),notify:vi.fn(),save:vi.fn(),ownsLease:true}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/course-access',()=>({}))
vi.mock('@/app/course/online/ai',()=>({evaluateAnswers:mocks.evaluate}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchCourseRetryNotice:mocks.notify}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  from(table:string){
    let status=''
    return {
      update(row:{status:string}){status=row.status;mocks.save(status);return this},
      eq(){return this},or(){return this},select(){return this},
      async maybeSingle(){
        if(table==='course_online_vocab')return {data:{published_at:'2026-12-01',items:[]}}
        return {data:status==='grading'?{answers:[]}:mocks.ownsLease?{test_id:'t'}:null}
      },
    }
  },
})}))
beforeEach(()=>{
  vi.clearAllMocks()
  mocks.ownsLease=true
})
it('requests the existing retry channel only for a committed failing grade',async()=>{
  mocks.evaluate.mockResolvedValueOnce([true]).mockResolvedValue([false])
  await grade('t','s')
  expect(mocks.notify).not.toHaveBeenCalled()
  mocks.ownsLease=false
  await grade('t','s')
  expect(mocks.notify).not.toHaveBeenCalled()
  mocks.ownsLease=true
  await grade('t','s')
  expect(mocks.notify).toHaveBeenCalledExactlyOnceWith('t','s')
})
it('keeps a grading failure retryable and separates a delivery failure from the grade',async()=>{
  mocks.evaluate.mockRejectedValueOnce(Error()).mockResolvedValueOnce([false])
  await grade('t','s')
  expect(mocks.save).toHaveBeenLastCalledWith('failed')
  expect(mocks.notify).not.toHaveBeenCalled()
  mocks.notify.mockRejectedValueOnce(Error())
  await grade('t','s',true)
  expect(mocks.save).toHaveBeenLastCalledWith('graded')
  expect(mocks.notify).toHaveBeenCalledTimes(1)
})
vi.mock('@/lib/services/learning-grade',()=>({finishOnline:async(_test:string,_student:string,_lease:string,marks:boolean[])=>{
  mocks.save('graded')
  return mocks.ownsLease&&!marks[0]
}}))
