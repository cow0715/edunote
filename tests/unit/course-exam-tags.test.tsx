// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ExamKeyForm, MissingExamTypes } from '@/components/course/exam-key-form'
import { gradeCourseAttempt, parseCourseItems } from '@/lib/course-exam'
import type { CourseTag } from '@/lib/course-taxonomy'

vi.mock('@/components/course/action-form',()=>({
  ActionForm: ({children,label,disabled}:{children: ReactNode; label:string; disabled?:boolean}) =>
    <form>{children}<button disabled={disabled}>{label}</button></form>,
}))

const tags: CourseTag[] = [
  {categoryId:'flow',categoryName:'글의 흐름',id:'A',code:'order',name:'글의 순서'},
  {categoryId:'flow',categoryName:'글의 흐름',id:'B',code:'insert',name:'바꾼 삽입 유형'},
  {categoryId:'long',categoryName:'장문',id:'C',code:'long_order',name:'글의 순서'},
]
const props = {classId:'class',weekId:'week',tags}
afterEach(cleanup)

describe('강사의 수능 문제 유형으로 정답표 등록',()=>{
  it('수동 입력은 학원에서 관리하는 유형만 쓰고 풀 기본값과 하프 수정을 구분한다',()=>{
    render(<ExamKeyForm {...props}/>)
    fireEvent.click(screen.getByText('새 시험 정답표 등록'))
    const first = () => screen.getByLabelText('1번 유형') as HTMLSelectElement
    expect(first().name).toBe('tagId0')
    expect(first().value).toBe('')
    expect(Array.from(first().options).map(o=>o.text)).toEqual(['유형 선택','글의 흐름 · 글의 순서','바꾼 삽입 유형','장문 · 글의 순서'])
    fireEvent.change(first(),{target:{value:'B'}})
    fireEvent.change(screen.getByLabelText('형식'),{target:{value:'45'}})
    expect((screen.getByLabelText('36번 유형') as HTMLSelectElement).value).toBe('A')
    expect((screen.getByLabelText('38번 유형') as HTMLSelectElement).value).toBe('B')
    expect((screen.getByLabelText('43번 유형') as HTMLSelectElement).value).toBe('C')
    fireEvent.change(screen.getByLabelText('형식'),{target:{value:'12'}})
    expect(first().value).toBe('B')
  })

  it('개편 전 강사는 기존 직접 입력을 사용한다',()=>{
    render(<ExamKeyForm {...props} tags={[]}/>)
    fireEvent.click(screen.getByText('새 시험 정답표 등록'))
    expect(screen.getByLabelText('1번 유형').getAttribute('name')).toBe('type0')
  })

  it('미연결 문항은 필요한 유형만 선택해 연결할 수 있다',()=>{
    render(<MissingExamTypes {...props} exam="exam" missing={[{index:2,type:'미정'},{index:6,type:'실전 변형'}]}/>)
    fireEvent.click(screen.getByText(/유형 확인/))
    const submit=screen.getByRole('button',{name:'선택한 유형 연결'})
    expect(submit.hasAttribute('disabled')).toBe(true)
    fireEvent.change(screen.getByLabelText('3번 연결할 유형'),{target:{value:'B'}})
    expect(submit.hasAttribute('disabled')).toBe(false)
    expect(screen.queryByLabelText('1번 연결할 유형')).toBeNull()
  })

  it('서버의 강사별 활성 목록으로만 저장하며 임의 이름과 타 강사 유형은 거부한다',()=>{
    const form=new FormData()
    form.set('size','12')
    for(let i=0;i<12;i++){
      form.set('answer'+i,'1')
      form.set('points'+i,'2')
      form.set('type'+i,'임의 유형명')
      form.set('tagId'+i,'B')
    }
    expect(parseCourseItems(form,tags)[0]).toEqual({answer:1,points:2,type:'바꾼 삽입 유형',tagId:'B'})
    expect(()=>parseCourseItems(form,[])).toThrow('1번')
    form.set('tagId1','foreign')
    expect(()=>parseCourseItems(form,tags)).toThrow('2번')
    form.delete('tagId1')
    expect(()=>parseCourseItems(form,tags)).toThrow('2번')
  })

  it('최초 채점 오답은 ID와 표시용 분류를 유지하며 과거 오답 형식은 그대로 남는다',()=>{
    const classification={type:'문장 삽입',tagId:'B',typeCode:'insert',categoryId:'flow',categoryName:'글의 흐름'}
    const items = [{...classification,answer:1,points:3},{type:'어법',answer:3,points:2}]
    expect(gradeCourseAttempt(items,[2,0]).wrong).toEqual([
      {number:1,answer:1,selected:2,...classification},
      {number:2,type:'어법',answer:3,selected:0},
    ])
  })
})
