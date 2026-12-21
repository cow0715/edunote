import { describe, expect, it } from 'vitest'
import { gradeCourseAttempt, parseCourseItems, validCourseAnswers } from '@/lib/course-exam'

describe('수능반 직접 입력',()=>{
  const fixture = (size:number) => {
    const data=new FormData()
    data.set('size',String(size))
    for(let i=0;i<size;i++) {
      data.set('answer'+i,'1')
      data.set('points'+i,i<10?'3':'2')
      data.set('type'+i,'빈칸')
    }
    return data
  }
  it('하프의 실제 배점, 유형, 미응답을 보존한다',()=>{
    const items=parseCourseItems(fixture(12))
    const result=gradeCourseAttempt(items,[0,...Array(11).fill(1)])
    expect(result).toMatchObject({total:34, score:31,correct:11,grade:null,wrong:[{number:1,selected:0,answer:1,type:'빈칸'}]})
  })
  it('풀 시험만 절대등급을 산출한다',()=>{
    const form=fixture(45)
    expect(gradeCourseAttempt(parseCourseItems(form),Array(45).fill(1)).grade).toBe(1)
    form.set('points0','2')
    expect(()=>parseCourseItems(form)).toThrow('100점')
  })
  it('잘못된 길이와 선택값을 거절한다',()=>{
    expect(validCourseAnswers([1,2],12)).toBe(false)
    expect(validCourseAnswers([6],1)).toBe(false)
    expect(validCourseAnswers(['1'],1)).toBe(false)
    expect(()=>parseCourseItems(fixture(13))).toThrow()
  })
})
