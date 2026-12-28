// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { StudentClinic } from '@/components/course/student-clinic'
import { myClinic } from '@/app/course/clinic-actions'

vi.mock('@/app/course/clinic-actions',()=>({myClinic:vi.fn()}))

afterEach(()=>{cleanup();vi.clearAllMocks()})

it('closes the sheet on Back without saving the edited schedule',async()=>{
  const slot={id:'mon',className:null,legacy:false,weekday:0,start:'16:00',end:'17:00',scheduled:false,enrolled:true}
  vi.mocked(myClinic).mockResolvedValue({data:{version:'before',conflict:false,slots:[slot]}})
  render(<StudentClinic/>)
  fireEvent.click(await screen.findByText('요일 변경'))
  fireEvent.click(screen.getByRole('checkbox'))
  expect(screen.getByText('신청 모두 취소')).toBeTruthy()
  history.back()
  await waitFor(()=>expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('button',{name:/매주 월요일/}).textContent).toContain('16:00–17:00')
  expect(vi.mocked(myClinic).mock.calls.every(args=>!args.length)).toBe(true)
})

it('keeps the chosen days after a failed save and displays the confirmed weekly schedule',async()=>{
  const slot={id:'mon',className:null,legacy:false,weekday:0,start:'16:00',end:'17:00',scheduled:false,enrolled:false}
  const before={version:'before',conflict:false,slots:[slot]}
  const after={version:'after',conflict:false,slots:[{...slot,enrolled:true}]}
  vi.mocked(myClinic).mockResolvedValueOnce({data:before}).mockResolvedValueOnce({error:'저장 실패'})
    .mockResolvedValue({data:after})
  render(<StudentClinic/>)
  fireEvent.click(await screen.findByText('요일 신청'))
  fireEvent.click(screen.getByRole('checkbox',{name:/월요일/}))
  fireEvent.click(screen.getByText('신청하기'))
  await screen.findByText('저장 실패')
  expect(myClinic).toHaveBeenCalledWith({version:'before',ids:['mon']})
  fireEvent.click(screen.getByText('신청하기'))
  await screen.findByRole('button',{name:/매주 월요일/})
  expect(screen.getByText('요일 변경')).toBeTruthy()
})

it('keeps the newer clinic schedule when a previous request finishes after focus', async () => {
  const slot = {id:'mon',className:null,legacy:false,weekday:0,start:'16:00',end:'17:00',scheduled:false,enrolled:true}
  let finish!: (result: Awaited<ReturnType<typeof myClinic>>) => void
  vi.mocked(myClinic).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce({data:{version:'new',conflict:false,slots:[slot]}})
  render(<StudentClinic/>)
  fireEvent.focus(window)
  await screen.findByRole('button',{name:/매주 월요일/})
  await act(async () => {
    finish({data:{version:'old',conflict:false,slots:[{...slot,enrolled:false}]}})
  })
  expect(screen.getByRole('button',{name:/매주 월요일/})).toBeTruthy()
})
