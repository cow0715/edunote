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
const grant={week_id:'old',material:false,mock:false,vocab:false}
it('scopes dates per class in Korea and includes the first future lesson without materials',()=>{
  const scope=courseWeekScope(lessons,starts,[grant])
  expect(scope.weekIds).toEqual(['later','next','other'])
  expect([...firstUpcomingLessons(scope.weeks,scope.examWeeks,'2026-12-29')]).toEqual(['next'])
  expect(firstUpcomingLessons(scope.weeks,scope.examWeeks,'2027-01-02').size).toBe(0)
})
it('prior assignments never replace the first scheduled class or grant general access',()=>{
  for(const kind of ['material','mock','vocab']){
    const scope=courseWeekScope(lessons,starts,[{...grant,[kind]:true}])
    expect(scope.weekIds).toContain('old')
    expect(scope.examWeeks.has('old')).toBe(false)
    expect(scope.vocabWeeks.has('old')).toBe(kind==='vocab')
    expect([...firstUpcomingLessons(scope.weeks,scope.examWeeks,'2026-12-29')]).toEqual(['next'])
  }
})
it('includes the enrollment day and hides revoked and unscheduled weeks',()=>{
  const today={id:'today',class_id:'a',start_date:'2026-12-29'}
  const scope=courseWeekScope([today,...lessons],starts,[grant,{...grant,week_id:'undated',mock:true}])
  expect(scope.weekIds).toEqual(['today','later','next','other'])
  expect(scope.examWeeks.has('today')).toBe(true)
  expect(firstUpcomingLessons(scope.weeks,scope.examWeeks,'2026-12-29').size).toBe(0)
})
