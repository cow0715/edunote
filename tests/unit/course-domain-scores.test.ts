import { expect, it } from 'vitest'
import { courseDomainScores } from '@/lib/course-domain-scores'

it('sums actual question counts across types and separates zero correct from untested',()=>{
  const rows=courseDomainScores([
    {name:'빈칸(구/절)',total:4,misses:1},{name:'함축 의미',total:1,misses:1},
    {name:'장문 순서',total:2,misses:2},{name:'별도 유형',total:1,misses:0},
  ])
  expect(rows).toContainEqual({name:'빈칸추론',correct:3,total:5,rate:60})
  expect(rows).toContainEqual({name:'장문',correct:0,total:2,rate:0})
  expect(rows).toContainEqual({name:'세부정보',correct:0,total:0,rate:null})
  expect(rows).toContainEqual({name:'기타',correct:1,total:1,rate:100})
})
