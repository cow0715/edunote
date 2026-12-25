// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {useStudentTour} from '@/app/share/student-tour'

vi.mock('react-joyride',()=>({Joyride:({onEvent}:{onEvent:(e:object)=>void})=>
  <button onClick={()=>onEvent({type:'tour:end',status:'skipped'})}>건너뛰기</button>}))
function Sample({reader,auto=true}:{reader?:string;auto?:boolean}){
  const {tour,replay}=useStudentTour(reader,auto)
  return <>{tour}{replay&&<button onClick={replay}>다시 보기</button>}</>
}
afterEach(()=>{cleanup();localStorage.clear()})
it('remembers dismissal per reader and permits manual replay',async()=>{
  render(<Sample reader="one"/>)
  fireEvent.click(await screen.findByText('건너뛰기'))
  expect(localStorage.getItem('edunote:student-tour:v1:one')).toBe('skipped')
  cleanup()
  render(<Sample reader="one"/>)
  await new Promise(resolve=>setTimeout(resolve,20))
  expect(screen.queryByText('건너뛰기')).toBeNull()
  fireEvent.click(screen.getByText('다시 보기'))
  expect(await screen.findByText('건너뛰기')).toBeTruthy()
  cleanup()
  render(<Sample reader="two"/>)
  expect(await screen.findByText('건너뛰기')).toBeTruthy()
})
it('stays off for guests and deep links',()=>{
  const {rerender}=render(<Sample/>)
  expect(screen.queryByRole('button')).toBeNull()
  rerender(<Sample reader="one" auto={false}/>)
  expect(screen.queryByText('건너뛰기')).toBeNull()
})
