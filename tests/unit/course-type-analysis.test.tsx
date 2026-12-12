// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { CourseTypeAnalysis } from '@/components/course/course-type-analysis'
import { gradeCourseAttempt } from '@/lib/course-exam'

afterEach(cleanup)

function exam(id:string, answers:number[]) {
  const items=answers.map(()=>({type:'빈칸',points:2,answer:1}))
  return {exam:{id,title:id},items,result:gradeCourseAttempt(items,answers)}
}

it('counts recurrence across exams, independently of the number of misses on one paper',()=>{
  const {rerender}=render(<CourseTypeAnalysis results={[exam('A',[0,0])]}/>)
  expect(screen.getByText('첫 시험의 유형별 결과')).toBeTruthy()
  rerender(<CourseTypeAnalysis results={[exam('A',[0,0]),exam('B',[1])]}/>)
  expect(screen.getByText('이번 시험은 모두 맞혔어요.')).toBeTruthy()
  rerender(<CourseTypeAnalysis results={[exam('A',[0,0]),exam('B',[1]),exam('C',[0])]}/>)
  expect(screen.getByText('출제 3회 중 2회에서 오답 · 총 4문항 중 3문항')).toBeTruthy()
})
