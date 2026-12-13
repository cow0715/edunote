// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SheetEntry } from '@/components/course/sheet-entry'

const save = vi.hoisted(()=>vi.fn(async (_state: unknown, data: FormData)=>({ok:true,message:data.get('studentId')+' 저장'})))
vi.mock('@/app/course/actions',()=>({courseAction:save}))
afterEach(()=>{cleanup();save.mockClear()})

function openSheet(){
  render(<SheetEntry name="테스트" submitted={false} blank label="숙제지 저장" fields={{studentId:'s1',revision:'-1',op:'homeworkSheet'}}>{null}</SheetEntry>)
  const button=screen.getByRole('button',{name:/숙제지 저장/})
  expect(button.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByLabelText('냈어요'))
  fireEvent.click(screen.getByText('5일 모두 완료'))
  return button
}

it('saves five days, one exception and a numbered question for the selected student',async()=>{
  const button=openSheet()
  fireEvent.click(screen.getAllByLabelText('미완료')[2])
  fireEvent.click(screen.getByText('+ 질문 추가'))
  fireEvent.change(screen.getByLabelText('문항 번호'),{target:{value:'3'}})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'정답 근거'}})
  fireEvent.click(button)
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  const form=save.mock.calls[0][1]
  expect(Array.from({length:5},(_,i)=>form.get('dayStatus'+i))).toEqual(['완료','완료','미완료','완료','완료'])
  expect(form.get('studentId')).toBe('s1')
  expect(form.get('number0')).toBe('3')
  expect(form.get('text0')).toBe('정답 근거')
})

it('omits the checklist when changed to not submitted',async()=>{
  const button=openSheet()
  fireEvent.click(screen.getByLabelText('안 냈어요'))
  fireEvent.click(button)
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  const form=save.mock.calls[0][1]
  expect(form.get('submitted')).toBe('no')
  expect(form.has('dayStatus0')).toBe(false)
})
