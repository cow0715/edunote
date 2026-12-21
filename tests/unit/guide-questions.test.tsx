// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { GuideQuestions, initialQuestions } from '@/app/guide/guide-questions'

const courseAction = vi.hoisted(() => vi.fn())
vi.mock('@/app/course/actions', () => ({ courseAction }))
vi.mock('@/components/course/course-panel', () => ({ usePanelRefresh: () => null }))
afterEach(cleanup)

function Walkthrough({source}: {source?:string}) {
  const [rows,setRows] = useState(initialQuestions)
  return <GuideQuestions source={source} rows={rows} onAdd={row=>setRows([row,...rows])}/>
}

it('keeps question links, status filters and submissions inside the walkthrough', async () => {
  render(<Walkthrough/>)
  expect(screen.getAllByRole('link').map(link => link.getAttribute('href'))).toEqual([
    '#student/home', '#student/lessons', '#student/score', '#student/analysis', '#student/questions',
  ])
  fireEvent.click(screen.getByText('질문 작성'))
  fireEvent.change(screen.getByRole('textbox'), {target:{value:'복습 순서가 궁금해요.'}})
  fireEvent.click(screen.getByRole('button',{name:'질문 등록'}))
  expect(await screen.findByRole('heading',{name:'복습 순서가 궁금해요.'})).toBeTruthy()
  expect(screen.getByRole('status').textContent).toContain('전송되지 않았어요')
  fireEvent.click(screen.getByRole('button',{name:'답변 완료'}))
  expect(screen.queryByText('복습 순서가 궁금해요.')).toBeNull()
  fireEvent.click(screen.getByRole('button',{name:'답변 대기'}))
  expect(screen.getByText('복습 순서가 궁금해요.')).toBeTruthy()
  expect(courseAction).not.toHaveBeenCalled()
})

it('opens the current week with the original question number when arriving from review', async () => {
  render(<Walkthrough source="모의고사 38번"/>)
  expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('[모의고사 38번] ')
  expect(screen.getByRole('button',{name:/수업 주차 선택.*3주차/})).toBeTruthy()
  fireEvent.click(screen.getByRole('button',{name:'질문 등록'}))
  expect((await screen.findByRole('alert')).textContent).toContain('질문 내용')
  fireEvent.click(screen.getByRole('button',{name:'전체 질문 보기'}))
  expect(screen.getByRole('navigation',{name:'답변 상태'})).toBeTruthy()
})
