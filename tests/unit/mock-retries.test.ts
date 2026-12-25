import { it,expect } from 'vitest'
import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { practiceRound, reviewLabel, mockRetryProgress, nextMockRound, pendingMock } from '@/lib/mock-retries'

const items=[1,2,3].map(answer=>({answer,type:'독해',points:2}))
const original=[1,0,4]
it('counts each original miss once, combining practice and earlier batches',()=>{
  const first=practiceRound(items,original,[],2,2)!
  expect(practiceRound(items,original,[first],2,2)).toBeNull()
  expect(practiceRound(items,original,[first],3,4)).toBeNull()
  expect(practiceRound(items,original,[first],1,1)).toBeNull()
  expect(nextMockRound(items,original,[first],submit(1,{3:3})).remaining).toEqual([])
  expect(reviewLabel(3,1)).toBe('오답 복습률 67% · 2/3')
  expect(reviewLabel(0,0)).toBe('오답 없음')
  expect(original).toEqual([1,0,4])
})
function submit(revision:number,answers:Record<number,number>){
  const f=new FormData()
  f.set('revision',String(revision))
  for(const [n,value] of Object.entries(answers))f.set('pick'+n,String(value))
  return f
}
it('retries only unresolved mistakes, including blanks, and keeps the original intact',()=>{
  expect(pendingMock(items,original,[])).toEqual([2,3])
  expect(()=>nextMockRound(items,original,[],submit(0,{2:2}))).toThrow()
  const first=nextMockRound(items,original,[],submit(0,{2:2,3:5}))
  expect(first.remaining).toEqual([3])
  const rounds=[first]
  for(let i=1;i<4;i++)rounds.push(nextMockRound(items,original,rounds,submit(i,{3:4})))
  expect(()=>nextMockRound(items,original,rounds,submit(3,{3:3}))).toThrow()
  const final=nextMockRound(items,original,rounds,submit(4,{3:3}))
  expect(final.remaining).toEqual([])
  expect(()=>nextMockRound(items,original,[...rounds,final],submit(5,{3:1}))).toThrow()
  expect(original).toEqual([1,0,4])
})
it('distinguishes original mistakes, outstanding work and final completion for the weekly roster',()=>{
  const wrong=[{number:2},{number:3}]
  expect(mockRetryProgress([])).toBeNull()
  expect(mockRetryProgress(wrong)).toEqual({label:'오답 복습률 0% · 0/2',remaining:[2,3]})
  const first=nextMockRound(items,original,[],submit(0,{2:2,3:5}))
  expect(mockRetryProgress(wrong,[first])).toEqual({label:'오답 복습률 50% · 1/2',remaining:[3]})
  const last=nextMockRound(items,original,[first],submit(1,{3:3}))
  expect(mockRetryProgress(wrong,[first,last])).toEqual({label:'오답 복습률 100% · 2/2',remaining:[]})
})
it('migrates existing OMR records and guards concurrent retries and duplicate notices',async()=>{
  const db=new PGlite()
  try{
    await db.exec("create table course_attempt(answers jsonb); insert into course_attempt values ('[1,0,4]');")
    const sql=await readFile('supabase/migrations/20261213160000_course_mock_retries.sql','utf8')
    await db.exec(sql)
    await db.exec(sql)
    const claim="update course_attempt set retry_notice='sending' where retry_count=0 and retry_notice is null returning answers"
    expect((await db.query(claim)).rows).toEqual([{answers:original}])
    expect((await db.query(claim)).rows).toHaveLength(0)
    const r=nextMockRound(items,original,[],submit(0,{2:2,3:4}))
    const save=()=>db.query('update course_attempt set retry_rounds=$1,retry_notice=null where retry_count=0 returning answers,retry_count',[JSON.stringify([r])])
    expect((await save()).rows).toEqual([{answers:original,retry_count:1}])
    expect((await save()).rows).toHaveLength(0)
    expect((await db.query(claim)).rows).toHaveLength(0)
  }finally{await db.close()}
},60000)
