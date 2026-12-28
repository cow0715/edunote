// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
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
