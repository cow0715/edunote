import {it,expect} from 'vitest'
import {learningProgress} from '@/lib/learning-progress'
import {readPolicy,allowed,dueLabel} from '@/lib/week-policy'
const date='2026-12-28'
const form=()=>{const f=new FormData()
 for(const [k,v] of Object.entries({mock:'open',vocab:'off',parent:'after',firstDue:date+'T18:00',followDue:date+'T20:00',lockAt:date+'T22:00'}))f.set(k,v)
 return f}
const policy=readPolicy(form(),date)
const row={attendance:'present',homework:'',mock:[],vocab:[]}
const now=Date.parse(date+'T09:00Z')
it('tracks assigned work and all exams at inclusive KST cutoffs',()=>{
 const work={...row,assignedTasks:true}
 expect(learningProgress(row,policy,date,now).state).toBe('배정 없음')
 expect(learningProgress(work,policy,date,now-1).state).toBe('미제출')
 expect(learningProgress(work,policy,date,now).state).toBe('기한 경과')
 expect(dueLabel(policy,false,now)).toContain('지연 제출 가능')
 expect(allowed(policy,'mock',true,now)).toBe(true)
 const retry={...row,mock:[{assigned:true,score:'90',retry:null},{assigned:true,score:'70',retry:{remaining:[3]}}]}
 expect(learningProgress(retry,policy,date,now).state).toBe('보완 필요')
 expect(learningProgress(retry,policy,date,now+7200000).state).toBe('기한 경과')
 const end=now+14400000
 expect(learningProgress(work,policy,date,end).state).toBe('종료 미완료')
 expect(allowed(policy,'mock',true,end)).toBe(false)
 expect(allowed(policy,'parent',true,end)).toBe(true)
 expect(allowed({...policy,mock:'ended'},'parent',true,now)).toBe(true)
 expect(allowed({...policy,mock:'off'},'parent',true,end)).toBe(false)
})
it('distinguishes review, absence and past enrollment',()=>{
 const work={...row,homework:'확인 필요'}
 expect(learningProgress(work,null,date,now).state).toBe('확인 중')
 expect(learningProgress({...work,attendance:'absent'},null,date,now).active).toBe(false)
 expect(learningProgress({...work,historical:true},null,date,now).active).toBe(false)
})
it.each(['2026-02-30T12:00','2026-12-28T17:00','invalid'])('rejects invalid follow deadlines %s',value=>{
 const f=form()
 f.set('followDue',value)
 expect(()=>readPolicy(f,date)).toThrow()
})
