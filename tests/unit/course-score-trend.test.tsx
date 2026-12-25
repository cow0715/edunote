// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { CourseRecords, CourseRecordTarget } from '@/components/course/course-records'
import { CourseScoreTrend } from '@/components/course/course-score-trend'

afterEach(cleanup)

function scores(count: number) {
  return Array.from({length: count}, (_, i) => ({
    id: 'exam-' + (count - i), title: (count - i) + '회 모의고사', score: count - i - 1, total: 100,
  }))
}

function chartButtons() {
  return within(screen.getByRole('group', {name: '회차별 기록'})).getAllByRole('button')
}

it('shares the initial selected week and graph changes with the score and retry details',()=>{
  const rows=scores(3)
  render(<CourseRecordTarget.Provider value={{id:'mock-exam-2'}}>
    <CourseRecords title="모의고사 성적 기록" entries={rows.map(r=>({
      id:'mock-'+r.id,label:r.title,content:<p>점수 {r.id}</p>,extra:<p>재시험 {r.id}</p>
    }))}>
      <CourseScoreTrend newestFirst={rows}/>
    </CourseRecords>
  </CourseRecordTarget.Provider>)
  fireEvent.click(screen.getByText('재시험 및 오답 상세'))
  expect(screen.getByRole('status').textContent).toContain('2회 모의고사')
  fireEvent.click(screen.getByRole('button',{name:'지난 성적'}))
  fireEvent.click(chartButtons()[0])
  expect(screen.getByText('점수 exam-1')).toBeTruthy()
  expect(screen.getByText('재시험 exam-1')).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('1회 모의고사')
})

it('omits the card when there are no scored exams', () => {
  const {container} = render(<CourseScoreTrend newestFirst={[]}/>)
  expect(container.childElementCount).toBe(0)
})

it('keeps a single result, including zero points, with its real week and no empty controls', () => {
  render(<CourseScoreTrend newestFirst={[{...scores(1)[0], week: 7, date: '2026-12-02'}]}/>)
  const status = screen.getByRole('status')
  expect(status.textContent).toContain('0점 / 100점')
  expect(status.textContent).toContain('7주차 · 12/2')
  expect(status.textContent).toContain('1회 모의고사')
  expect(screen.queryByRole('button')).toBeNull()
  expect(screen.queryByRole('img')).toBeNull()
})

it('keeps one graph and collapses the nested mobile history together with the trend', () => {
  render(<CourseScoreTrend newestFirst={scores(3)}/>)
  const trend = screen.getByRole('button', {name: '지난 성적'})
  const history = screen.getByRole('button', {name: '시험 목록 보기'})
  const chart = document.getElementById(trend.getAttribute('aria-controls')!)!
  expect(trend.classList.contains('md:hidden')).toBe(true)
  expect(trend.getAttribute('aria-expanded')).toBe('false')
  expect(chart.classList.contains('hidden')).toBe(true)
  expect(chart.classList.contains('md:block')).toBe(true)
  expect(chart.contains(screen.getByRole('group', {name: '회차별 기록'}))).toBe(true)
  fireEvent.click(trend)
  expect(trend.getAttribute('aria-expanded')).toBe('true')
  expect(chart.classList.contains('hidden')).toBe(false)
  expect(chart.contains(history)).toBe(true)
  fireEvent.click(history)
  expect(trend.getAttribute('aria-expanded')).toBe('true')
  expect(history.getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('list', {name: '전체 모의고사 성적'})).toBeTruthy()
  fireEvent.click(trend)
  expect(history.getAttribute('aria-expanded')).toBe('false')
  expect(trend.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('list')).toBeNull()
})

it('starts at the latest score and compares each selection to its own preceding exam', () => {
  const data = [83, 78, 84, 84].map((score, i) => ({...scores(4)[i], score, week: 10 - i}))
  render(<CourseScoreTrend newestFirst={data}/>)
  const buttons = chartButtons()
  expect(buttons).toHaveLength(4)
  expect(buttons.map(button => button.getAttribute('aria-pressed'))).toEqual(['false','false','false','true'])
  const status = screen.getByRole('status')
  expect(status.textContent).toContain('83점 / 100점')
  expect(status.textContent).toContain('지난번보다 5점 상승')
  fireEvent.click(buttons[2])
  expect(status.textContent).toContain('9주차')
  expect(status.textContent).toContain('지난번보다 6점 하락')
  fireEvent.click(buttons[1])
  expect(status.textContent).toContain('지난 시험과 같아요')
  fireEvent.click(buttons[0])
  expect(status.textContent).not.toContain('지난번보다')
  expect(status.textContent).toContain('1회 모의고사')
})

it('shows all results newest first on request and returns focus to an older selected point', () => {
  const data = scores(52)
  render(<CourseScoreTrend newestFirst={data}/>)
  const trigger = screen.getByRole('button', {name: '전체 52회'})
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  expect(screen.queryByRole('list')).toBeNull()
  fireEvent.click(trigger)
  const list = screen.getByRole('list', {name: '전체 모의고사 성적'})
  const rows = within(list).getAllByRole('button')
  expect(document.getElementById(trigger.getAttribute('aria-controls')!)?.contains(list)).toBe(true)
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(rows.map(row => row.textContent)).toEqual(data.map(exam => exam.title + exam.score + '/100점'))
  expect(rows[0].getAttribute('aria-current')).toBe('true')
  fireEvent.click(rows.at(-1)!)
  expect(screen.queryByRole('list')).toBeNull()
  expect(screen.getByRole('button', {name: '지난 성적'}).getAttribute('aria-expanded')).toBe('true')
  const points = chartButtons()
  expect(points[0].getAttribute('aria-pressed')).toBe('true')
  expect(document.activeElement).toBe(points[0])
  expect(screen.getByRole('status').textContent).toContain('0점 / 100점')
  expect(data).toEqual(scores(52))
})

