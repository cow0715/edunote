// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { SheetEntry, StudentList } from '@/components/course/sheet-entry'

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

it('keeps questions and optional notes after a failed submission and retries with the same values',async()=>{
  save.mockResolvedValueOnce({ok:false,message:'저장하지 못했습니다.'})
  const button=openSheet()
  fireEvent.click(screen.getByText('+ 질문 추가'))
  fireEvent.change(screen.getByLabelText('문항 번호'),{target:{value:'5'}})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'문법 질문'}})
  fireEvent.change(screen.getByLabelText('선생님 확인'),{target:{value:'채점 확인'}})
  fireEvent.click(button)
  await screen.findByText('저장하지 못했습니다.')
  expect((screen.getByLabelText('질문 내용') as HTMLTextAreaElement).value).toBe('문법 질문')
  fireEvent.click(button)
  await waitFor(()=>expect(save).toHaveBeenCalledTimes(2))
  expect(save.mock.calls[1][1].get('number0')).toBe('5')
  expect(save.mock.calls[1][1].get('teacher')).toBe('채점 확인')
})

function roster(){
  const rows=['가람','나래','다인'].map((name,i)=>({
    id:String(i),name,heading:name,group:i===1?'완료':'미접수',
    record:i===1?null:<SheetEntry fields={{op:'homeworkSheet',studentId:String(i),revision:'-1'}}
      name={name} submitted={false} blank label="숙제지 저장">{null}</SheetEntry>
  }))
  render(<StudentList rows={rows}/>)
  const first=screen.getByText('가람').closest('details')!
  fireEvent.click(first.querySelector('summary')!)
  const last=screen.getByText('다인').closest('details')!
  return {first,last}
}

it('locks the current sheet while saving and skips completed students for the next entry',async()=>{
  let release:()=>void
  save.mockImplementationOnce(()=>new Promise(resolve=>{release=()=>resolve({ok:true,message:'저장'})}))
  const {first,last}=roster()
  const person=within(first)
  fireEvent.click(person.getByLabelText('냈어요'))
  fireEvent.click(person.getByText('5일 모두 완료'))
  fireEvent.click(person.getByRole('button',{name:/숙제지 저장/}))
  await waitFor(()=>expect(save).toHaveBeenCalledOnce())
  expect(person.getByLabelText('안 냈어요').matches(':disabled')).toBe(true)
  expect(last.open).toBe(false)
  expect(screen.getByText(/1\/3명 기록/)).toBeTruthy()
  release!()
  await waitFor(()=>expect(last.open).toBe(true))
  expect(screen.getByText(/2\/3명 기록/)).toBeTruthy()
  expect(screen.getByRole('option',{name:'완료 2'})).toBeTruthy()
  expect(first.open).toBe(false)
  await waitFor(()=>expect(document.activeElement).toBe(last.querySelector('summary')))
  expect((within(last).getByLabelText('냈어요') as HTMLInputElement).checked).toBe(false)
})

it('advances beyond a name search after successful save',async()=>{
  const {first,last}=roster()
  const search=screen.getByLabelText('학생 이름 검색') as HTMLInputElement
  fireEvent.change(search,{target:{value:'가람'}})
  fireEvent.click(within(first).getByLabelText('안 냈어요'))
  fireEvent.click(within(first).getByRole('button',{name:/미제출 마감/}))
  await waitFor(()=>expect(search.value).toBe(''))
  expect(screen.getByRole('option',{name:'미제출 1'})).toBeTruthy()
  await waitFor(()=>expect(last.open).toBe(true))
  expect(document.activeElement).toBe(last.querySelector('summary'))
})

it('keeps one draft per student when switching tablet rows, filtering or resizing into a narrow drawer',async()=>{
  let measure!:()=>void
  const tablet={matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}
  vi.stubGlobal('matchMedia',vi.fn((query:string)=>query==='(min-width: 768px)'?tablet:{matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
  vi.stubGlobal('ResizeObserver',class {
    constructor(run:()=>void){measure=run}
    observe(){}
    disconnect(){}
  })
  const width=vi.spyOn(HTMLElement.prototype,'clientWidth','get').mockReturnValue(720)
  try {
    const {first,last}=roster()
    act(()=>measure())
    const list=within(screen.getByRole('group',{name:'숙제지 학생 명단'}))
    expect(list.getByRole('button',{name:'가람'}).getAttribute('aria-current')).toBe('true')
    fireEvent.click(within(first).getByLabelText('냈어요'))
    fireEvent.click(within(first).getByText('5일 모두 완료'))
    fireEvent.click(within(first).getByText('+ 질문 추가'))
    fireEvent.change(within(first).getByLabelText('질문 내용'),{target:{value:'해석 질문'}})
    fireEvent.click(list.getByRole('button',{name:'다인'}))
    expect(last.open).toBe(true)
    expect(first.hidden).toBe(true)
    expect((within(last).getByLabelText('냈어요') as HTMLInputElement).checked).toBe(false)
    const search=screen.getByLabelText('학생 이름 검색')
    fireEvent.change(search,{target:{value:'가람'}})
    expect(first.hidden).toBe(false)
    expect(last.hidden).toBe(true)
    expect((within(first).getByLabelText('질문 내용') as HTMLTextAreaElement).value).toBe('해석 질문')
    width.mockReturnValue(500)
    act(()=>measure())
    expect(screen.queryByRole('group',{name:'숙제지 학생 명단'})).toBeNull()
    expect(first.open).toBe(true)
    expect((within(first).getByLabelText('질문 내용') as HTMLTextAreaElement).value).toBe('해석 질문')
    fireEvent.change(search,{target:{value:''}})
    width.mockReturnValue(720)
    act(()=>measure())
    fireEvent.change(within(first).getByLabelText('문항 번호'),{target:{value:'5'}})
    fireEvent.click(within(first).getByRole('button',{name:/숙제지 저장/}))
    await waitFor(()=>{
      expect(last.open).toBe(true)
      expect(document.activeElement).toBe(last.querySelector('h3'))
    })
    expect(save.mock.calls[0][1].get('studentId')).toBe('0')
    expect(save.mock.calls[0][1].get('text0')).toBe('해석 질문')
    tablet.matches=false
    const listener=tablet.addEventListener.mock.calls.find(([event])=>event==='change')![1]
    act(()=>{listener()})
    expect(screen.queryByRole('group',{name:'숙제지 학생 명단'})).toBeNull()
    expect(last.open).toBe(true)
  }finally{
    width.mockRestore()
    vi.unstubAllGlobals()
  }
})

it('does not wrap to a saved student before the roster refreshes',async()=>{
 const {first,last}=roster()
 expect(screen.getByText(/저장 후 다음 학생 · 다인/)).toBeTruthy()
 for(const sheet of [first,last]){
   fireEvent.click(within(sheet).getByLabelText('안 냈어요'))
   fireEvent.click(within(sheet).getByRole('button',{name:/미제출 마감/}))
   await waitFor(()=>expect(sheet.open).toBe(false))
 }
 expect(first.open).toBe(false)
 expect(save.mock.calls.map(call=>call[1].get('studentId'))).toEqual(['0','2'])
})
