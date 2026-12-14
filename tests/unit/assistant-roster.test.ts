import {it,expect,vi} from 'vitest'
import {assistantUpdate} from '@/components/course/assistant-roster'

const mocks=vi.hoisted(()=>({
  staff:vi.fn(),db:vi.fn(),edit:vi.fn(),register:vi.fn(),tx:vi.fn(),roster:vi.fn()
}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/course-access',()=>({staffClasses:mocks.staff}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:mocks.db}))
vi.mock('@/lib/services/students',()=>({editStudent:mocks.edit,registerStudent:mocks.register}))
vi.mock('@/components/course/notice-data',()=>({noticeRoster:mocks.roster}))
vi.mock('@/lib/db/transaction',()=>({withTeacherTransaction:mocks.tx,lockClass:async()=>({archived_at:null})}))
vi.mock('next/navigation',()=>({redirect:vi.fn()}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
const group='00000000-0000-4000-8000-000000000003'
const id='00000000-0000-4000-8000-000000000004'
it('requires a current assistant assignment before any privileged read',async()=>{
  mocks.staff.mockResolvedValue({classes:[{id}]})
  await expect(assistantUpdate(group,new FormData())).rejects.toThrow('담당 반')
  expect(mocks.staff).toHaveBeenCalledWith(true)
  expect(mocks.db).not.toHaveBeenCalled()
})
it('rejects outsiders and only writes the name for current students',async()=>{
  mocks.staff.mockResolvedValue({classes:[{id:group}]})
  const query={select:vi.fn().mockReturnThis(),eq:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),single:async()=>({data:{teacher_id:'teacher',auth_id:'resolved'}})}
  const from=vi.fn(()=>query)
  mocks.db.mockReturnValue({from})
  const execute=vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{student_id:id}]})
  mocks.tx.mockImplementation((_,work)=>work({teacherId:'teacher',tx:{execute}}))
  const form=new FormData()
  for(const [key,value] of Object.entries({action:'rename',name:'Kim',id,phone:'01012345678',teacher_id:'fake'}))form.set(key,value)
  await assistantUpdate(group,form)
  expect(mocks.edit).not.toHaveBeenCalled()
  await assistantUpdate(group,form)
  expect(mocks.tx).toHaveBeenCalledWith('resolved',expect.any(Function))
  expect(mocks.edit).toHaveBeenCalledWith(expect.anything(),id,{name:'Kim'})
  mocks.roster.mockResolvedValue([])
  form.set('action','invite')
  form.set('role','student')
  await assistantUpdate(group,form)
  expect(from).not.toHaveBeenCalledWith('course_notice_hold')
  expect(mocks.register).not.toHaveBeenCalled()
})
