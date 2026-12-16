import { expect, it } from 'vitest'
import { classifyCourseItem, classifyCourseItems, type CourseTag } from '@/lib/course-taxonomy'

const tags:CourseTag[]=[
  {id:'1',name:'고쳐 쓴 이름',categoryId:'a',categoryName:'수정한 영역',code:'insert'},
  {id:'2',name:'장문 삽입',categoryId:'b',categoryName:'장문',code:'long_insert'},
  {id:'3',name:'수업 특화',categoryId:'a',categoryName:'수정한 영역',code:null},
]

it('저장된 유형 ID를 우선하고 원문 데이터는 변경하지 않는다',()=>{
  const key = {type:'장문 삽입',tagId:'1',answer:3,points:2}
  expect(classifyCourseItem(key,tags)).toEqual({...key,type:'고쳐 쓴 이름',categoryId:'a',categoryName:'수정한 영역',typeCode:'insert'})
  expect(key.type).toBe('장문 삽입')
})

it('하프의 문항 번호로 듣기 유형을 추측하지 않고, 빈 분류표에서 기존 원문을 유지한다',()=>{
  const hf=Array.from({length:12},()=>({type:'듣기'}))
  const items=classifyCourseItems(hf,[...tags,{...tags[0],code:'listen_purpose'}])
  expect(items.every(t=>!t.tagId && t.categoryName==='미분류')).toBe(true)
  expect(classifyCourseItems(hf,[])).toEqual(hf)
})

it('이름을 바꾼 뒤에도 파일의 코드와 과거 표기를 연결하고 장문과 단문을 구분한다',()=>{
  for(const type of ['문장 삽입','문장삽입','삽입','insert',' INSERT ']){
    expect(classifyCourseItem({type},tags).tagId).toBe('1')
  }
  expect(classifyCourseItem({type:'long_insert'},tags).tagId).toBe('2')
  expect(classifyCourseItem({type:'수업 특화'},tags).tagId).toBe('3')
})

it('출처가 불분명한 이름, 중복 이름, 다른 강사 ID를 임의 연결하지 않는다',()=>{
  const ambiguous=[...tags,{...tags[2],id:'4',categoryId:'b'}]
  for (const item of [{type:'수업 특화'}, {type:'목록 외'}, {type:'삽입',tagId:'foreign'}]) {
    const classified=classifyCourseItem(item,ambiguous)
    expect(classified.tagId).toBeUndefined()
    expect(classified.categoryName).toBe('미분류')
    expect(classified.type).toBe(item.type)
  }
})
