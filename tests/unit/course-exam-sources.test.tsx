// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {QueryClient,QueryClientProvider} from '@tanstack/react-query'
import {AssignmentDestination,ExamSources} from '@/components/course/exam-sources'
import {WeekFiles} from '@/components/course/week-files'

const refresh=vi.hoisted(()=>vi.fn())
vi.mock('@/components/course/refresh-status',()=>({RefreshStatus:()=>null}))
vi.mock('@/components/course/course-panel',()=>({usePanelRefresh:()=>refresh}))
afterEach(()=>{cleanup();vi.unstubAllGlobals();refresh.mockClear()})

function mount(library:boolean){
  render(<QueryClientProvider client={new QueryClient()}>
    <AssignmentDestination value="수능반 · 3주차">
      <ExamSources classId="c" weekId="w" library={library} empty={false}>
        <p>직접 입력</p>
      </ExamSources>
    </AssignmentDestination>
  </QueryClientProvider>)
  fireEvent.click(screen.getByRole('button',{name:'시험 추가'}))
}
it('keeps local entry without linking to uninstalled library pages',()=>{
  mount(false)
  expect(screen.getByText('직접 입력')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  expect(screen.queryByText('자료실에서 선택')).toBeNull()
})
it('keeps selection separate from assignment and excludes unavailable or unapproved originals',async()=>{
  const item={ref:{kind:'teacher_mock',id:'abc',versionId:'abc'},review:'approved',
    title:'하프 A',teacherMock:{format:'ex2',course:'여름',paperNo:3,form:'A',total:24},
    capabilities:{assignCourse:true},counts:{expected:12,confirmed:12},blockers:[]}
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({items:[
    item,{...item,title:'미승인',review:'pending'},{...item,title:'연결 전',capabilities:{assignCourse:false}},
    {...item,title:'공식 기출',ref:{kind:'official_exam'}},{...item,title:'확인 필요',blockers:['grading']}
  ],unavailableKinds:[],nextCursor:null})).mockResolvedValueOnce(Response.json({error:'배정 충돌'},{status:409}))
    .mockResolvedValueOnce(Response.json({message:'배정 완료'}))
  vi.stubGlobal('fetch',fetcher)
  mount(true)
  expect(screen.getByRole('link',{name:/PDF로 만들기/}).getAttribute('href')).toBe('/materials?view=teacher_pdf')
  fireEvent.click(screen.getByRole('button',{name:'자료실에서 선택'}))
  fireEvent.click(await screen.findByRole('button',{name:/하프 A/}))
  expect(screen.getByText('수능반 · 3주차')).toBeTruthy()
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('다시 선택'))
  expect(screen.queryByText(/공식 기출|확인 필요|미승인|연결 전/)).toBeNull()
  fireEvent.click(screen.getByText('하프 A'))
  fireEvent.click(screen.getByText('이 주차에 배정'))
  expect((await screen.findByRole('alert')).textContent).toBe('배정 충돌')
  expect(refresh).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('이 주차에 배정'))
  await waitFor(()=>expect(refresh).toHaveBeenCalledOnce())
  expect(fetcher.mock.calls[2][0]).toBe('/api/course/packages/c/w')
  expect(JSON.parse(fetcher.mock.calls[2][1].body)).toEqual({materialId:'abc'})
})

it('keeps class handouts apart from exam PDFs and needs confirmation before sharing',async()=>{
  const fetcher=vi.fn().mockResolvedValue(Response.json([
    {key:'material-a.pdf',date:'2026-12-01'},{key:'paper-b.pdf',title:'학생 문제지',date:'2026-12-03'}
  ]))
  vi.stubGlobal('fetch',fetcher)
  const client=new QueryClient()
  const panel=(exam:boolean)=><QueryClientProvider client={client}><WeekFiles key={String(exam)} classId="c" weekId="w" exam={exam}/></QueryClientProvider>
  const {rerender}=render(panel(false))
  fireEvent.click(await screen.findByRole('button',{name:'학생에게 공개'}))
  expect(screen.queryByText(/학생 문제지/)).toBeNull()
  expect(screen.getByRole('button',{name:'반 전체에 공개'})).toBeTruthy()
  fireEvent.click(screen.getByText('취소'))
  expect(fetcher).toHaveBeenCalledTimes(1)
  rerender(panel(true))
  expect(await screen.findByText(/학생 문제지/)).toBeTruthy()
  expect(screen.queryByText(/수업 자료 첨부/)).toBeNull()
})
