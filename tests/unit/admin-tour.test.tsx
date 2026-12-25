// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,act} from '@testing-library/react'
import {AdminTour} from '@/components/course/admin-tour'

vi.mock('@/components/guided-tour',()=>({GuidedTour:({steps,onEnd}:{steps:{title:string}[];onEnd:()=>void})=>
  <button onClick={onEnd}>{steps.map(s=>s.title).join('/')}</button>}))
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();vi.useRealTimers()})
it('runs once per teacher, supports replay and skips missing controls',()=>{
  vi.useFakeTimers()
  vi.spyOn(HTMLElement.prototype,'getClientRects').mockReturnValue({length:1} as DOMRectList)
  function open(reader:string){
    render(<main id="admin-content" data-tour-reader={reader}><AdminTour page="classroom"/><span data-admin-tour="calendar"/></main>)
    act(()=>vi.advanceTimersByTime(500))
  }
  open('a')
  fireEvent.click(screen.getByText('수업일 선택'))
  cleanup()
  open('a')
  expect(screen.queryByText('수업일 선택')).toBeNull()
  fireEvent.click(screen.getByText('사용법'))
  expect(screen.getByText('수업일 선택')).toBeTruthy()
  cleanup()
  open('b')
  expect(screen.getByText('수업일 선택')).toBeTruthy()
})
it('never starts over an open registration dialog',()=>{
  vi.useFakeTimers()
  render(<main id="admin-content" data-tour-reader="a"><AdminTour page="mock"/><dialog open/></main>)
  act(()=>vi.advanceTimersByTime(500))
  expect(localStorage.length).toBe(0)
})
