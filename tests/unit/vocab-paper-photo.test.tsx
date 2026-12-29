// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VocabPaper } from '@/components/course/vocab-paper'

vi.mock('@/app/course/actions',()=>({courseAction:vi.fn()}))
vi.mock('@/components/course/course-panel',()=>({usePanelRefresh:()=>null}))
vi.mock('@/lib/image-compress',()=>({compressImageForUpload:async()=>({
  width:200,bytes:3,base64:'/9j/',mimeType:'image/jpeg',
})}))

afterEach(()=>{cleanup();sessionStorage.clear();vi.unstubAllGlobals()})

it('사진 인식 후 답안을 수정할 수 있고 재촬영 실패 시 선택을 유지한다',async()=>{
  const request=vi.fn()
    .mockResolvedValueOnce(Response.json({itemIds:'a,b',answers:{b:'바다'}}))
    .mockResolvedValueOnce(Response.json({error:'다시 촬영해 주세요.'},{status:422}))
  vi.stubGlobal('fetch',request)
  const {container}=render(<VocabPaper fields={{testId:'test',revision:''}}
    items={[{id:'a',test_number:1},{id:'b',test_number:2}]}/>)
  const [camera]=container.querySelectorAll('input[type=file]')
  expect(camera.getAttribute('capture')).toBe('environment')
  expect(container.querySelectorAll('input[type=file]')).toHaveLength(1)
  const file=new File(['photo'],'sheet.jpg',{type:'image/jpeg'})
  fireEvent.change(camera,{target:{files:[file]}})
  await screen.findByDisplayValue('바다')
  expect(request.mock.calls[0][0]).toBe('/course/vocab-photo/test')
  expect(screen.queryByText('최종 제출하고 채점하기')).toBeNull()
  fireEvent.change(screen.getByLabelText('2번 답안'),{target:{value:'바람'}})
  fireEvent.change(camera,{target:{files:[file]}})
  await screen.findByRole('alert')
  fireEvent.click(screen.getByRole('button',{name:'제출 전 확인'}))
  const form=screen.getByText('최종 제출하고 채점하기').closest('form')!
  expect(new FormData(form).get('answer-b')).toBe('바람')
  expect(new FormData(form).has('missed')).toBe(false)
})

const mixed=[
  {id:'a',test_number:1,prompt_text:'forest',prompt_source:'word'},
  {id:'b',test_number:2,prompt_text:'Turn it [ on / off ] now.',prompt_source:'example_choice'},
  {id:'c',test_number:3,prompt_text:'We _____ together.',prompt_source:'example'},
]
const fields={testId:'mixed'}

it('문장 안에서 선택을 변경하고 새로고침 후에도 본인 답안만 복구한다', async()=>{
  const view=render(<VocabPaper fields={fields} studentId="one" items={mixed}/>)
  fireEvent.click(screen.getByText('답안 직접 입력하기'))
  const group=screen.getByRole('group',{name:'2번 답안'})
  expect(group.textContent).toMatch(/Turn it.*on.*off.*now\./)
  fireEvent.click(screen.getByText('on'))
  fireEvent.click(screen.getByText('off'))
  expect(screen.getByText('on').closest('button')?.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(screen.getByText(/미응답 2개 이동/))
  expect(document.activeElement).toBe(screen.getByLabelText('1번 답안'))
  fireEvent.keyDown(screen.getByLabelText('1번 답안'),{key:'Enter'})
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'on'}))
  view.rerender(<VocabPaper fields={fields} studentId="two" items={mixed}/>)
  expect(screen.queryByRole('group')).toBeNull()
  view.rerender(<VocabPaper fields={fields} studentId="one" items={mixed}/>)
  expect(screen.getByRole('button',{name:'off'}).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(new FormData(screen.getByText('최종 제출하고 채점하기').closest('form')!).get('answer-b')).toBe('off')
})

