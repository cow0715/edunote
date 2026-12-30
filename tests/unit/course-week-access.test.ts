import {expect,it} from 'vitest'
import {courseWeekScope,firstUpcomingLessons} from '@/lib/course-week-access'
import {enrollmentDay} from '@/lib/week-roster'

const starts=new Map([['a',enrollmentDay('2026-12-28T15:00:00Z')!],['b','2026-12-20']])
const lessons=[
  {id:'later',class_id:'a',start_date:'2027-01-09'},
  {id:'next',class_id:'a',start_date:'2027-01-02'},
  {id:'old',class_id:'a',start_date:'2026-12-28'},
  {id:'other',class_id:'b',start_date:'2026-12-28'},
  {id:'undated',class_id:'a',start_date:null},
]
it('scopes dates per class in Korea and includes the first future lesson without materials',()=>{
  const scope=courseWeekScope(lessons,starts)
  expect(scope.weekIds).toEqual(['later','next','other'])
  expect([...firstUpcomingLessons(scope.weeks,'2026-12-29')]).toEqual(['next'])
  expect(firstUpcomingLessons(scope.weeks,'2027-01-02').size).toBe(0)
})
it('requires a matching enrollment for each class',()=>{
  expect(courseWeekScope(lessons,new Map()).weeks).toEqual([])
})
it('includes the enrollment day and hides earlier and unscheduled weeks',()=>{
  const today={id:'today',class_id:'a',start_date:'2026-12-29'}
  const scope=courseWeekScope([today,...lessons],starts)
  expect(scope.weekIds).toEqual(['today','later','next','other'])
  expect(scope.weekIds).toContain('today')
  expect(firstUpcomingLessons(scope.weeks,'2026-12-29').size).toBe(0)
})
