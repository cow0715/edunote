// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {QueryProvider} from '@/components/providers/query-provider'
import {QuestionSummaryProvider,MobileQuestions,PendingQuestions,QuestionBadge} from '@/app/(admin)/question-center/badge'
import {QuestionCenter} from '@/app/(admin)/question-center/center'
import {courseAction} from '@/app/course/actions'
import {questionSummary,listQuestions} from '@/app/(admin)/question-center/queries'
import type {DemoControls} from '@/components/homepage/studio/demo-types'

vi.mock('@/app/course/actions',()=>({courseAction:vi.fn()}))
vi.mock('@/app/(admin)/question-center/queries',()=>({
  questionSummary:vi.fn(async()=>({course:1,site:1,oldestMinutes:120})),
  loadProblem:async()=>({answer:'4',review:null}),
  listQuestions:vi.fn(async()=>({total:1,rows:[{id:'q',week:2,weekId:'w',classId:'c',student:'학생예시',version:'2026-12-25',title:'[모의 · 1번] 질문입니다',answer:null}]}))
}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
function show(website:boolean){
  const demo={questions:[{id:'h',title:'교재 문의',body:'구매 방법',category:'교재',created_at:'2026-12-24',answer:null,photo:null,photo_expires_at:null,requested_public:false,published:false}],changeQuestions:vi.fn().mockResolvedValue(undefined)} as unknown as DemoControls
  render(<QueryProvider><QuestionSummaryProvider owner="t"><QuestionCenter owner="t" classes={[{id:'c',name:'월요반'}]} website={website} demo={demo}/></QuestionSummaryProvider></QueryProvider>)
  return demo
}
it('keeps the reply after conflicts and sends only the selected class activity with its version',async()=>{
  show(false)
  fireEvent.click(await screen.findByText(/질문입니다/))
  expect(screen.queryByText('교재 문의')).toBeNull()
  const input=screen.getByLabelText('학생에게 보낼 답변') as HTMLTextAreaElement
  fireEvent.change(input,{target:{value:'확인해 주세요'}})
  vi.mocked(courseAction).mockResolvedValueOnce({ok:false,message:'기록 변경'})
  fireEvent.click(screen.getByText('답변 등록'))
  await screen.findByText('기록 변경')
  expect(input.value).toBe('확인해 주세요')
  expect(Object.fromEntries(vi.mocked(courseAction).mock.calls[0][1])).toEqual({op:'review',activity:'q',version:'2026-12-25',state:'confirmed',weekId:'w',classId:'c',staff_note:'확인해 주세요'})
  fireEvent.change(screen.getByLabelText('수업 반'),{target:{value:'c'}})
  fireEvent.change(screen.getByLabelText('학생 이름'),{target:{value:'학생예시'}})
  fireEvent.click(screen.getByText('검색'))
  expect(listQuestions).toHaveBeenCalledWith('c','학생예시',false,0)
})
it('keeps a private website reply out of the course workflow',async()=>{
  const demo=show(true)
  fireEvent.click(await screen.findByText('교재 문의'))
  expect(screen.queryByText('질문과 답변 공개 승인')).toBeNull()
  fireEvent.change(screen.getByPlaceholderText('답변 입력'),{target:{value:'수업 당일 배부'}})
  fireEvent.click(within(screen.getByRole('region',{name:'질문 관리'})).getByRole('button',{name:'답변 등록'}))
  await screen.findByText('비공개 답변을 저장했습니다.')
  expect(demo.changeQuestions).toHaveBeenCalledWith([expect.objectContaining({id:'h',published:false,answer:'수업 당일 배부'})])
  expect(courseAction).not.toHaveBeenCalled()
})

it('shares one pending count and clears all shortcuts after the last reply',async()=>{
  vi.mocked(questionSummary).mockResolvedValueOnce({course:100,site:1,oldestMinutes:120})
    .mockResolvedValueOnce({course:0,site:null,oldestMinutes:null})
  const view=render(<QueryProvider><QuestionSummaryProvider owner="t">
    <QuestionBadge/><MobileQuestions/><PendingQuestions/>
  </QuestionSummaryProvider></QueryProvider>)
  await screen.findByText('가장 오래된 질문 · 2시간 전')
  expect(screen.getByLabelText('미답변 101건').textContent).toBe('101')
  expect(screen.getByText('미답변 99+')).toBeTruthy()
  expect(screen.getAllByRole('link').map(a=>a.getAttribute('href'))).toEqual(['/question-center','/question-center'])
  expect(questionSummary).toHaveBeenCalledTimes(1)
  fireEvent(window,new Event('question-count-change'))
  await waitFor(()=>expect(view.container.childElementCount).toBe(0))
})
it('defers a changed list while a reply is being written',async()=>{
  show(false)
  fireEvent.click(await screen.findByText(/질문입니다/))
  await screen.findByText('전체 미답변 2')
  const input=screen.getByLabelText('학생에게 보낼 답변')
  fireEvent.change(input,{target:{value:'초안'}})
  vi.mocked(questionSummary).mockResolvedValueOnce({course:2,site:1,oldestMinutes:3})
  fireEvent(window,new Event('question-count-change'))
  await screen.findByText('전체 미답변 3')
  expect(listQuestions).toHaveBeenCalledTimes(1)
  fireEvent.change(input,{target:{value:''}})
  await waitFor(()=>expect(listQuestions).toHaveBeenCalledTimes(2))
})
