import {it,expect} from 'vitest'
import {canRemind,runnerHealth,validHour,timed,policy,permits,timing} from '@/lib/notification-policy'
import {reminderDeadline} from '@/lib/lesson-policy'
it('requires a confirmed receipt and a full day',()=>{
  const at='2026-12-30T12:00:00Z'
  const day=Date.parse(at)+86400000
  expect(canRemind('delivered',at,day-1)).toBe(false)
  expect(canRemind('delivered',at,day)).toBe(true)
  for(const state of ['failed','unknown','accepted'])expect(canRemind(state,at,day)).toBe(false)
  expect(canRemind('delivered',undefined,day)).toBe(false)
})
it('checks worker health independently of SQL',()=>{
  const row={finished_at:new Date(0).toISOString(),claimed:0,outcome:'ok'}
  expect(runnerHealth(null,0)).toContain('확인')
  expect(runnerHealth(row,1000)).toContain('대상 없음')
  expect(runnerHealth(row,180000)).toContain('확인')
  expect(runnerHealth({...row,outcome:'failed'},0)).toContain('확인')
})
it('limits the teacher schedule to supported channels and checks Korean time',()=>{
  expect([8,9,12.5,20,21].map(validHour)).toEqual([false,true,false,true,false])
  expect(['weekly','overdue','attendance'].map(timed)).toEqual([true,true,false])
  expect(policy('weekly').paused).toBe(true)
  expect(timing('weekly',policy('weekly',{weekday:3,hour:16}))).toBe('매주 수요일 16시')
  expect(permits(policy('attendance',{audience:'mother'}),'father')).toBe(false)
  expect(permits(policy('homework',{stage:'repeat'}),'student',0)).toBe(false)
  expect(permits(policy('homework',{stage:'repeat'}),'student',1)).toBe(true)
  expect(policy('answer',{audience:'father',delay:60})).toMatchObject({audience:'student',delay:0})
  const now=new Date('2026-12-30T07:00:00Z')
  expect(reminderDeadline('',{},'2027-01-01',now,16,2)).toBe('2027-01-01')
  expect(reminderDeadline('',{},'2026-12-31',now,16)).toBe('2026-12-31')
  expect(reminderDeadline('',{},'2026-12-31',now,18)).toBeUndefined()
})
