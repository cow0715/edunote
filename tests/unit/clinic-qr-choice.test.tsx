// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import {QrCheck} from '@/app/join/class/qr-check'
import {checkIn} from '@/app/join/class/actions'

vi.mock('@/app/join/class/actions',()=>({checkIn:vi.fn()}))
vi.mock('@/components/course/kakao-button',()=>({AttendanceLogin:()=>null}))
afterEach(()=>{cleanup();vi.resetAllMocks()})

it('shows overlapping lessons, then submits only the selected clinic',async()=>{
  vi.mocked(checkIn).mockResolvedValueOnce({message:'수업 선택',choices:[
    {id:'regular',label:'정규수업',time:'17:00–19:00'},
    {id:'slot',label:'클리닉',time:'18:00–19:00'},
  ]}).mockResolvedValueOnce({message:'클리닉 출석을 완료했어요',time:'18:10'})
  render(<QrCheck qr="fixed"/>)
  const option=await screen.findByRole('button',{name:/클리닉/})
  expect(checkIn).toHaveBeenCalledTimes(1)
  fireEvent.click(option)
  expect(await screen.findByText('18:10')).toBeTruthy()
  expect(checkIn).toHaveBeenLastCalledWith('fixed','slot')
  expect(screen.queryByRole('button')).toBeNull()
})

it('renders the server arrival without scanning again on visibility changes',()=>{
  render(<QrCheck qr="fixed" initial={{time:'18:10',message:'출석을 완료했어요'}}/>)
  fireEvent(document,new Event('visibilitychange'))
  expect(screen.getByText('18:10')).toBeTruthy()
  expect(checkIn).not.toHaveBeenCalled()
})
