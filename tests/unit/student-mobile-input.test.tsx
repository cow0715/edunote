// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { StudentOmr } from '@/components/course/student-omr'
import { VocabPaper } from '@/components/course/vocab-paper'
import { WordCards } from '@/components/course/word-cards'
import { ActionForm } from '@/components/course/action-form'
import { HomeworkChecklist } from '@/components/course/homework-checklist'

const readPhoto=vi.hoisted(()=>vi.fn())
vi.mock('@/lib/course-omr-reader',()=>({readCourseOmrPhoto:readPhoto}))

const save=vi.hoisted(()=>vi.fn(async (_state:unknown, data:FormData)=>({ok:true,message:data.get('op')+' 저장'})))
vi.mock('@/app/course/actions',()=>({courseAction:save}))

afterEach(()=>{
  cleanup()
  sessionStorage.clear()
  save.mockReset()
  readPhoto.mockReset()
})

it.each([
  ['ask','질문 등록 중…'],['studentHomework','과제 제출 중…'],['mockRetry','재시험 제출 중…'],
  ['vocabCheck','시험 결과 저장 중…'],['vocabStart','시험 결과 확인 중…'],['vocabRetry','재시험 준비 중…'],['logout','로그아웃 중…'],
])('shows progress and prevents duplicate submissions for %s',async(op,text)=>{
  let finish!:()=>void
  save.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve({ok:false,message:'확인 필요'})}))
  render(<ActionForm fields={{op}} label="보내기"><input name="pick1" defaultValue="3"/></ActionForm>)
  const button=screen.getByText('보내기')
  fireEvent.click(button)
  await screen.findByText(text)
  expect(button.matches(':disabled')).toBe(true)
  fireEvent.click(button)
  expect(save).toHaveBeenCalledTimes(1)
  finish()
  await screen.findByRole('alert')
  expect(button.matches(':disabled')).toBe(false)
})

it('locks past completions and sends only new checks with the original revision',async()=>{
  render(<HomeworkChecklist fields={{weekId:'w',classId:'c',revision:'4'}} completed={['독해']} tasks={['독해','단어']}/>)
  expect(screen.getByLabelText(/독해/).matches(':disabled')).toBe(true)
  const button=screen.getByText('추가 완료 저장')
  expect(button.matches(':disabled')).toBe(true)
  fireEvent.click(screen.getByLabelText('단어'))
  fireEvent.click(button)
  await screen.findByText('studentHomework 저장')
  const data=save.mock.calls[0][1]
  expect(data.getAll('doneTask')).toEqual(['단어'])
  expect(data.get('revision')).toBe('4')
})

it('allows staff to correct a previously checked item',async()=>{
  render(<HomeworkChecklist staff fields={{weekId:'w',classId:'c',studentId:'s',revision:'2'}} completed={['독해']} tasks={['독해','단어']}/>)
  fireEvent.click(screen.getByLabelText('독해'))
  fireEvent.click(screen.getByText('수정 저장'))
  await screen.findByText('correctHomework 저장')
  expect(save.mock.calls[0][1].getAll('doneTask')).toEqual([])
})

const omr={id:'student',classId:'class',weekId:'week',exam:'mock',size:12}
const draft='course-omr:student:mock'
function choice(row:number,answer:number){
  return screen.getByLabelText(row+'번 답 '+answer)
}

it('jumps to the first blank or a chosen missing number and keeps the other OMR answers when editing',()=>{
  render(<StudentOmr {...omr}/>)
  fireEvent.click(choice(1,3))
  fireEvent.click(choice(3,2))
  fireEvent.click(screen.getByText('빈칸 10개'))
  expect(document.activeElement).toBe(choice(2,1))
  fireEvent.click(choice(2,4))
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(screen.getByText('미응답 9개')).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'12번 빈칸'}))
  expect(document.activeElement).toBe(screen.getByRole('button',{name:'닫기'}))
  expect(screen.getByRole('button',{name:'2번 ④'})).toBeTruthy()
  fireEvent.click(choice(12,5))
  expect(screen.getByRole('heading',{name:'답안 확인'})).toBeTruthy()
  fireEvent.click(screen.getByText('답안 수정'))
  expect(document.activeElement).toBe(choice(1,1))
  expect(choice(12,5).getAttribute('aria-pressed')).toBe('true')
  expect(save).not.toHaveBeenCalled()
})

