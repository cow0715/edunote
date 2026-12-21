// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CourseRecords, CourseRecordTarget } from '@/components/course/course-records'
import { CourseExplanation, CoursePractice, StudyOverlay } from '@/components/course/course-practice'
import { CourseWrongNote } from '@/components/course/course-type-analysis'
import { CourseNoteContext } from '@/components/course/course-wrong-note'
import { gradeCourseAttempt } from '@/lib/course-exam'

it('한 주차의 시험과 숙제만 보이고 빠진 단어 기록은 다른 주차로 대체하지 않는다',()=>{
  const panel=(weekId:string)=><CourseRecordTarget.Provider value={{id:null,weekId}}>
    {['모의고사','숙제','단어'].map(title=><CourseRecords key={title} title={title} entries={(title==='단어'?['10']:['10','9']).map(id=>({weekId:id,id:title+id,label:title+id,content:<p>{title+id}</p>}))}/>)}
  </CourseRecordTarget.Provider>
  const {rerender}=render(panel('10'))
  expect(screen.getByText('단어10')).toBeTruthy()
  rerender(panel('9'))
  expect(screen.getByText('모의고사9')).toBeTruthy()
  expect(screen.getByText('숙제9')).toBeTruthy()
  expect(screen.queryByText('단어10')).toBeNull()
  expect(screen.getByText('이 주차에 표시할 기록이 없어요.')).toBeTruthy()
  expect(screen.queryByRole('button')).toBeNull()
})

const router=vi.hoisted(()=>({replace:vi.fn(),back:vi.fn()}))
vi.mock('next/navigation',()=>({useRouter:()=>router}))

beforeEach(()=>{
  HTMLDialogElement.prototype.showModal = function(){this.open=true}
  HTMLDialogElement.prototype.close = function(){this.open=false}
  Element.prototype.scrollTo = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(()=>{cleanup();vi.clearAllMocks()})

it('홈에서 고른 회차를 먼저 열고 52회 중 선택한 상세만 표시한다',()=>{
  const entries=Array.from({length:52},(_,i)=>({id:'mock-'+i,label:i+'주차 · 영어',content:<p>성적표 {i}</p>}))
  render(<CourseRecordTarget.Provider value={{id:'mock-42'}}><CourseRecords title="모의고사" entries={entries}/></CourseRecordTarget.Provider>)
  expect(screen.getByText('성적표 42')).toBeTruthy()
  expect(screen.getAllByText(/성적표/)).toHaveLength(1)
  const trigger=screen.getByRole('button',{name:/^모의고사 선택/})
  fireEvent.click(trigger)
  expect(screen.getAllByRole('button',{name:/^[0-9]+주차 · 영어/})).toHaveLength(52)
  expect(screen.getByRole('button',{name:'42주차 · 영어',pressed:true})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'닫기'}))
  expect(screen.getByText('성적표 42')).toBeTruthy()
  fireEvent.click(trigger)
  fireEvent.click(screen.getByRole('button',{name:'0주차 · 영어'}))
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.getByText('성적표 0')).toBeTruthy()
  expect(screen.queryByText('성적표 42')).toBeNull()
})

it('오답이 없는 시험은 제외하고 현재 유형 네 회차만 먼저 보여준다',()=>{
  const items=[{type:'순서',answer:1,points:2}]
  const results=Array.from({length:7},(_,i)=>({exam:{id:String(i),title:'시험 '+i,package_name:'half'},result:gradeCourseAttempt(items,[i?2:1])}))
  render(<CourseNoteContext.Provider value={{type:'글의 순서',open:vi.fn(),clear:vi.fn()}}>
    <CourseWrongNote results={results}/>
  </CourseNoteContext.Provider>)
  expect(screen.getAllByRole('link',{name:/해설 보기/})).toHaveLength(4)
  expect(screen.getByRole('link',{name:'6문제 다시 풀기'})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'지난 시험 2회 더 보기'}))
  expect(screen.getAllByRole('link',{name:/해설 보기/})).toHaveLength(6)
  expect(screen.queryByRole('heading',{name:'시험 0'})).toBeNull()
})

const question={id:'q',number:36,numberLabel:'36번',typeName:'글의 순서',passage:null,stem:'문제',choices:['a','b'],correct:2,mine:1,commentary:<p>연결어를 확인해요.</p>,explanation:null}
it('해설에서 개인 복습을 마치면 해설이 유지되고 해설을 닫아야 원래 화면으로 돌아간다',()=>{
  render(<StudyOverlay><CourseExplanation title="모의고사" question={question} points={2}/></StudyOverlay>)
  fireEvent.click(screen.getByRole('button',{name:'이 문제 다시 풀기'}))
  expect(screen.getByText(/성적과 재시험 결과에는 반영되지/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:/복습 종료/}))
  expect(screen.getByText('연결어를 확인해요.')).toBeTruthy()
  expect(router.back).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button',{name:'돌아가기'}))
  expect(router.back).toHaveBeenCalledOnce()
})

it('개인 복습 직접 접속은 이전 사이트로 보내지 않고 지정한 내부 경로로 이동한다',()=>{
  render(<CoursePractice questions={[question]} fallback="/course"/>)
  fireEvent.click(screen.getByRole('button',{name:/복습 종료/}))
  expect(router.back).not.toHaveBeenCalled()
  expect(router.replace).toHaveBeenCalledWith('/course')
})

it('한 문항은 별도 결과 화면 없이 재시도하고, 정답을 맞히면 바로 돌아간다',()=>{
  render(<StudyOverlay><CoursePractice questions={[question]} fallback="/course"/></StudyOverlay>)
  fireEvent.click(screen.getByRole('button',{name:/① a/}))
  fireEvent.click(screen.getByRole('button',{name:'정답 확인'}))
  expect(screen.queryByRole('button',{name:'결과 보기'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'다시 풀기'}))
  expect(screen.getByRole('button',{name:'정답 확인'}).hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByRole('button',{name:/② b/}))
  fireEvent.click(screen.getByRole('button',{name:'정답 확인'}))
  expect(screen.queryByRole('button',{name:'다시 풀기'})).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'복습 마치기'}))
  expect(router.back).toHaveBeenCalledOnce()
})
