import {expect,it} from 'vitest'
import {reviseHomework} from '@/lib/homework-progress'

const tasks=['A','B','C']
const sheet={revision:4,completed:['B'],remaining:['A','C']}

it('preserves completed work through partial saves until nothing remains',()=>{
  const next=reviseHomework(tasks,sheet,['C'],false)
  expect(next).toEqual({completed:['B','C'],remaining:['A'],revision:5})
  expect(reviseHomework(tasks,next,['A'],false)).toEqual({completed:tasks,remaining:[],revision:6})
})
it('allows staff to reopen an item and correct a mistaken check',()=>{
  expect(reviseHomework(tasks,sheet,['A'],true)).toEqual({completed:['A'],remaining:['B','C'],revision:5})
  expect(reviseHomework(tasks,sheet,[],true).remaining).toEqual(tasks)
})
it('rejects empty student edits, unknown tasks and stale lists',()=>{
  expect(()=>reviseHomework(tasks,sheet,[],false)).toThrow()
  expect(()=>reviseHomework(tasks,sheet,['X'],true)).toThrow()
  expect(()=>reviseHomework(['A','B'],sheet,['A'],false)).toThrow()
})

it('requires an explicit staff confirmation to repeat an unchanged incomplete checklist',()=>{
  expect(()=>reviseHomework(tasks,sheet,['B'],true)).toThrow()
  expect(()=>reviseHomework(tasks,sheet,['B'],false,true)).toThrow()
  expect(reviseHomework(tasks,sheet,['B'],true,true)).toEqual({...sheet,revision:5})
  expect(()=>reviseHomework(tasks,{...sheet,completed:tasks,remaining:[]},tasks,true,true)).toThrow()
})
