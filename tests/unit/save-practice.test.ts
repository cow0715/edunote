import {expect,it,vi} from 'vitest'
import {savePractice} from '@/app/course/save-practice'
vi.mock('server-only',()=>({}))

const db=vi.hoisted(()=>({from:vi.fn(),grant:vi.fn(),save:vi.fn()}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
vi.mock('@/lib/course-access',()=>({canStartExam:db.grant,studentAccount:async()=> 'me',activeClasses:async()=>['class']}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))

it('merges concurrent practice without changing first answers or counting the same question twice',async()=>{
  const answers=[2,1]
  const items=[1,2].map(answer=>({answer,points:2,type:'독해'}))
  const read=vi.fn().mockResolvedValueOnce({data:{answers,retry_rounds:[]}})
    .mockResolvedValueOnce({data:{answers,retry_rounds:[{remaining:[1]}]}})
    .mockResolvedValue({data:{answers,retry_rounds:[{remaining:[]}]}})
  db.save.mockResolvedValueOnce(false).mockResolvedValue(true)
  const write=db.save
  db.from.mockImplementation(table=>{
    const q={select:()=>q,eq:()=>q,in:()=>q,lte:()=>q,
      match:(key:unknown)=>{expect(key).toEqual({student_id:'me',exam_id:'e'});return q},
      maybeSingle:()=>table==='course_exam'?{data:{items,week_id:'week',week:{class_id:'class',start_date:'2025-01-01'}}}:read()}
    return q
  })
  expect(await savePractice('e',1,2)).toBe(false)
  db.grant.mockResolvedValueOnce(false).mockResolvedValue(true)
  expect(await savePractice('e',1,1)).toBe(false)
  expect(db.grant).toHaveBeenCalledWith('me','class','2025-01-01')
  expect(write).not.toHaveBeenCalled()
  expect(await savePractice('e',1,1)).toBe(true)
  expect(await savePractice('e',1,1)).toBe(true)
  expect(write).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenLastCalledWith({classId:'class',weekId:'week',student:'me',exam:'e',items,answers},
    {rounds:[{remaining:[1]}],round:expect.objectContaining({remaining:[]}),practice:true})
})
vi.mock('@/lib/services/course-events',()=>({saveAttempt:db.save}))