it('인식된 선택을 표시하고 재촬영이 수정한 답을 덮어쓰지 않게 한다',async()=>{
  vi.stubGlobal('fetch',vi.fn()
    .mockResolvedValueOnce(Response.json({itemIds:'a,b,c',answers:{b:'ON'}}))
    .mockResolvedValueOnce(Response.json({itemIds:'a,b,c',answers:{a:'숲',b:'on'}}))
    .mockResolvedValueOnce(Response.json({itemIds:'a,b,c',answers:{a:'산',b:'알 수 없음'}})))
  const {container}=render(<VocabPaper fields={fields} items={mixed}/>)
  const capture=()=>fireEvent.change(container.querySelector('input[type=file]')!,{target:{files:[new File(['file'],'test.jpg')]}})
  capture()
  expect((await screen.findByRole('button',{name:'on'})).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(screen.getByText('off'))
  capture()
  fireEvent.click(await screen.findByText('기존 답 유지하고 빈칸만 채우기'))
  expect(screen.getByDisplayValue('숲')).toBeTruthy()
  expect(screen.getByRole('button',{name:'off'}).getAttribute('aria-pressed')).toBe('true')
  capture()
  fireEvent.click(await screen.findByText('새 사진에서 읽은 답으로 변경'))
  expect(screen.getByDisplayValue('산')).toBeTruthy()
  expect(screen.getByRole('button',{name:'off'}).getAttribute('aria-pressed')).toBe('true')
})

it('10문항씩 이동하고 마지막 확인 화면에서 모든 구간의 답안과 빈칸 위치를 유지한다',()=>{
  const items=Array.from({length:23},(_,i)=>({id:String(i+1),test_number:i+1,prompt_text:'word'}))
  render(<VocabPaper fields={fields} items={items}/>)
  fireEvent.click(screen.getByText('답안 직접 입력하기'))
  expect(screen.getAllByRole('textbox')).toHaveLength(10)
  expect(screen.queryByText('제출 전 확인')).toBeNull()
  fireEvent.change(screen.getByLabelText('1번 답안'),{target:{value:'처음'}})
  fireEvent.keyDown(screen.getByLabelText('10번 답안'),{key:'Enter'})
  expect(document.activeElement).toBe(screen.getByLabelText('11번 답안'))
  fireEvent.change(screen.getByLabelText('11번 답안'),{target:{value:'중간'}})
  fireEvent.click(screen.getByText('다음 3문항'))
  expect(screen.getAllByRole('textbox')).toHaveLength(3)
  fireEvent.change(screen.getByLabelText('23번 답안'),{target:{value:'끝'}})
  fireEvent.click(screen.getByText('이전'))
  expect(screen.getByDisplayValue('중간')).toBeTruthy()
  fireEvent.click(screen.getByText('21–23'))
  fireEvent.click(screen.getByText('제출 전 확인'))
  const form=new FormData(screen.getByText('최종 제출하고 채점하기').closest('form')!)
  expect(['1','11','23'].map(id=>form.get('answer-'+id))).toEqual(['처음','중간','끝'])
  expect(form.get('answer-2')).toBe('')
  fireEvent.click(screen.getByText(/빈칸으로 이동/))
  expect(document.activeElement).toBe(screen.getByLabelText('2번 답안'))
})

it('다른 구간의 미응답으로 이동하고 예문 뜻은 필요한 경우 펼친다',async()=>{
  const items=Array.from({length:11},(_,i)=>({id:String(i+1),test_number:i+1,
    prompt_source:'example_meaning',prompt_text:'A (cloud) appeared.'}))
  const answers=Object.fromEntries(items.slice(0,10).map(i=>[i.id,'구름']))
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({itemIds:items.map(i=>i.id).sort().join(','),answers})))
  const {container}=render(<VocabPaper fields={fields} items={items}/>)
  fireEvent.change(container.querySelector('input[type=file]')!,{target:{files:[new File(['file'],'test.jpg')]}})
  fireEvent.click(await screen.findByText('미응답 1개 이동'))
  expect(document.activeElement).toBe(screen.getByLabelText('11번 답안'))
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByText('촬영한 시험지 보기')).toBeNull()
  expect(screen.getByText('cloud')).toBeTruthy()
  fireEvent.click(screen.getByText('예문 보기'))
  expect(screen.getByText('A (cloud) appeared.').closest('details')?.open).toBe(true)
})

it('사진 끝의 연속 미응답을 별도로 안내하고 수정하면 해제한다',async()=>{
  const items=Array.from({length:50},(_,i)=>({id:String(i+1),test_number:i+1}))
  const answers=Object.fromEntries(items.slice(1,48).map(i=>[i.id,'답']))
  vi.stubGlobal('fetch',vi.fn().mockResolvedValueOnce(Response.json({itemIds:items.map(i=>i.id).sort().join(','),answers})))
  const {container}=render(<VocabPaper fields={fields} items={items}/>)
  fireEvent.change(container.querySelector('input[type=file]')!,{target:{files:[new File(['file'],'test.jpg')]}})
  fireEvent.click(await screen.findByText('49–50번 답이 비어 있어요'))
  expect(document.activeElement).toBe(screen.getByLabelText('49번 답안'))
  fireEvent.change(screen.getByLabelText('49번 답안'),{target:{value:'수정'}})
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(screen.getByText('마지막 50번 답이 비어 있어요')).toBeTruthy()
  fireEvent.click(screen.getByText('50번으로 이동'))
  fireEvent.change(screen.getByLabelText('50번 답안'),{target:{value:'끝'}})
  expect(screen.queryByText(/사진 아래쪽/)).toBeNull()
  expect(screen.getByText('미응답 1개 이동')).toBeTruthy()
})
