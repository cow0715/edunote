// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { useState } from 'react'
import { CourseNoteContext } from '@/components/course/course-wrong-note'
import { CourseTypeAnalysis, CourseWrongNote } from '@/components/course/course-type-analysis'
import { gradeCourseAttempt } from '@/lib/course-exam'

afterEach(cleanup)

function exam(id:string, answers:number[]) {
  const items=answers.map(()=>({type:'빈칸',points:2,answer:1}))
  return {exam:{id,title:id},items,result:gradeCourseAttempt(items,answers)}
}

function history(answers: number[][]) {
  return answers.map((a,i) => exam('모의고사 '+(i+1), a))
}

function details() {
  const button = screen.getByRole('button',{name:'전체 유형과 영역별 정답률'})
  expect(button.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  return within(screen.getByRole('list',{name:'유형별 누적 정답률'}))
}

it('성적과 시험별 기록을 반복하지 않고 분류 가능한 복습 유형을 먼저 제안한다', () => {
  const results = history(Array(24).fill([0,0,1,1]))
  render(<CourseTypeAnalysis results={results}/>)
  expect(screen.getByRole('heading',{name:/빈칸\s*부터/})).toBeTruthy()
  expect(screen.getByRole('heading',{name:'먼저 복습할 유형'})).toBeTruthy()
  expect(screen.getByText('50%')).toBeTruthy()
  expect(screen.queryByText('모의고사 24')).toBeNull()
  expect(screen.queryByText('지난 성적')).toBeNull()
  expect(screen.queryByRole('group',{name:'회차별 기록'})).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.queryByText(/다시 풀 문제|재시험|오답률/)).toBeNull()
  const all = details()
  expect(all.getByText(/우선 보완 · 48\/96/)).toBeTruthy()
  expect(all.getByText('50%')).toBeTruthy()
})

it('표본이 적을 때는 한 번 틀린 유형을 약점으로, 한 번 맞힌 유형을 강점으로 단정하지 않는다', () => {
  const {rerender} = render(<CourseTypeAnalysis results={[exam('A',[0,1])]}/>)
  expect(screen.getByText('오답이 있는 유형')).toBeTruthy()
  expect(screen.queryByText('먼저 복습할 유형')).toBeNull()
  expect(screen.getByText('2문제 중 1문제 정답')).toBeTruthy()
  expect(screen.getByText('정답률 50%')).toBeTruthy()
  expect(screen.getByText(/보기를 가리고/)).toBeTruthy()
  rerender(<CourseTypeAnalysis parent results={history([[0,1],[1,1]])}/>)
  expect(screen.getByText('모의고사 2회 누적 분석')).toBeTruthy()
  expect(screen.getByText(/직전보다 50%p 올랐어요/)).toBeTruthy()
  expect(screen.getByText('4문제 중 1문제 오답')).toBeTruthy()
  expect(screen.getByText(/앞뒤 문장에서/)).toBeTruthy()
  rerender(<CourseTypeAnalysis results={history(Array(2).fill(Array(6).fill(0)))}/>)
  expect(screen.queryByText('먼저 복습할 유형')).toBeNull()
  rerender(<CourseTypeAnalysis results={history(Array(9).fill([0]))}/>)
  expect(screen.queryByText('먼저 복습할 유형')).toBeNull()
  rerender(<CourseTypeAnalysis results={history([[1]])}/>)
  expect(screen.getByRole('heading',{name:/모든 문제를/})).toBeTruthy()
  expect(screen.queryByText('잘하는 유형')).toBeNull()
  rerender(<CourseTypeAnalysis results={history(Array(10).fill([1]))}/>)
  expect(screen.getByText('잘하는 유형')).toBeTruthy()
  expect(screen.getByText('100%')).toBeTruthy()
})

