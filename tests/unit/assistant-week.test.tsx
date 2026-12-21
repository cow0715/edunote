// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {AssistantAttendance} from '@/components/course/assistant-week'
const action=vi.hoisted(()=>vi.fn())
vi.mock('@/app/course/actions',()=>({courseAction:action}))
afterEach(()=>{cleanup();vi.unstubAllGlobals();action.mockReset()})
it('saves one student at a time, keeps failed edits and only moves after success',async()=>{
  vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>setTimeout(()=>cb(1),10))
  let finish!:(v:{ok:boolean;message:string})=>void
  action.mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve})).mockResolvedValue({ok:true,message:'저장'})
  render(<AssistantAttendance fields={{classId:'c',weekId:'w',role:'assistant'}} day="2026-12-10" historical={7}
    students={[{id:'1',name:'첫째',status:''},{id:'2',name:'둘째',status:''},{id:'3',name:'셋째',status:'late'}]}/>)
  expect(screen.getByText(/현재 입력 명단 외 출결 7건/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/미기록만/}))
  expect(screen.queryByLabelText('셋째 출결')).toBeNull()
  expect(screen.getByRole('button',{name:'전체 학생 보기 · 3명'})).toBeTruthy()
  const first=screen.getByRole('button',{name:'첫째 결석'}) as HTMLButtonElement
  fireEvent.click(first)
  const save=screen.getByRole('button',{name:'첫째 출결 저장'})
  fireEvent.click(save)
  fireEvent.click(save)
  expect(action).toHaveBeenCalledTimes(1)
  expect(first.disabled).toBe(true)
  expect((screen.getByRole('button',{name:'둘째 출석'}) as HTMLButtonElement).disabled).toBe(true)
  await act(async()=>finish({ok:false,message:'다시 확인'}))
  expect(screen.getByRole('alert').textContent).toContain('첫째')
  expect(first.getAttribute('aria-pressed')).toBe('true')
  expect(window.dispatchEvent(new Event('beforeunload',{cancelable:true}))).toBe(false)
  fireEvent.click(save)
  await waitFor(()=>expect(document.activeElement).toBe(screen.getByRole('button',{name:'둘째 출석'})))
  expect(screen.queryByLabelText('첫째 출결')).toBeNull()
  expect(Object.fromEntries(action.mock.calls[1][1])).toEqual({classId:'c',weekId:'w',role:'assistant',date:'2026-12-10',studentId:'1',op:'attendance',attendance:'absent'})
})
