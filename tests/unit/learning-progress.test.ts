import {it,expect} from 'vitest'
import {learningProgress} from '@/lib/learning-progress'
import {readPolicy,allowed,dueLabel} from '@/lib/week-policy'
const date='2026-12-28'
const form=()=>{const f=new FormData()
 for(const [k,v] of Object.entries({mock:'open',vocab:'off',parent:'closed',recommendedAt:date+'T18:00'}))f.set(k,v)
 return f}
const policy=readPolicy(form(),date)
const row={attendance:'present',homework:'',mock:[],vocab:[]}
const now=Date.parse(date+'T09:00Z')
it('tracks assigned work and all exams at inclusive KST cutoffs',()=>{
 const work={...row,assignedTasks:true}
 expect(learningProgress(row,policy,date,now).state).toBe('배정 없음')
 expect(learningProgress(work,policy,date,now-1).state).toBe('미제출')
 expect(learningProgress(work,policy,date,now)).toMatchObject({state:'미제출',overdue:true})
 expect(dueLabel(policy,now)).toContain('제출 가능')
 expect(allowed(policy,'mock',true,now)).toBe(true)
 const retry={...row,mock:[{assigned:true,score:'90',retry:null},{assigned:true,score:'70',retry:{remaining:[3]}}]}
 expect(learningProgress(retry,policy,date,now).state).toBe('보완 필요')
 expect(learningProgress(retry,policy,date,now+7200000)).toMatchObject({state:'보완 필요',overdue:true})
 const end=now+14400000
 expect(learningProgress(work,policy,date,end).state).toBe('미제출')
 expect(allowed(policy,'mock',true,end)).toBe(true)
 const legacy={...policy,lockAt:date+'T22:00:00+09:00',parent:'after'}
 expect(allowed(legacy,'mock',true,end)).toBe(false)
 expect(allowed(legacy,'parent',true,end)).toBe(false)
 expect(allowed({...policy,mock:'ended'},'parent',true,now)).toBe(false)
 expect(allowed({...policy,mock:'off'},'parent',true,end)).toBe(false)
})
it('distinguishes review, absence and past enrollment',()=>{
 const work={...row,homework:'확인 필요'}
 expect(learningProgress(work,null,date,now).state).toBe('확인 중')
 expect(learningProgress({...work,attendance:'absent'},null,date,now).active).toBe(false)
 expect(learningProgress({...work,historical:true},null,date,now).active).toBe(false)
})
it.each(['2026-02-30T12:00','2026-12-27T17:00','invalid'])('rejects invalid recommended deadlines %s',value=>{
 const f=form()
 f.set('recommendedAt',value)
 expect(()=>readPolicy(f,date)).toThrow()
})

it('keeps all outstanding activities across simultaneous states without deadlines',()=>{
 const exams=[{assigned:true,score:'0',retry:{remaining:[1]}}]
 const retry={state:'재시험 응시 중',score:'1 / 5',retry:true,active:false}
 const work={...row,assignedTasks:true,mock:exams,vocab:[retry,{state:'채점 확인 필요',score:null,retry:false}]}
 expect(learningProgress(work,null,date,now)).toMatchObject({state:'미제출',overdue:false,
  first:['과제'],follow:['모의고사 오답 복습 1문제','단어 재시험'],review:['단어 채점 확인 필요']})
 expect(learningProgress({...work,homework:'완료'},null,date,now).state).toBe('보완 필요')
 expect(learningProgress({...row,vocab:[{...retry,state:'통과',retry:false}]},null,date,now).state).toBe('학습 완료')
 expect(learningProgress({...row,mock:exams.map(m=>({...m,retry:{remaining:[]}}))},null,date,now).state).toBe('학습 완료')
})
it('keeps initial input independent of review, assignment and parent release',()=>{
 const missing={...row,mock:[{assigned:true,score:null,retry:null}]}
 const state=(mock:string)=>learningProgress(missing,{...policy,mock},date,now).state
 expect(['off','closed','open','ended','open'].map(state)).toEqual(['배정 없음','시작 전','미제출','미제출','미제출'])
 for(const parent of ['closed','open','closed']){
   expect(allowed({...policy,parent},'parent')).toBe(parent==='open')
 }
 for(const key of ['lockAt','firstDue','followDue','parent']){
   const f=form()
   f.set(key,key==='parent'?'after':date+'T23:00')
   expect(()=>readPolicy(f,date)).toThrow()
 }
})

it('uses the same pass threshold for the online grade and the retry decision',async()=>{
 const {vocabProgress,passedFirstRound}=await import('@/lib/course-vocab-quiz')
 for(const correct of [0,8,9,10]){
   const round=Array.from({length:10},(_,i)=>({word:'a',meaning:'가',id:String(i),verdict:i<correct?'correct' as const:'wrong' as const}))
   expect(passedFirstRound(correct,10)).toBe(correct>=9)
   expect(vocabProgress([round])).toBe(correct>=9?'passed':'retry')
   expect(vocabProgress([round,round])).toBe(correct===10?'passed':'retry')
 }
})

it('derives roster progress from the same checklist states as the student and guardian',async()=>{
  const {checklistStatus}=await import('@/components/course/checklist-status')
  const receipt={checks:1,submitted:true,completed:['A'],remaining:['B']}
  for(const [checklist,state] of [
    [checklistStatus(2),'미제출'],
    [checklistStatus(2,receipt),'보완 필요'],
    [checklistStatus(2,{...receipt,submitted:false}),'확인 중'],
    [checklistStatus(2,{...receipt,completed:['A','B'],remaining:[]}),'학습 완료'],
  ] as const){
    const entry={...row,assignedTasks:true,homework:checklist.label,checklist}
    expect(learningProgress(entry,policy,date,now).state).toBe(state)
    expect(learningProgress({...entry,attendance:'absent'},policy,date,now).state).toBe('결석')
    expect(learningProgress({...entry,historical:true},policy,date,now).state).toBe('이전 수강생')
  }
})
