import { expect,it } from 'vitest'
import {dayLabel,missingPaper,summary,validateSheet} from '@/lib/homework-sheet'

const missing={submitted:false,completed:[],remaining:[],revision:0,checks:0}
const partial={...missing,submitted:true,completed:[dayLabel(0)],remaining:[dayLabel(1)]}
function form(revision:number,submitted='yes'){
  const f=new FormData()
  f.set('revision',String(revision))
  f.set('submitted',submitted)
  return f
}
it('requires a complete checklist and accepts a late sheet exactly once',()=>{
  const f=form(-1)
  expect(()=>validateSheet(f,null)).toThrow()
  for(let i=0;i<5;i++) f.set('dayStatus'+i,'완료')
  validateSheet(f,null)
  f.set('revision','0')
  expect(()=>validateSheet(f,partial)).toThrow()
  validateSheet(f,missing)
  expect(()=>validateSheet(f,{...missing,revision:1})).toThrow()
  validateSheet(form(-1,'no'),null)
  expect(()=>validateSheet(form(0,'no'),missing)).toThrow()
  expect(summary({...missing,submitted:true}).complete).toBe(false)
})
it('rejects outdated, reversed or unrelated completions',()=>{
  expect(()=>validateSheet(form(-1),partial)).toThrow()
  expect(()=>validateSheet(form(0,'no'),partial)).toThrow()
  const f=form(0)
  f.set('completed',dayLabel(0))
  expect(()=>validateSheet(f,partial)).toThrow()
  f.set('completed',dayLabel(1))
  validateSheet(f,partial)
})
it('identifies only previously outstanding items as made up',()=>{
  const sheet={...partial,completed:[dayLabel(0),dayLabel(1)],remaining:[],checks:1,revision:2,
    course_homework_notice:[{stage:0,revision:1,items:[dayLabel(1)]},{stage:0,revision:0,items:[missingPaper]}]}
  expect(summary(sheet)).toMatchObject({complete:true,madeUp:[dayLabel(1)],stage:1})
})
