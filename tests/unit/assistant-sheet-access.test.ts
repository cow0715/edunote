import { expect, it, vi } from 'vitest'
import { courseAction } from '@/app/course/actions'

const mocks=vi.hoisted(()=>({db:vi.fn(),active:vi.fn()}))
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:mocks.db}))
vi.mock('@/lib/course-access',()=>({courseIdentity:async()=>'assistant',activeClasses:mocks.active}))

async function submit(assigned:boolean,enrolled:boolean,learning_mode='legacy'){
  const rpc=vi.fn().mockResolvedValue({error:null,data:null})
  const eq=vi.fn().mockReturnThis()
  const is=vi.fn().mockReturnThis()
  const from=vi.fn((table:string)=>({
    select:vi.fn().mockReturnThis(),eq,is,
    maybeSingle:async()=>({error:null,data:table==='course_membership'
      ?assigned?{class_id:'c'}:null
      :{class:{learning_mode},course_tasks:['reading'],course_homework_sheet:[]}})
  }))
  mocks.db.mockReturnValue({from,rpc})
  mocks.active.mockResolvedValue(enrolled?['c']:[])
  const form=new FormData()
  for(const [key,value] of Object.entries({role:'assistant',op:'homeworkSheet',classId:'c',
    studentId:'s',weekId:'w',submitted:'yes',revision:'-1',taskVersion:'["reading"]',
    doneTask:'reading',panelRefresh:'yes'})) form.set(key,value)
  const result=await courseAction({ok:false,message:''},form)
  return {result,rpc,from,eq,is}
}

it('requires an active assigned class before reading the week',async()=>{
  const {result,rpc,from,eq,is}=await submit(false,true)
  expect(result.ok).toBe(false)
  expect(from).not.toHaveBeenCalledWith('week')
  expect(eq).toHaveBeenCalledWith('kakao_id','assistant')
  expect(eq).toHaveBeenCalledWith('class_id','c')
  expect(is).toHaveBeenCalledWith('class.archived_at',null)
  expect(rpc).not.toHaveBeenCalled()
})
it('blocks unenrolled students even when the week exists',async()=>{
  const {result,rpc}=await submit(true,false)
  expect(result.message).toContain('수강 명단')
  expect(rpc).not.toHaveBeenCalled()
})
it('scopes the joined sheet to one student and saves the first submission once',async()=>{
  const {result,rpc,eq}=await submit(true,true)
  expect(eq).toHaveBeenCalledWith('course_homework_sheet.student_id','s')
  expect(result.ok).toBe(true)
  expect(rpc).toHaveBeenCalledTimes(1)
  expect(rpc).toHaveBeenCalledWith('save_homework_sheet',expect.objectContaining({
    p_student:'s',p_week:'w',p_revision:-1,p_completed:['reading']
  }))
})

it('keeps a student-managed CSAT checklist read-only for staff',async()=>{
  const {result,rpc}=await submit(true,true,'csat')
  expect(result.ok).toBe(false)
  expect(result.message).toContain('학생이 직접 제출')
  expect(rpc).not.toHaveBeenCalled()
})
