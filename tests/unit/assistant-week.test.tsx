// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {AssistantRosterList} from '@/components/course/assistant-roster-list'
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
  expect(Object.fromEntries(action.mock.calls[1][1])).toEqual({classId:'c',weekId:'w',role:'assistant',date:'2026-12-10',studentId:'1',op:'attendance',attendance:'absent',expected:'',notify:'no'})
})

it('조교가 이름으로 좁힌 명단에서 저장해도 다른 학생의 미기록과 수정값을 유지한다',async()=>{
  vi.stubGlobal('requestAnimationFrame',(cb:FrameRequestCallback)=>setTimeout(()=>cb(1),10))
  action.mockResolvedValue({ok:true,message:'저장'})
  const students=Array.from({length:16},(_,i)=>({id:String(i),name:'학생'+i,status:''}))
  render(<AssistantAttendance students={students} fields={{}} day="2026-12-10" historical={0}/>)
  fireEvent.click(screen.getByRole('button',{name:'학생2 지각'}))
  const search=screen.getByRole('searchbox')
  fireEvent.change(search,{target:{value:'학생 13'}})
  expect(screen.getByText('검색 결과 1명')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'학생13 출석'}))
  fireEvent.click(screen.getByRole('button',{name:'학생13 출결 저장'}))
  expect(await screen.findByText(/다른 학생의 미기록/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'검색어 지우기'}))
  expect(screen.getByRole('button',{name:'학생2 지각'}).getAttribute('aria-pressed')).toBe('true')
  expect(action).toHaveBeenCalledTimes(1)
})

it('학생 관리의 가입 확인 필터와 검색은 편집 중인 학생 이름을 유지한다',()=>{
  render(<AssistantRosterList items={[
    {id:'a',name:'김서연',linked:true,content:<input aria-label="수정 이름" defaultValue="김서연"/>},
    {id:'b',name:'정규리',linked:false,content:<button>정규리 안내</button>},
  ]}/>)
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'김서영'}})
  fireEvent.click(screen.getByRole('button',{name:'가입 확인 필요 1명'}))
  expect(screen.queryByRole('textbox')).toBeNull()
  fireEvent.change(screen.getByRole('searchbox'),{target:{value:'규 리'}})
  expect(screen.getByRole('button',{name:'정규리 안내'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'검색어 지우기'}))
  fireEvent.click(screen.getByRole('button',{name:'전체 2명'}))
  expect((screen.getByRole('textbox') as HTMLInputElement).value).toBe('김서영')
})
