import { expect, it } from 'vitest'
import { courseDomainForType, courseDomainScores, courseTypeLabel, courseTypeKey, courseDomainKey } from '@/lib/course-domain-scores'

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

it('수능반의 풀어 쓴 유형명과 듣기 영역을 기타와 구분한다', () => {
  const rows = courseDomainScores([
    {name:'듣기',total:17,misses:0}, {name:'영어 듣기',total:3,misses:1},
    {name:'빈칸 추론',total:4,misses:2}, {name:'글의 순서',total:2,misses:2},
    {name:'문장 삽입',total:2,misses:1}, {name:'장문 순서',total:1,misses:0},
  ])
  expect(rows).toContainEqual({name:'듣기',correct:19,total:20,rate:95})
  expect(rows).toContainEqual({name:'빈칸추론',correct:2,total:4,rate:50})
  expect(rows).toContainEqual({name:'글의 흐름',correct:1,total:4,rate:25})
  expect(rows).toContainEqual({name:'장문',correct:1,total:1,rate:100})
  expect(rows.some(row => row.name === '기타')).toBe(false)
})

it('패키지와 직접 등록한 순서·삽입의 유형명과 영역을 일치시킨다', () => {
  for (const name of ['순서', '글의순서', '글의 순서', ' 순서 ']) {
    expect(courseTypeLabel(name)).toBe('글의 순서')
    expect(courseDomainForType(name)).toBe('글의 흐름')
  }
  for (const name of ['삽입', '문장삽입', '문장 삽입', ' 문장삽입 ']) {
    expect(courseTypeLabel(name)).toBe('문장 삽입')
    expect(courseDomainForType(name)).toBe('글의 흐름')
  }
})

it('장문이나 별개 유형은 이름에 순서·삽입이 포함되어도 합치지 않는다', () => {
  for (const name of ['장문 순서', '장문 삽입', '장문-순서', '어구 삽입', '순서 배열', '배열']) {
    expect(courseTypeLabel(' ' + name + ' ')).toBe(name)
  }
  expect(courseDomainForType('장문 순서')).toBe('장문')
  expect(courseDomainForType('장문 삽입')).toBe('장문')
  expect(courseDomainForType('어구 삽입')).toBe('기타')
})

it('수동 등록 기본값도 수능 영역에 포함하되 장문은 독립된 영역에 남긴다', () => {
  const rows=courseDomainScores(['목적','심경','함축의미','실용문','내용일치/불일치','무관문장','장문-순서'].map(name=>({name,total:1,misses:1})))
  expect(rows.find(r=>r.name==='기타')).toBeUndefined()
  expect(rows.find(r=>r.name==='글의 흐름')?.total).toBe(1)
  expect(rows.find(r=>r.name==='장문')?.total).toBe(1)
})

it('강사 지정 이름과 대분류가 과거 기본 표기·영역보다 우선이고, 같은 이름을 ID로 구분한다', () => {
  const original = {type:'순서', tagId:'listening-order', categoryId:'listen', categoryName:'듣기'}
  const other = {...original, tagId:'reading-order', categoryId:'read', categoryName:'문단 연결'}
  expect(courseTypeLabel(original)).toBe('순서')
  expect(courseTypeKey(original)).not.toBe(courseTypeKey(other))
  expect(courseTypeKey({...original,type:'변경된 이름'})).toBe(courseTypeKey(original))
  const rows = [original,other].map((row,i) => ({
    name:row.type, categoryName:row.categoryName, categoryId:row.categoryId, total:2, misses:i,
  }))
  expect(courseDomainKey(rows[0])).toBe('listen')
  expect(courseDomainScores(rows)).toEqual([
    {name:'듣기', categoryId:'listen', correct:2, total:2, rate:100},
    {name:'문단 연결', categoryId:'read', correct:1, total:2, rate:50},
  ])
})

it('수능 분류표가 있는 반의 미분류도 누락하거나 예전 영역으로 임의 배정하지 않는다', () => {
  const rows = [{name:'순서',categoryName:'미분류',total:3,misses:1}]
  expect(courseDomainScores(rows)).toEqual([{name:'미분류',correct:2,total:3,rate:67}])
})
