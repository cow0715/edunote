// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Correction } from '@/components/course/weekly-controls'
import { ExamKeyForm, MissingExamTypes } from '@/components/course/exam-key-form'
import { SettingsEditContext } from '@/components/grade/settings-edit-state'

const save = vi.hoisted(()=>vi.fn())
vi.mock('@/app/course/actions',()=>({courseAction:save}))
afterEach(()=>{ cleanup(); save.mockReset() })

const scope={classId:'class',weekId:'week'}
const tags=[{categoryId:'flow',categoryName:'글의 흐름',name:'글의 순서',code:'order',id:'A'}]
const items=[{answer:1,points:2,type:'글의 순서'}]
const props={scope,exam:'exam',items,tags,rows:[{name:'학생',answers:[1]}]}
const change=(label:string,value:string)=>fireEvent.change(screen.getByLabelText(label),{target:{value}})
const button=(name:string)=>screen.getByRole('button',{name}) as HTMLButtonElement
const click=(name:string)=>fireEvent.click(button(name))
const escape=()=>fireEvent.keyDown(document,{key:'Escape'})

it('재채점 창의 실제 변경만 보호하고 계속 편집과 버리기를 구분한다',async()=>{
  const report=vi.fn()
  render(<SettingsEditContext.Provider value={report}><Correction {...props}/></SettingsEditContext.Provider>)
  click('정답·배점·유형 수정')
  expect((screen.getByLabelText('1번 유형') as HTMLSelectElement).value).toBe('A')
  expect(button('변경 결과 확인').disabled).toBe(true)
  change('1번 정답','2')
  expect(report).toHaveBeenLastCalledWith('exam-correction-exam',{dirty:true,busy:false})
  escape()
  click('계속 편집')
  expect((screen.getByLabelText('1번 정답') as HTMLSelectElement).value).toBe('2')
  change('1번 정답','1')
  click('닫기')
  expect(screen.queryByRole('dialog')).toBeNull()
  click('정답·배점·유형 수정')
  change('1번 배점','3')
  // Radix registers its outside-pointer listener after the opening event.
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,0))})
  fireEvent.pointerDown(document.querySelector('[data-slot="dialog-overlay"]')!,{button:0})
  click('계속 편집')
  click('닫기')
  click('버리고 닫기')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(report).toHaveBeenLastCalledWith('exam-correction-exam',{dirty:false,busy:false})
  expect(save).not.toHaveBeenCalled()
})

it('미리보기 중 다른 버전이 도착해도 원본으로 충돌을 검사하고 저장 실패 후 다시 시도할 수 있다',async()=>{
  let finish!:(value:{ok:boolean;message:string})=>void
  const pending=new Promise<{ok:boolean;message:string}>(resolve=>{finish=resolve})
  save.mockReturnValueOnce(pending)
  const {rerender}=render(<Correction {...props}/>)
  click('정답·배점·유형 수정')
  change('1번 정답','3')
  click('변경 결과 확인')
  rerender(<Correction {...props} items={[{...items[0],answer:2}]}/>)
  expect(screen.getByText('2/2 → 0/2')).toBeTruthy()
  click('변경 확정 및 재채점')
  const form=save.mock.calls[0][1] as FormData
  expect([form.get('before'),form.get('answer0'),form.get('tagId0')]).toEqual([JSON.stringify(items),'3','A'])
  expect(button('닫기').disabled).toBe(true)
  expect(button('다시 수정').disabled).toBe(true)
  escape()
  expect(screen.queryByText('변경사항을 버릴까요?')).toBeNull()
  await act(async()=>{finish({ok:false,message:'저장 실패'});await pending})
  expect(screen.getByText('저장 실패')).toBeTruthy()
  click('다시 수정')
  expect((screen.getByLabelText('1번 정답') as HTMLSelectElement).value).toBe('3')
  click('변경 결과 확인')
  save.mockResolvedValueOnce({ok:true,message:'재채점 완료'})
  await act(async()=>{click('변경 확정 및 재채점')})
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('재채점 완료')).toBeTruthy()
})

