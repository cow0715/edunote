// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HomepageQuestionsLink } from '@/components/course/homepage-links'
import Questions from '@/app/course/questions/page'

vi.mock('server-only',()=>({}))
const access = vi.hoisted(() => ({
  studentAccount: vi.fn<() => Promise<string | null>>(),
  enrollmentStarts: vi.fn<(student:string)=>Promise<Map<string,string>>>(),
  from: vi.fn(),
}))
vi.mock('@/lib/course-access', () => access)
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ from: access.from }) }))
vi.mock('next/navigation', () => ({ redirect: (path: string) => { throw new Error(path) } }))
vi.mock('next/link', () => ({
  default: ({ href, target, children, 'aria-current':current }: ComponentProps<'a'>) => <a href={href} target={target} aria-current={current}>{children}</a>,
}))
vi.mock('@/components/course/action-form', () => ({
  ActionForm: ({ children }: { children: ReactNode }) => <form>{children}</form>,
}))

const query = () => Questions({ searchParams: Promise.resolve({
  classId: 'course-a', weekId: '22222222-1111-4111-8111-111111111111', question: '11111111-1111-4111-8111-111111111111',
}) })

beforeEach(() => {
  vi.clearAllMocks()
  access.studentAccount.mockResolvedValue('student-a')
  access.enrollmentStarts.mockResolvedValue(new Map([['course-a','2025-01-01']]))
})
afterEach(cleanup)

it('requires a course student before looking up classes or questions', async () => {
  access.studentAccount.mockResolvedValue(null)
  await expect(query()).rejects.toThrow(/^\/course$/)
  expect(access.enrollmentStarts).not.toHaveBeenCalled()
  expect(access.from).not.toHaveBeenCalled()
})

it('does not query course records for a student with no active class', async () => {
  access.enrollmentStarts.mockResolvedValue(new Map())
  await expect(query()).rejects.toThrow(/^\/course\?connect=1$/)
  expect(access.enrollmentStarts).toHaveBeenCalledWith('student-a')
  expect(access.from).not.toHaveBeenCalled()
})

it('keeps course questions separate from account history and links to the student tabs', async () => {
  const rows: Record<string, unknown[]> = {
    class: [{ id: 'course-a', name: '테스트반' }],
    week: [{ id: 'week-a', class_id: 'course-a', week_number: 2, start_date: '2025-01-01' }],
    course_activity: [
      { id: '11111111-1111-4111-8111-111111111111', week_id: '22222222-1111-4111-8111-111111111111', title: '2번 해설 질문', state: 'confirmed', staff_note: '첫 문장을 확인하세요.' },
      { id: 'question-b', week_id: 'week-a', title: '다른 질문', state: 'open', staff_note: null },
    ],
  }
  const activity = { eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis() }
  access.from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(),
    ...(table === 'course_activity' ? activity : { in: vi.fn().mockReturnThis() }),
    lte:vi.fn().mockReturnThis(),or:vi.fn().mockReturnThis(),order:vi.fn().mockReturnThis(),
    range:async()=>({data:rows[table].map(q=>({...q as object,week:{class_id:'course-a',week_number:2,class:{name:'테스트반'}}})),error:null}),
  }))
  render(await query())
  expect(access.from).toHaveBeenCalledTimes(1)
  expect(activity.eq).toHaveBeenCalledWith('student_id', 'student-a')
  expect(activity.eq).toHaveBeenCalledWith('kind', 'question')
  expect(activity.in).toHaveBeenCalledWith('week.class_id', ['course-a'])
  expect(screen.getByText('2번 해설 질문')).toBeTruthy()
  expect(screen.getByText(/답변 완료/)).toBeTruthy()
  expect(screen.getByText('첫 문장을 확인하세요.')).toBeTruthy()
  expect(screen.queryByText('다른 질문')).toBeNull()
  expect(screen.getByText('질문 작성')).toBeTruthy()
  expect(screen.queryByRole('link',{name:'홈페이지 질문 내역'})).toBeNull()
  expect(screen.getByRole('link',{name:'학습'}).getAttribute('href')).toBe('/course?tab=lessons')
  expect(screen.getByRole('link',{name:'기록'}).getAttribute('href')).toBe('/course?tab=analysis')
  expect(screen.getByRole('link',{name:'전체'}).getAttribute('href')).toBe('/course?tab=menu')
  expect(screen.getByRole('link',{name:'전체'}).getAttribute('aria-current')).toBe('page')
})

it('retains the separate same-tab homepage history on the account screen',()=>{
  render(<HomepageQuestionsLink/>)
  const link = screen.getByRole('link', { name: '홈페이지 질문 내역' })
  expect(link.getAttribute('href')).toBe('/ask?view=mine')
  expect(link.getAttribute('referrerpolicy')).toBe('no-referrer')
  expect([null, '_self']).toContain(link.getAttribute('target'))
  expect(screen.getByText(/카카오 계정으로 따로 로그인/)).toBeTruthy()
  expect(screen.queryByRole('link', { name: '공개 학습 자료' })).toBeNull()
})

it('loads ten recent rows with a lookahead and applies the status before paging',async()=>{
  const range=vi.fn().mockResolvedValue({data:Array.from({length:11},(_,i)=>({id:String(i),week_id:'w',title:'내용'+i,state:'open',week:{class_id:'course-a',week_number:1,class:{name:'반'}}})),error:null})
  const chain=()=>vi.fn().mockReturnThis()
  const q={select:chain(),eq:chain(),in:chain(),lte:chain(),or:chain(),neq:chain(),order:chain(),range}
  access.from.mockReturnValue(q)
  render(await Questions({searchParams:Promise.resolve({filter:'waiting',page:'2'})}))
  expect(q.neq).toHaveBeenCalledWith('state','confirmed')
  expect(range).toHaveBeenCalledWith(10,20)
  expect(screen.queryByText('내용10')).toBeNull()
  expect(screen.getByText('다음 10개').getAttribute('href')).toContain('page=3&filter=waiting')
  expect(screen.queryByRole('textbox')).toBeNull()
})

it('opens a locked problem composer only for an attempted exam',async()=>{
  const exam='11111111-1111-4111-8111-111111111111'
  const chain=()=>vi.fn().mockReturnThis()
  access.from.mockImplementation((table:string)=>({select:chain(),eq:chain(),match:chain(),lte:chain(),in:chain(),
    maybeSingle:async()=>({data:table==='course_attempt'?{answers:[2]}:{title:'하프',week_id:'week-a'}}),
    order:vi.fn().mockReturnThis().mockReturnValueOnce({order:async()=>({data:[{id:'week-a',class_id:'course-a',week_number:1,start_date:'2025-01-01',class:{name:'수능반'}}]})})}))
  const open=(seat:string)=>Questions({searchParams:Promise.resolve({exam,seat})})
  render(await open('1'))
  expect(screen.getByText('하프 · 1번')).toBeTruthy()
  expect(screen.getByRole('textbox').textContent).toBe('')
  await expect(open('2')).rejects.toThrow('/course/questions')
})

it.each([true,false])('checks eligibility independently of an empty question list (%s)',async eligible=>{
  access.from.mockImplementation((table:string)=>({
    select(){return this},eq(){return this},in(){return this},lte(){return this},or(){return this},order(){return this},
    range:async()=>({data:table==='week'&&eligible?[{id:'w'}]:[],error:null}),
  }))
  render(await Questions({searchParams:Promise.resolve({})}))
  expect(!!screen.queryByRole('link',{name:'질문 작성'})).toBe(eligible)
  expect(!!screen.queryByText(/아직 질문할 수 있는 수업/)).toBe(!eligible)
})