it('retains an OMR draft across remount and a failed submit, then clears just this student’s draft after success',async()=>{
  const view=render(<StudentOmr {...omr}/>)
  fireEvent.click(choice(1,3))
  view.rerender(<StudentOmr {...omr} id="other"/>)
  expect(choice(1,3).getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(choice(1,5))
  view.rerender(<StudentOmr {...omr}/>)
  expect(choice(1,3).getAttribute('aria-pressed')).toBe('true')
  save.mockResolvedValueOnce({ok:false,message:'제출 오류'})
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('최종 제출'))
  await screen.findByText('제출 오류')
  expect(JSON.parse(sessionStorage.getItem(draft)!).answers[0]).toBe(3)
  fireEvent.click(screen.getByText('답안 수정'))
  fireEvent.click(choice(1,4))
  fireEvent.click(screen.getByText('제출 전 확인'))
  fireEvent.click(screen.getByText('최종 제출'))
  const result=await screen.findByRole('link',{name:'결과 및 재시험 확인'})
  expect(result.getAttribute('href')).toBe('/course/task/omr/mock')
  expect(save).toHaveBeenCalledTimes(2)
  expect(Object.fromEntries(save.mock.calls[1][1])).toEqual({
    op:'attempt',classId:'class',weekId:'week',exam:'mock',answers:JSON.stringify([4,...Array(11).fill(0)]),
  })
  expect(sessionStorage.getItem(draft)).toBeNull()
  expect(JSON.parse(sessionStorage.getItem('course-omr:other:mock')!).answers[0]).toBe(5)
})

it('blocks an entirely blank paper but allows deliberate partial answers',()=>{
  render(<StudentOmr {...omr}/>)
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(screen.getByText('최종 제출').hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByText('답안 수정'))
  fireEvent.click(choice(1,1))
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(screen.getByText('최종 제출').hasAttribute('disabled')).toBe(false)
})

it('confirms a full 45-question paper and blocks edits and duplicate submits while saving',async()=>{
  let finish!:()=>void
  save.mockImplementationOnce(()=>new Promise(resolve=>{finish=()=>resolve({ok:true,message:'저장 완료'})}))
  const answers=Array.from({length:45},(_,i)=>i%5+1)
  sessionStorage.setItem(draft,JSON.stringify(answers))
  render(<StudentOmr {...omr} size={45}/>)
  expect(screen.getByText('45 / 45 입력')).toBeTruthy()
  fireEvent.click(screen.getByText('제출 전 확인'))
  expect(screen.getByText('모두 마킹했습니다.')).toBeTruthy()
  const submit=screen.getByText('최종 제출')
  fireEvent.click(submit)
  await screen.findByText('답안 제출 중…')
  expect(screen.getByText('답안 수정').matches(':disabled')).toBe(true)
  expect(submit.matches(':disabled')).toBe(true)
  fireEvent.click(submit)
  finish()
  await screen.findByText(/답안 제출 완료/)
  expect(save).toHaveBeenCalledOnce()
  expect(JSON.parse(String(save.mock.calls[0][1].get('answers')))).toEqual(answers)
})

it.each([12,45])('preserves one ordered set of answers when navigating between columns of a %i-question paper',size=>{
  const answers=Array.from({length:size},(_,i)=>i%5+1)
  const blanks=size===45?[16,24,31]:[7]
  for(const row of blanks)answers[row-1]=0
  sessionStorage.setItem(draft,JSON.stringify(answers))
  render(<StudentOmr {...omr} size={size}/>)
  expect(screen.getAllByLabelText(/번 답 [1-5]$/)).toHaveLength(size*5)
  expect(screen.getAllByLabelText(/번 답 1$/).map(el=>el.getAttribute('aria-label')))
    .toEqual(answers.map((_,i)=>(i+1)+'번 답 1'))
  for(const [i,row] of blanks.entries()){
    fireEvent.click(screen.getByText('빈칸 '+(blanks.length-i)+'개'))
    expect(document.activeElement).toBe(choice(row,1))
    fireEvent.click(choice(row,5))
    answers[row-1]=5
  }
  expect(JSON.parse(sessionStorage.getItem(draft)!).answers).toEqual(answers)
  expect(screen.queryByText(/^빈칸 /)).toBeNull()
  expect(save).not.toHaveBeenCalled()
})