it('탭을 숨겼다 다시 열어도 정답표를 보존하고 원래 값으로 되돌리면 경고를 해제한다',()=>{
  const report=vi.fn()
  const panel=(hidden:boolean)=><SettingsEditContext.Provider value={report}>
    <div hidden={hidden}><ExamKeyForm {...scope} tags={tags}/></div>
  </SettingsEditContext.Provider>
  const {rerender}=render(panel(false))
  fireEvent.click(screen.getByText('새 시험 정답표 등록'))
  change('시험 이름','하프')
  change('1번 정답','2')
  rerender(panel(true))
  rerender(panel(false))
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:true,busy:false})
  expect((screen.getByLabelText('시험 이름') as HTMLInputElement).value).toBe('하프')
  expect((screen.getByLabelText('1번 정답') as HTMLSelectElement).value).toBe('2')
  change('시험 이름','')
  change('1번 정답','')
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:false,busy:false})
  change('형식','45')
  const points=(screen.getByLabelText('1번 배점') as HTMLSelectElement).value
  change('1번 배점',points==='2'?'3':'2')
  expect(button('정답표 확정 및 등록').disabled).toBe(true)
  expect(screen.getByText(/100점으로 맞춰/)).toBeTruthy()
  change('1번 배점',points)
  expect(button('정답표 확정 및 등록').disabled).toBe(false)
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:false,busy:false})
})

it('미연결 유형도 선택 및 저장 중 상태를 공유하고 성공 후 해제한다',async()=>{
  const report=vi.fn()
  let finish!:(value:{ok:boolean;message:string})=>void
  const pending=new Promise<{ok:boolean;message:string}>(resolve=>{finish=resolve})
  save.mockReturnValueOnce(pending)
  render(<SettingsEditContext.Provider value={report}>
    <MissingExamTypes {...scope} tags={tags} exam="exam" missing={[{index:0,type:'미정'}]}/>
  </SettingsEditContext.Provider>)
  fireEvent.click(screen.getByText(/유형 확인/))
  change('1번 연결할 유형','A')
  click('선택한 유형 연결')
  expect(report).toHaveBeenLastCalledWith('exam-types-exam',{dirty:true,busy:true})
  expect(screen.getByLabelText('1번 연결할 유형').matches(':disabled')).toBe(true)
  await act(async()=>{finish({ok:true,message:'저장 완료'});await pending})
  expect(report).toHaveBeenLastCalledWith('exam-types-exam',{dirty:false,busy:false})
})

it('정답표 등록 중 추가 편집을 막고 실패 시 초안과 다른 형식의 답안을 보존한다',async()=>{
  const report=vi.fn()
  let finish!:(value:{ok:boolean;message:string})=>void
  const pending=new Promise<{ok:boolean;message:string}>(resolve=>{finish=resolve})
  save.mockReturnValueOnce(pending)
  render(<SettingsEditContext.Provider value={report}>
    <ExamKeyForm {...scope} tags={tags}/>
  </SettingsEditContext.Provider>)
  fireEvent.click(screen.getByText('새 시험 정답표 등록'))
  change('형식','45')
  change('1번 정답','5')
  change('형식','12')
  change('시험 이름','하프')
  const title=screen.getByLabelText('시험 이름') as HTMLInputElement
  const form=title.form!
  for(let i=0;i<12;i++){
    fireEvent.change(form.elements.namedItem('answer'+i) as HTMLSelectElement,{target:{value:'2'}})
    fireEvent.change(form.elements.namedItem('tagId'+i) as HTMLSelectElement,{target:{value:'A'}})
  }
  click('정답표 확정 및 등록')
  expect(title.matches(':disabled')).toBe(true)
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:true,busy:true})
  await act(async()=>{finish({ok:false,message:'등록 실패'});await pending})
  expect(title.matches(':disabled')).toBe(false)
  expect(title.value).toBe('하프')
  expect(new FormData(form).get('answer0')).toBe('2')
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:true,busy:false})
  save.mockRejectedValueOnce(new Error('offline'))
  await act(async()=>{click('정답표 확정 및 등록')})
  expect(screen.getByRole('alert').textContent).toContain('연결 상태')
  expect(title.value).toBe('하프')
  expect(new FormData(form).get('answer0')).toBe('2')
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:true,busy:false})
  save.mockResolvedValueOnce({ok:true,message:'등록 완료'})
  await act(async()=>{click('정답표 확정 및 등록')})
  expect(title.value).toBe('')
  expect(new FormData(form).get('answer0')).toBe('')
  expect(screen.getByText(/45문항 형식에도/)).toBeTruthy()
  change('형식','45')
  expect(new FormData(form).get('answer0')).toBe('5')
  change('1번 정답','')
  expect(report).toHaveBeenLastCalledWith('exam-key',{dirty:false,busy:false})
})