it('실제 출제 기준으로 최근 회복은 추천에서 제외하고 최근 정답률이 낮은 유형은 기간을 구분한다', () => {
  const recent = (n: number, value: number) => Array.from({length:n},()=>Array(4).fill(value))
  const results = history([...recent(9,0),...recent(4,1)])
  const {rerender} = render(<CourseTypeAnalysis results={results}/>)
  expect(screen.queryByText('먼저 복습할 유형')).toBeNull()
  expect(screen.getByText(/최근 4회 출제된 16문제 중 16문제/)).toBeTruthy()
  rerender(<CourseTypeAnalysis results={history([...recent(16,1),...recent(4,0)])}/>)
  expect(screen.getByText('먼저 복습할 유형')).toBeTruthy()
  expect(screen.getByText('최근 4회 기준')).toBeTruthy()
  expect(screen.getByText('0%')).toBeTruthy()
  expect(screen.queryByText('잘하는 유형')).toBeNull()
  expect(details().getByText('80%')).toBeTruthy()
})

it('서로 다른 유형을 강점과 복습에 구분하고 첫 화면에는 최대 세 가지씩 표시한다', () => {
  const items=['빈칸','어법','요지','순서','어휘','제목','삽입','듣기'].map(type=>({type,points:2,answer:1}))
  const result=gradeCourseAttempt(items,[0,0,0,0,1,1,1,1])
  const results=Array.from({length:10}, (_,i)=>({exam:{id:String(i),title:'시험'},items,result}))
  render(<CourseTypeAnalysis results={results}/>)
  expect(screen.getAllByRole('listitem')).toHaveLength(6)
  expect(screen.getAllByText('100%')).toHaveLength(3)
  expect(screen.getAllByText('0%')).toHaveLength(3)
  const all=details()
  expect(all.getAllByRole('listitem')).toHaveLength(8)

  HTMLDialogElement.prototype.showModal = function(){this.open=true}
  HTMLDialogElement.prototype.close = function(){this.open=false}
  fireEvent.click(screen.getByRole('button',{name:/^유형 상태 ·/}))
  fireEvent.click(screen.getByRole('button',{name:/^안정적 [0-9]+$/}))
  expect(all.getAllByRole('listitem')).toHaveLength(4)
  fireEvent.change(screen.getByRole('searchbox'), {target:{value:'제목'}})
  expect(all.getAllByRole('listitem')).toHaveLength(1)
  fireEvent.change(screen.getByRole('searchbox'), {target:{value:'없는 유형'}})
  expect(screen.getByText('해당하는 유형이 없어요.')).toBeTruthy()
})

it('미출제 유형은 집계하지 않고 영역에는 정답 수를 문항 수로 나눈 결과와 하위 유형만 보여준다', () => {
  const results=[exam('A',[1]),exam('B',[0,0,0])]
  render(<CourseTypeAnalysis results={results}/>)
  details()
  fireEvent.click(screen.getByRole('button',{name:'영역별'}))
  fireEvent.click(screen.getByRole('button',{name:/빈칸추론 1\/4 정답 25%/}))
  expect(screen.getByRole('list',{name:'빈칸추론 세부 유형'})).toBeTruthy()
  expect(screen.queryByText('대의파악')).toBeNull()
  expect(screen.queryByRole('link')).toBeNull()
})

it('별도 체험 화면은 해설이 있는 문제에만 유형별 연습을 제공한다', () => {
  const results=[exam('A',[0,0])]
  const {rerender}=render(<CourseTypeAnalysis results={results} typePracticeHref={type=>'/play/'+type}/>)
  expect(screen.queryByRole('link')).toBeNull()
  Object.assign(results[0].exam, {package_name:'package'})
  rerender(<CourseTypeAnalysis results={results} typePracticeHref={type=>'/play/'+type}/>)
  expect(screen.getByRole('link',{name:/빈칸.*연습하기/}).getAttribute('href')).toBe('/play/빈칸')
})

