import { expect, it, vi } from 'vitest'
import { manageClassQr } from '@/components/course/class-qr-actions'
import { classSignupInfo } from '@/lib/course-class-signup'

const { db, code, saveQr, generate } = vi.hoisted(()=>{
  const code = { token:'a'.repeat(32),class_id:'class',class:{name:'영어'},registration_open:true,
    starts:null,ends:null,expires_at:'2030-01-01T00:00:00Z' }
  const saveQr=vi.fn(async()=>({error:null}))
  const generate=vi.fn(()=>'b'.repeat(32))
  const db={
    from:vi.fn().mockReturnThis(), select:vi.fn().mockReturnThis(), eq:vi.fn().mockReturnThis(),
    gt:vi.fn().mockReturnThis(),is:vi.fn().mockReturnThis(),gte:vi.fn().mockReturnThis(),
    order:vi.fn().mockReturnThis(),limit:vi.fn().mockReturnThis(),maybeSingle:vi.fn().mockResolvedValue({data:code}),saveQr,
  }
  return {db,code,saveQr,generate}
})
vi.mock('server-only',()=>({}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('@/lib/course-access',()=>({courseToken:generate}))
vi.mock('@/lib/direct-portal',()=>({directPortalEnabled:true}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>db}))
vi.mock('@/components/course/notice-data',()=>({noticeOwner:async()=>({db,teacher:'owner',classes:[{id:'class'}]})}))

it('reads the same temporary print on reopen and never generates a replacement on save',async()=>{
  const form=new FormData()
  form.set('mode','load')
  form.set('week','ignored')
  const first=await manageClassQr('class',{},form)
  expect(first.url).toBe('https://student.chujihye.com/join/class?qr='+code.token)
  expect(first.temporary).toBe(true)
  expect(first.image).toMatch(/^data:image\/png/)
  expect(await manageClassQr('class',first,form)).toEqual(first)
  expect(saveQr).not.toHaveBeenCalled()
  form.set('mode','save')
  await manageClassQr('class',first,form)
  expect(saveQr).toHaveBeenCalledWith(expect.objectContaining({
    expected:code.token,token:null,rotate:false,open:false,
  }))
  form.set('mode','rotate')
  await manageClassQr('class',first,form)
  expect(saveQr).toHaveBeenCalledTimes(1)
  expect(generate).not.toHaveBeenCalled()
  form.set('confirmed','yes')
  await manageClassQr('class',first,form)
  expect(generate).toHaveBeenCalledTimes(1)
})

it('queries from midnight in Korea and keeps attendance available without a schedule',async()=>{
  vi.useFakeTimers()
  try {
    vi.setSystemTime(new Date('2026-01-01T15:00:00Z'))
    db.maybeSingle.mockResolvedValueOnce({data:code}).mockResolvedValueOnce({data:null})
    expect(await classSignupInfo(code.token)).toMatchObject({classId:'class',date:null,message:expect.stringContaining('예정된 수업')})
    expect(db.gte).toHaveBeenCalledWith('start_date','2026-01-02')
    db.maybeSingle.mockResolvedValueOnce({data:{...code,registration_open:false}})
    expect(await classSignupInfo(code.token)).toMatchObject({classId:'class',date:null,message:expect.stringContaining('닫혀')})
  } finally {
    vi.useRealTimers()
  }
})

vi.mock('@/lib/services/lesson-attendance',()=>({saveClassQr:saveQr}))
