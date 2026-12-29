// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {ActionControl,AlertMessage,ChoiceInput,DataTable} from '@/components/ui/interaction'
import {NativeSelect} from '@/components/ui/native-select'
import {confirmAction} from '@/components/ui/confirm-action'

afterEach(()=>{cleanup();vi.restoreAllMocks()})

it('preserves form values and the accessible name of a native picker',()=>{
  render(<form><label>반 선택<NativeSelect name="class" defaultValue="a">
    <option value="a">기본반</option><option value="b">심화반</option>
  </NativeSelect></label></form>)
  const picker=screen.getByRole('combobox',{name:'반 선택'}) as HTMLSelectElement
  fireEvent.change(picker,{target:{value:'b'}})
  expect(new FormData(picker.form!).get('class')).toBe('b')
  expect(picker.dataset.slot).toBe('native-select')
})

it('cancels on Escape, restores focus and accepts only a deliberate click inside a sheet',async()=>{
  const original=document.createElement.bind(document)
  vi.spyOn(document,'createElement').mockImplementation((tag,options)=>{
    const element=original(tag,options)
    if(element instanceof HTMLDialogElement){
      element.showModal=()=>{element.open=true}
      element.close=()=>{element.open=false}
    }
    return element
  })
  render(<div role="dialog"><button>편집</button></div>)
  const edit=screen.getByText('편집')
  edit.focus()
  const answer=confirmAction('학생을 삭제할까요?')
  expect(await confirmAction('중복 확인')).toBe(false)
  fireEvent.keyDown(document,{key:'Escape'})
  expect(await answer).toBe(false)
  expect(document.activeElement).toBe(edit)
  const again=confirmAction('학생을 삭제할까요?')
  fireEvent.click(screen.getByText('삭제'))
  expect(await again).toBe(true)
  expect(document.querySelector('.app-confirm')).toBeNull()
})

it('keeps native form semantics for an answer and an explicit submitter',()=>{
  const submit=vi.fn()
  render(<form onSubmit={event=>{event.preventDefault();submit()}}>
    <label><ChoiceInput type="radio" name="answer" value="A"/>A</label>
    <ActionControl type="button" aria-pressed={false}>선택</ActionControl>
    <ActionControl treatment="primary" type="submit">제출</ActionControl>
  </form>)
  const answer=screen.getByRole('radio') as HTMLInputElement
  fireEvent.click(answer)
  expect(new FormData(answer.form!).get('answer')).toBe('A')
  const toggle=screen.getByRole('button',{name:'선택'})
  expect(toggle.dataset.actionStyle).toBe('choice')
  fireEvent.click(toggle)
  expect(submit).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'제출'}))
  expect(submit).toHaveBeenCalledOnce()
})

it('distinguishes an error from a save update and keeps column headers accessible',()=>{
  render(<><AlertMessage>저장 실패</AlertMessage><AlertMessage as="div" tone="info">저장 중</AlertMessage>
    <DataTable aria-label="출결"><thead><tr><th scope="col">이름</th></tr></thead></DataTable></>)
  expect(screen.getByRole('alert').textContent).toBe('저장 실패')
  expect(screen.getByRole('status').textContent).toBe('저장 중')
  expect(screen.getByRole('columnheader').closest('table')).toBe(screen.getByRole('table',{name:'출결'}))
})
