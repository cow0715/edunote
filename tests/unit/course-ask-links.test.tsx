// @vitest-environment jsdom
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { HomepageQuestionsLink } from '@/components/course/homepage-links'
import Questions from '@/app/course/questions/page'

const access = vi.hoisted(() => ({
  studentAccount: vi.fn<() => Promise<string | null>>(),
  activeClasses: vi.fn<(student: string) => Promise<string[]>>(),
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
  classId: 'course-a', weekId: 'week-a', question: 'question-a',
}) })

beforeEach(() => {
  vi.clearAllMocks()
  access.studentAccount.mockResolvedValue('student-a')
  access.activeClasses.mockResolvedValue(['course-a'])
})
afterEach(cleanup)

it('requires a course student before looking up classes or questions', async () => {
  access.studentAccount.mockResolvedValue(null)
  await expect(query()).rejects.toThrow(/^\/course$/)
  expect(access.activeClasses).not.toHaveBeenCalled()
  expect(access.from).not.toHaveBeenCalled()
})

it('does not query course records for a student with no active class', async () => {
  access.activeClasses.mockResolvedValue([])
  await expect(query()).rejects.toThrow(/^\/course\?connect=1$/)
  expect(access.activeClasses).toHaveBeenCalledWith('student-a')
  expect(access.from).not.toHaveBeenCalled()
})

it('keeps course questions separate from account history and links to the student tabs', async () => {
  const rows: Record<string, unknown[]> = {
    class: [{ id: 'course-a', name: '테스트반' }],
    week: [{ id: 'week-a', class_id: 'course-a', week_number: 2, start_date: '2025-01-01' }],
    course_activity: [
      { id: 'question-a', week_id: 'week-a', title: '2번 해설 질문', state: 'confirmed', staff_note: '첫 문장을 확인하세요.' },
      { id: 'question-b', week_id: 'week-a', title: '다른 질문', state: 'open', staff_note: null },
    ],
  }
  const activity = { eq: vi.fn().mockReturnThis(), in: vi.fn().mockReturnThis() }
  access.from.mockImplementation((table: string) => ({
    select: vi.fn().mockReturnThis(),
    ...(table === 'course_activity' ? activity : { in: vi.fn().mockReturnThis() }),
    order: async () => ({ data: rows[table], error: null }),
  }))
  render(await query())
  expect(activity.eq).toHaveBeenCalledWith('student_id', 'student-a')
  expect(activity.eq).toHaveBeenCalledWith('kind', 'question')
  expect(activity.in).toHaveBeenCalledWith('week.class_id', ['course-a'])
  expect(screen.getByText('2번 해설 질문')).toBeTruthy()
  expect(screen.getByText(/답변 완료/)).toBeTruthy()
  expect(screen.getByText('첫 문장을 확인하세요.')).toBeTruthy()
  expect(screen.queryByText('다른 질문')).toBeNull()
  expect(screen.getByText('질문 작성')).toBeTruthy()
  expect(screen.queryByRole('link',{name:'홈페이지 질문 내역'})).toBeNull()
  expect(screen.getByRole('link',{name:'시험'}).getAttribute('href')).toBe('/course?tab=score')
  expect(screen.getByRole('link',{name:'질문'}).getAttribute('aria-current')).toBe('page')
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
