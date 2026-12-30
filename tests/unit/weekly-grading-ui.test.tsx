// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { GradingPanel } from '@/components/materials/grading-panel'
import { confirmAction } from '@/components/ui/confirm-action'
import type { MockPreview } from '@/lib/weekly-mock'

vi.mock('@/components/ui/confirm-action', () => ({ confirmAction: vi.fn() }))
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks() })

const preview: MockPreview = {
  title:'하프 1회', kind:'half_mock', form:'A', number:1, fingerprint:'fp', externalId:null,
  units:12, total:24, paper:'', commentary:'', warnings:[], answersMatched:true,
  items:Array.from({length:12},(_,i)=>({
    seat:i+1, original:i+18, answer:1, points:2, type:'reading', stem:'', passage:'', choices:[],
    unit:String(i+1), explanation:'',
  })),
}
it('rechecks teacher confirmation after edits and assigns two independent weeks only after approval', async () => {
  const points = [3, ...Array(11).fill(2)]
  const classes = ['월수반','주말반'].map((name,i)=>({
    id:'c'+i,name,weeks:[{id:'w'+i,label:(i+2)+'주차',assigned:false}],
  }))
  const approved = { hash:'hash',approval:{ points,at:'today' },classes }
  const http = vi.fn()
  for (const result of [{hash:'hash',approval:null,classes:[]},{message:'승인 완료'},approved,
    {message:'2개 반 배정 완료'},approved]) http.mockResolvedValueOnce(Response.json(result))
  vi.stubGlobal('fetch', http)
  vi.mocked(confirmAction).mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  render(<GradingPanel id="m" preview={preview}/>)
  fireEvent.click(screen.getByText('채점·배정 관리'))
  const check = await screen.findByRole('checkbox')
  fireEvent.click(check)
  fireEvent.change(screen.getByLabelText('1번 배점'),{target:{value:'3'}})
  expect((check as HTMLInputElement).checked).toBe(false)
  expect(screen.queryByLabelText('월수반 주차')).toBeNull()
  fireEvent.click(check)
  fireEvent.click(screen.getByText('배점 확정 및 채점 승인'))
  await screen.findByText('채점 승인 완료 · 25점')
  expect(JSON.parse(http.mock.calls[1][1].body)).toMatchObject({op:'approve',points,approved:true})
  expect(screen.queryByLabelText('1번 배점')).toBeNull()
  for (const c of classes) fireEvent.change(screen.getByLabelText(c.name+' 주차'),{target:{value:c.weeks[0].id}})
  const submit = screen.getByText('선택한 2개 반에 배정')
  fireEvent.click(submit)
  await waitFor(()=>expect((submit as HTMLButtonElement).disabled).toBe(false))
  expect(http).toHaveBeenCalledTimes(3)
  fireEvent.click(submit)
  await screen.findByText('2개 반 배정 완료')
  expect(JSON.parse(http.mock.calls[3][1].body)).toEqual({ op:'assign',materialId:'m',
    targets:[{classId:'c0',weekId:'w0'},{classId:'c1',weekId:'w1'}] })
})
