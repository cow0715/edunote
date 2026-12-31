// @vitest-environment jsdom
import Link from 'next/link'
import {afterEach, expect, it, vi} from 'vitest'
import {act, cleanup, fireEvent, render, screen, waitFor} from '@testing-library/react'
import {ActionForm} from '@/components/course/action-form'
import {AssistantTabs} from '@/components/course/assistant-week'
import {SheetEntry} from '@/components/course/sheet-entry'
import {SettingsEditContext, useSettingsPanels} from '@/components/grade/settings-edit-state'
import {UnsavedChangesGuard} from '@/components/grade/unsaved-changes-guard'

const save=vi.hoisted(()=>vi.fn())
vi.mock('@/app/course/actions',()=>({courseAction:save}))
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams()}))
vi.mock('@/components/course/course-panel',()=>({usePanelRefresh:()=>null}))
afterEach(()=>{cleanup();save.mockReset()})

function TeacherRecords(){
  const {reportPanel,dirty,busy}=useSettingsPanels()
  return <SettingsEditContext.Provider value={reportPanel}>
    <UnsavedChangesGuard dirty={dirty} busy={busy}/>
    <Link href="/dashboard">홈</Link>
    <SheetEntry name="첫째" fields={{studentId:'a',revision:'-1'}} label="저장" submitted={false} blank={false}>{null}</SheetEntry>
    <SheetEntry name="둘째" fields={{studentId:'b',revision:'-1'}} label="저장" submitted={false} blank={false}>{null}</SheetEntry>
  </SettingsEditContext.Provider>
}
const leaving=()=>window.dispatchEvent(new Event('beforeunload',{cancelable:true}))
it('protects simultaneous student edits and retains choices after cancelling navigation',async()=>{
  render(<TeacherRecords/>)
  expect(leaving()).toBe(true)
  const choices=screen.getAllByLabelText('안 냈어요') as HTMLInputElement[]
  choices.forEach(input=>fireEvent.click(input))
  expect(leaving()).toBe(false)
  const home=screen.getByRole('link')
  fireEvent.click(home)
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button',{name:'계속 편집'}))
  await waitFor(()=>expect(document.activeElement).toBe(home))
  expect(choices.every(input=>input.checked)).toBe(true)
  save.mockResolvedValue({ok:true,message:'완료'})
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:/첫째.*미제출 기록/}))})
  expect(leaving()).toBe(false)
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:/둘째.*미제출 기록/}))})
  expect(leaving()).toBe(true)
})

it('preserves an assistant reply through a lost connection and retries with the same snapshot',async()=>{
  save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ok:true,message:'완료'})
  render(<AssistantTabs questions={0} hasWeek>
    <ActionForm fields={{op:'review'}} label="등록"><textarea aria-label="답변" name="staff_note"/></ActionForm>
  </AssistantTabs>)
  const input=screen.getByLabelText('답변') as HTMLTextAreaElement
  fireEvent.change(input,{target:{value:'임시 답변'}})
  await act(async()=>{fireEvent.click(screen.getByText('등록'))})
  expect(screen.getByRole('alert').textContent).toContain('입력은 유지')
  expect(input.value).toBe('임시 답변')
  expect(leaving()).toBe(false)
  await act(async()=>{fireEvent.click(screen.getByText('등록'))})
  expect(save.mock.calls[1][1].get('staff_note')).toBe('임시 답변')
  expect(input.value).toBe('')
  expect(leaving()).toBe(true)
})

it('locks a checklist and blocks navigation while saving it',async()=>{
  let resolve!:(value:{ok:boolean;message:string})=>void
  save.mockImplementationOnce(()=>new Promise(done=>{resolve=done}))
  const saved=vi.fn()
  render(<AssistantTabs questions={0} hasWeek>
    <ActionForm fields={{op:'weekTasks'}} label="저장" onSaved={saved}>
      <textarea aria-label="목록" name="tasks" value="과제" readOnly/>
    </ActionForm>
  </AssistantTabs>)
  const input=screen.getByLabelText('목록')
  fireEvent.click(screen.getByText('저장'))
  expect(input.matches(':disabled')).toBe(true)
  expect(leaving()).toBe(false)
  await act(async()=>resolve({ok:true,message:'완료'}))
  expect(saved).toHaveBeenCalledTimes(1)
  expect(input.matches(':disabled')).toBe(false)
  expect(leaving()).toBe(true)
})
