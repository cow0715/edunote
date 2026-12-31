// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react'
import {StudentTaskTour} from '@/components/course/student-task-tour'

vi.mock('@/components/guided-tour',()=>({GuidedTour:({steps,onEnd}:{steps:{title:string}[];onEnd:(status:string)=>void})=>
  <button onClick={()=>onEnd('skipped')}>{steps.map(s=>s.title).join('/')}</button>}))
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();vi.useRealTimers()})
function open(lesson:'answers'|'confirm'|'notes',id:string){
  vi.useFakeTimers()
  vi.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue({length:1} as DOMRectList)
  render(<><StudentTaskTour lesson={lesson} reader="a"/><span data-study-guide={id}/></>)
  act(()=>vi.advanceTimersByTime(400))
}
it('skipping input suppresses confirmation prompts but permits replay',()=>{
  open('answers','choice')
  fireEvent.click(screen.getByText('번호에 맞춰 답을 선택하세요'))
  cleanup()
  open('confirm','send')
  expect(screen.queryByText('마지막으로 확인하세요')).toBeNull()
  fireEvent.click(screen.getByText('답안 제출 방법'))
  expect(screen.getByText('마지막으로 확인하세요')).toBeTruthy()
})
it('opens note guidance only on request and remembers dismissal',()=>{
  open('notes','explain')
  expect(screen.queryByText('해설 보기')).toBeNull()
  fireEvent.click(screen.getByText('오답노트 사용법'))
  fireEvent.click(screen.getByText('해설 보기'))
  cleanup()
  open('notes','explain')
  expect(screen.queryByText('해설 보기')).toBeNull()
})
