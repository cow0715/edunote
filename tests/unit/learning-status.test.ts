import {expect,it} from 'vitest'
import {examState, pastSummary, needsStaffReview} from '@/components/course/learning-status'
import {checklistStatus} from '@/components/course/checklist-status'

it('counts individual items, independent reviews and unrecorded results separately',()=>{
  expect(pastSummary([{name:'모의고사',status:'done',reviewLeft:8}],true)).toBe('오답 8문제')
  expect(pastSummary([{name:'모의고사',status:'unpublished'}],true)).toBe('공개 대기 1건')
  const rows=[
    {name:'숙제',status:'homework',remaining:3},
    {name:'숙제',status:'homework',remaining:3},
    {name:'모의고사',status:'done',review:{left:8,href:'/review'}},
    {name:'단어시험',status:'input'},
    {name:'모의고사',status:'input'},
  ] as const
  expect(pastSummary([...rows])).toBe('숙제 6개 · 시험 1건 · 오답 8문제 · 대기 1건')
  expect(pastSummary([rows[0],rows[4],rows[3]],true)).toBe('숙제 3개 · 미응시 1건 · 결과 입력 전 1건')
  expect(examState(rows[3])).toBe('결과 입력 전')
  expect(examState(rows[4])).toBe('미응시')
  expect(pastSummary([{name:'단어시험',status:'review'},{name:'모의고사',status:'unpublished'}])).toBe('대기 2건')
})
it('keeps paper intake separate from self check submissions',()=>{
  expect(needsStaffReview('미접수')).toBe(true)
  expect(needsStaffReview(checklistStatus(2).label)).toBe(false)
  expect(needsStaffReview(checklistStatus(2,{submitted:false,completed:[],remaining:[]}).label)).toBe(true)
})