it('reviews a camera scan with the manual draft and prevents final submission until ambiguous marks are resolved',async()=>{
  readPhoto.mockResolvedValue({ok:true,scan:[
    {number:1,mark:{kind:'marked',value:3}},
    {number:2,mark:{kind:'marked',value:5}},
    {number:3,mark:{kind:'multiple'}},
  ]})
  const view=render(<StudentOmr {...omr}/>)
  fireEvent.click(choice(1,4))
  fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['data'],'paper.jpg',{type:'image/jpeg'})]}})
  await screen.findByRole('heading',{name:'답안 확인'})
  expect(screen.getByRole('button',{name:'1번 입력한 답과 다름'})).toBeTruthy()
  expect(screen.getByRole('button',{name:'2번 ⑤'})).toBeTruthy()
  expect((screen.getByText('최종 제출') as HTMLButtonElement).disabled).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:'1번 입력한 답과 다름'}))
  expect(choice(1,4).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(choice(1,4))
  fireEvent.click(screen.getByRole('button',{name:'3번 복수 마킹'}))
  fireEvent.click(screen.getByRole('button',{name:'3번 빈칸으로 두기'}))
  fireEvent.click(screen.getByText('최종 제출'))
  await screen.findByText(/답안 제출 완료/)
  expect(save).toHaveBeenCalledOnce()
  expect(JSON.parse(String(save.mock.calls[0][1].get('answers')))).toEqual([4,5,...Array(10).fill(0)])
})

it('keeps the manual draft if the photographed sheet has the wrong layout',async()=>{
  readPhoto.mockResolvedValue({ok:false,reason:'layout'})
  const view=render(<StudentOmr {...omr}/>)
  fireEvent.click(choice(5,2))
  fireEvent.change(view.container.querySelector('input[type=file]')!,{target:{files:[new File(['data'],'wrong.jpg',{type:'image/jpeg'})]}})
  await screen.findByRole('alert')
  expect(choice(5,2).getAttribute('aria-pressed')).toBe('true')
  expect(save).not.toHaveBeenCalled()
})

const fields={classId:'class',weekId:'week',testId:'words'}

it('keeps the original choice numbers when revisiting and submitting two-column retest cards',async()=>{
  const words=[
    {id:'first',word:'blue',choices:['빨강','파랑','노랑','초록']},
    {id:'second',word:'spring',choices:['여름','가을','겨울','봄']},
  ]
  render(<WordCards title="재시험 1회" fields={{...fields,op:'vocabSubmit',revision:'1'}} words={words}/>)
  fireEvent.click(screen.getByRole('radio',{name:'파랑'}))
  fireEvent.click(screen.getByText('다음 단어'))
  fireEvent.click(screen.getByRole('radio',{name:'봄'}))
  fireEvent.click(screen.getByText('이전'))
  expect((screen.getByRole('radio',{name:'파랑'}) as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByText('다음 단어'))
  fireEvent.click(screen.getByText('답안 제출'))
  await screen.findByText('vocabSubmit 저장')
  expect(save).toHaveBeenCalledOnce()
  expect(save.mock.calls[0][1].get('choice-first')).toBe('2')
  expect(save.mock.calls[0][1].get('choice-second')).toBe('4')
})

const items=[{id:'c',test_number:1},{id:'a',test_number:2},{id:'b',test_number:3}]

it('keeps missed vocabulary choices through confirmation and edits, then sends only the final missed IDs',async()=>{
  render(<VocabPaper fields={fields} items={items} initial={['c']}/>)
  expect(screen.queryByText('첫 시험 결과 저장')).toBeNull()
  fireEvent.click(screen.getByLabelText('2번'))
  fireEvent.click(screen.getByText('오답 2개 확인'))
  expect(screen.getByText('틀린 번호 · 1, 2번')).toBeTruthy()
  fireEvent.click(screen.getByText('번호 다시 선택'))
  expect((screen.getByLabelText('1번') as HTMLInputElement).checked).toBe(true)
  fireEvent.click(screen.getByLabelText('2번'))
  fireEvent.click(screen.getByLabelText('3번'))
  fireEvent.click(screen.getByText('오답 2개 확인'))
  expect(screen.getByText('틀린 번호 · 1, 3번')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('첫 시험 결과 저장'))
  await screen.findByText('vocabCheck 저장')
  expect(save).toHaveBeenCalledOnce()
  const payload=save.mock.calls[0][1]
  expect(payload.getAll('missed')).toEqual(['c','b'])
  expect(payload.get('itemIds')).toBe('a,b,c')
  expect(payload.get('testId')).toBe('words')
})

it('requires a separate all-correct confirmation and submits no missed field',async()=>{
  render(<VocabPaper fields={fields} items={items} initial={[]}/>)
  fireEvent.click(screen.getByText('모두 맞았어요'))
  expect(screen.getByText('모두 정답으로 기록돼요.')).toBeTruthy()
  expect(save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('첫 시험 결과 저장'))
  await screen.findByText('vocabCheck 저장')
  expect(save).toHaveBeenCalledOnce()
  expect(Object.fromEntries(save.mock.calls[0][1])).toEqual({...fields,op:'vocabCheck',itemIds:'a,b,c'})
})