it('같은 이름인 듣기·독해 태그를 분리하고 선택한 유형 ID로 오답과 재연습을 연결한다', () => {
  const items = [
    {type:'목적',tagId:'a',categoryId:'listening',categoryName:'듣기',points:2,answer:1},
    {type:'목적',tagId:'b',categoryId:'reading',categoryName:'독해',points:2,answer:1},
    {type:'목적',tagId:'b',categoryId:'reading',categoryName:'독해',points:2,answer:1},
  ]
  const result = gradeCourseAttempt(items,[2,2,1])
  const results = [{exam:{id:'exam',title:'제1회',package_name:'exam'},items,result}]
  function Student() {
    const [type, open] = useState<string|null>(null)
    return <CourseNoteContext.Provider value={{type,open,clear:()=>open(null)}}>
      {type ? <CourseWrongNote periodId="winter" results={results}/> : <CourseTypeAnalysis results={results}/>}
    </CourseNoteContext.Provider>
  }
  const {rerender} = render(<Student/>)
  const all = details()
  expect(all.getByRole('button',{name:/듣기 · 목적.*0\/1/})).toBeTruthy()
  expect(all.getByRole('button',{name:/독해 · 목적.*1\/2/})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'영역별'}))
  fireEvent.click(screen.getByRole('button',{name:/독해 1\/2 정답 50%/}))
  const reading = within(screen.getByRole('list',{name:'독해 세부 유형'}))
  expect(reading.queryByText(/듣기/)).toBeNull()
  fireEvent.click(reading.getByRole('button',{name:/독해 · 목적.*오답 보기/}))
  expect(screen.getByRole('heading',{name:'독해 · 목적 오답노트'})).toBeTruthy()
  expect(screen.getByText('처음 틀린 문제 1개')).toBeTruthy()
  expect(screen.getByRole('link',{name:'1문제 연습하기'}).getAttribute('href')).toBe('/course/practice/type?tagId=b&periodId=winter')
  expect(screen.getByRole('link',{name:/2번.*해설 보기/}).getAttribute('href')).toBe('/course/review/exam/2')
  expect(screen.queryByRole('link',{name:/1번.*해설 보기/})).toBeNull()

  rerender(<CourseTypeAnalysis results={results} parent/>)
  details()
  fireEvent.click(screen.getByRole('button',{name:'영역별'}))
  fireEvent.click(screen.getByRole('button',{name:/듣기 0\/1 정답 0%/}))
  expect(screen.getByRole('list',{name:'듣기 세부 유형'})).toBeTruthy()
  expect(screen.queryByRole('button',{name:/오답 보기/})).toBeNull()
})

it('강사가 변경한 이름을 표시하면서 복습 팁은 유형 코드에 맞춰 제공한다', () => {
  const items = [{type:'다음 대사',tagId:'a',typeCode:'listen_response',categoryName:'대화',points:2,answer:1}]
  const result = gradeCourseAttempt(items,[0])
  const results = Array.from({length:10},(_,i)=>({exam:{id:String(i),title:'시험'},items,result}))
  render(<CourseTypeAnalysis results={results}/>)
  expect(screen.getByRole('heading',{name:/다음 대사.*부터/})).toBeTruthy()
  expect(screen.getByText(/다시 듣고/)).toBeTruthy()
})

it('오답노트에서 최초 오답 복습과 남은 재시험을 구별하고 통과한 시험의 응시 링크를 숨긴다',()=>{
  const row = exam('A',[0,0,0,1])
  const paper = {...row,exam:{...row.exam,package_name:'half'}}
  const round = {answers:[1,1,2],remaining:[3],submittedAt:'2026-12-15'}
  const {rerender}=render(<CourseWrongNote results={[{...paper,rounds:[round]}]}/>)
  expect(screen.getByText('최초 오답 3개 · 오답 복습률 67% · 2/3')).toBeTruthy()
  expect(screen.getByRole('link',{name:'남은 오답 다시 풀기'}).getAttribute('href')).toBe('/course/task/omr/A')
  expect(screen.getByRole('link',{name:'최초 오답 3개 연습하기'}).getAttribute('href')).toContain('practice=all')
  expect(screen.getByRole('link',{name:/1번 빈칸 해설 보기/})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/남은 문제만 보기/}))
  expect(screen.queryByRole('link',{name:/1번 빈칸 해설 보기/})).toBeNull()
  expect(screen.getByRole('link',{name:/3번 빈칸 해설 보기/})).toBeTruthy()
  rerender(<CourseWrongNote results={[{...paper,rounds:[round,{...round,answers:[1],remaining:[]}]}]}/>)
  expect(screen.queryByRole('link',{name:/남은 오답 다시 풀기/})).toBeNull()
  expect(screen.getByText('최초 오답 3개 · 오답 복습률 100% · 3/3')).toBeTruthy()
})