it('keeps raw scores in the summary and list, comparing only matching totals', () => {
  const title = '모의고사'.repeat(30)
  render(<CourseScoreTrend newestFirst={[
    {id: 'full', title, score: 80, total: 100, date: '2026-12-09'},
    {id: 'half', title: '하프 2회', score: 24, total: 30, date: '2026-12-02'},
    {id: 'first', title: '하프 1회', score: 22, total: 30, date: '2026-11-25'},
  ]}/>)
  const status = screen.getByRole('status')
  expect(status.textContent).toContain(title)
  expect(status.textContent).not.toContain('지난번보다')
  expect(screen.getByRole('img', {name: /득점률/})).toBeTruthy()
  const [, half, full] = chartButtons()
  expect(within(half).getByText('12/2')).toBeTruthy()
  expect(within(half).getByText('80%')).toBeTruthy()
  expect(half.getAttribute('aria-label')).toContain('30점 만점에 24점')
  expect(half.querySelector('circle')?.getAttribute('cy')).toEqual(full.querySelector('circle')?.getAttribute('cy'))
  fireEvent.click(half)
  expect(status.textContent).toContain('24점 / 30점')
  expect(status.textContent).toContain('지난번보다 2점 상승')
  fireEvent.click(screen.getByRole('button', {name: '전체 3회'}))
  const history = within(screen.getByRole('list'))
  expect(history.getByText('24/30점')).toBeTruthy()
  expect(history.getByText('80/100점')).toBeTruthy()
})

it('labels equal-scale exams in points even when the maximum is below 100', () => {
  render(<CourseScoreTrend newestFirst={[
    {id: 'half', title: '하프 2회', score: 24, total: 30},
    {id: 'first', title: '하프 1회', score: 22, total: 30},
  ]}/>)
  const [, half] = chartButtons()
  expect(within(half).getByText('24')).toBeTruthy()
  expect(within(half).getByText('2회')).toBeTruthy()
  expect(screen.getByRole('img', {name: /30점 만점/})).toBeTruthy()
})

it('resets the open list and selection on switching to a new period', () => {
  const {rerender} = render(<CourseScoreTrend newestFirst={scores(3)}/>)
  fireEvent.click(chartButtons()[0])
  fireEvent.click(screen.getByRole('button', {name: '전체 3회'}))
  rerender(<CourseScoreTrend newestFirst={scores(4)}/>)
  expect(screen.queryByRole('list')).toBeNull()
  expect(screen.getByRole('status').textContent).toContain('4회 모의고사')
})

it('shows the selected exam’s question numbers and separates ungraded practice from a required retake', () => {
  const [current, previous, first, earliest] = scores(4)
  const groups = [{type:'빈칸 추론', numbers:[31, 33], href:'/review/current/31?practice=type'}]
  render(<CourseScoreTrend newestFirst={[
    {...current, review: {groups, retry:{round:2,remaining:[33],href:'/course/task/omr/current'}}},
    {...previous, review: {groups:[{type:'글의 순서', numbers:[36]}], retry:{round:1,remaining:[]}}},
    {...first, review: null},
    earliest,
  ]}/>)
  expect(screen.getByRole('heading', {name: '다시 풀 문제 1개'})).toBeTruthy()
  expect(screen.getByText('33번')).toBeTruthy()
  expect(screen.queryByText(/31번/)).toBeNull()
  expect(screen.queryByRole('link', {name:/복습하기/})).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: '처음 틀린 문제 2개 보기'}))
  expect(screen.getByRole('link', {name: /빈칸 추론.*31번, 33번.*복습하기/}).getAttribute('href')).toBe('/review/current/31?practice=type')
  expect(screen.getByRole('link', {name:'2차 재시험 응시하기 · 1문제'}).getAttribute('href')).toBe('/course/task/omr/current')
  const buttons = chartButtons()
  fireEvent.click(buttons[2])
  expect(screen.getByText('글의 순서')).toBeTruthy()
  expect(screen.getByText('1차 재시험 통과')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  fireEvent.click(buttons[1])
  expect(screen.queryByText('1차 재시험 통과')).toBeNull()
  expect(screen.getByText('이번 시험은 모두 맞혔어요.')).toBeTruthy()
  fireEvent.click(buttons[0])
  expect(screen.queryByText('이번 시험은 모두 맞혔어요.')).toBeNull()
})

it('limits the first view to three types and opens remaining mistakes on demand', () => {
  const groups = ['빈칸','순서','요지','어법'].map((type,i) => ({type,numbers:[i+1]}))
  render(<CourseScoreTrend newestFirst={[{...scores(1)[0],review:{groups}}]}/>)
  expect(screen.getByText('틀린 문제 4개')).toBeTruthy()
  expect(screen.queryByText('어법')).toBeNull()
  fireEvent.click(screen.getByRole('button', {name:'나머지 1개 유형 보기'}))
  expect(screen.getByText('어법')).toBeTruthy()
})
