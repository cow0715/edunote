// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { sample, sampleQuestions } from '@/app/teacher/sample'
import { Editor } from '@/components/homepage/studio/editor'
import { Site } from '@/components/homepage/studio/site'
import type { DemoControls } from '@/components/homepage/studio/demo-types'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function demo(): DemoControls {
  return {
    questions: sampleQuestions, history: [],
    changeQuestions: vi.fn(), upload: vi.fn(), reset: vi.fn(), download: vi.fn(),
    save: vi.fn().mockResolvedValue('revision-2'),
  }
}

it('opens only unanswered questions from the dashboard and keeps private replies private', async () => {
  const local = demo()
  render(<Editor db={null} initial={{doc:sample,revision:null}} assets={{}} demo={local}/>)
  fireEvent.click(screen.getByRole('button',{name:/Q&A 관리/}))
  fireEvent.click(screen.getByRole('button',{name:/^미답변/}))
  const inbox = within(screen.getByRole('region', {name:'질문 관리'}))
  const rows = inbox.getAllByRole('group').filter(el => el.tagName === 'DETAILS')
  expect(rows).toHaveLength(sampleQuestions.filter(q => !q.answer).length)
  const q = sampleQuestions.find(row => !row.requested_public && !row.answer)!
  const detail = inbox.getByText(q.title).closest('details')!
  fireEvent.click(within(detail).getByText(q.title))
  expect(within(detail).queryByRole('checkbox')).toBeNull()
  fireEvent.change(within(detail).getByRole('textbox'), {target:{value:'개인 답변'}})
  fireEvent.click(within(detail).getByRole('button',{name:'답변 등록'}))
  await screen.findByText('비공개 답변을 저장했습니다.')
  expect(local.changeQuestions).toHaveBeenCalledWith(expect.arrayContaining([
    expect.objectContaining({id:q.id, answer:'개인 답변', published:false}),
  ]))
  expect(local.save).not.toHaveBeenCalled()
})

it('filters class times by area and keeps the annual books and approved reviews available', () => {
  const {container} = render(<Site doc={sample} images={{}} failed={false} example/>)
  const schedule = within(container.querySelector<HTMLElement>('#time')!)
  fireEvent.click(schedule.getByRole('button',{name:'목동'}))
  expect(schedule.getAllByText('수능 정규 주말반')).toHaveLength(1)
  expect(schedule.getByRole('heading',{name:'목동'})).toBeTruthy()
  expect(schedule.queryByText('가람예시학원')).toBeNull()
  expect(container.querySelectorAll('#program .book')).toHaveLength(3)
  fireEvent.click(screen.getByRole('button',{name:'다음 후기'}))
  expect(screen.getByText('선택지를 읽기 전에 한 줄 적어요')).toBeTruthy()
  expect(screen.queryByText('오답 노트를 짧게 쓰게 됐어요')).toBeNull()
})
