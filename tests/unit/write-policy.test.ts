import { expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { draft } from '../fixtures/book-pdf'
import { publicationText, qualityStop, qualityWriter, stageComplete } from '@/lib/book-pdf/write-policy'
import { inviteOutcome, mayLinkFamily, portalDecision, signupOutcome } from '@/lib/services/course-identity'

it('keeps failure priority, unique units and inclusive quality thresholds', () => {
  const prev = Object.fromEntries(Array.from({length:9},(_,i)=>['unit-'+i,{failed:i<2,repair:i<3}]))
  expect(qualityStop(prev,'unit-8','failed')).toBeNull()
  expect(qualityStop(prev,'unit-9','failed')).toBe('quality_failure_rate')
  expect(qualityStop(prev,'unit-9','repair')).toBe('quality_repair_rate')
  expect(qualityStop(prev,'unit-9','mapped')).toBeNull()
})

it('reloads stale quality and serializes parallel events', async () => {
  const rpc = vi.fn().mockResolvedValueOnce({data:false}).mockResolvedValue({data:true})
  const read = vi.fn().mockResolvedValueOnce({data:null}).mockResolvedValue({data:{quality:{'unit-1':{repair:true}}}})
  const db = {rpc,from:()=>({select:()=>({eq:()=>({maybeSingle:read})})})} as unknown as SupabaseClient
  const save=qualityWriter(db,'doc','job','token')
  await Promise.all([save('unit-2','mapped'),save('unit-3','passed')])
  expect(rpc.mock.calls.map(([,p])=>p.p_unit)).toEqual(['unit-2','unit-2','unit-3'])
  expect(rpc.mock.calls[1][1].p_expected).toEqual({'unit-1':{repair:true}})
})

it('checks source answers and keeps incomplete stages separate',()=>{
  const unit=draft()
  expect(publicationText([unit])[0]).toMatchObject({answer:'②',solution:unit.extraction!.questions[0].solution})
  expect(()=>publicationText([{...unit,extraction:null}])).toThrow()
  expect(stageComplete(null,null)).toBe(true)
  expect(()=>stageComplete(null,'unit-1')).toThrow()
  expect(()=>stageComplete({verification:{status:'passed'},validation:{errors:['error']}},'unit-1')).toThrow()
})

it('preserves role, challenge and returning-student decisions',()=>{
  expect(inviteOutcome('phone_required',null,false)).toBe('invalid')
  expect(inviteOutcome('mismatch',null,true)).toBe('challenge')
  expect(portalDecision('parent',true,false,'consent')).toBe('connect')
  expect(portalDecision('student',true,false,'consent')).toBe('qr-connect')
  expect(signupOutcome('existing')).toBe('attendance')
  const child={mother_phone:null,father_phone:null}
  const sibling={...child,mother_phone:'+82 10-1234-5678'}
  expect(mayLinkFamily('mother','01012345678',child,sibling)).toBe(true)
  expect(mayLinkFamily('mother','01012345678',{...child,phone:'01012345678'},sibling)).toBe(false)
})
