import {expect,it,vi} from 'vitest'
import {savePractice} from '@/app/course/save-practice'

const db=vi.hoisted(()=>({from:vi.fn()}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
vi.mock('@/lib/course-access',()=>({studentAccount:async()=> 'me',activeClasses:async()=>['class']}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))

it('merges concurrent practice without changing first answers or counting the same question twice',async()=>{
  const answers=[2,1]
  const items=[1,2].map(answer=>({answer,points:2,type:'독해'}))
  const read=vi.fn().mockResolvedValueOnce({data:{answers,retry_rounds:[]}})
    .mockResolvedValueOnce({data:{answers,retry_rounds:[{remaining:[1]}]}})
    .mockResolvedValue({data:{answers,retry_rounds:[{remaining:[]}]}})
  const save=vi.fn().mockResolvedValueOnce({data:null}).mockResolvedValue({data:{exam_id:'e'}})
  const write=vi.fn()
  db.from.mockImplementation(table=>{
    let writing=false
    const q={select:()=>q,eq:()=>q,in:()=>q,lte:()=>q,
      match:(key:unknown)=>{expect(key).toEqual({student_id:'me',exam_id:'e'});return q},
      update:(patch:unknown)=>{write(patch);writing=true;return q},
      maybeSingle:()=>table==='course_exam'?{data:{items}}:writing?save():read()}
    return q
  })
  expect(await savePractice('e',1,2)).toBe(false)
  expect(write).not.toHaveBeenCalled()
  expect(await savePractice('e',1,1)).toBe(true)
  expect(await savePractice('e',1,1)).toBe(true)
  expect(write).toHaveBeenCalledTimes(2)
  expect(write).toHaveBeenLastCalledWith({retry_rounds:[{remaining:[1]},expect.objectContaining({remaining:[]})]})
})
