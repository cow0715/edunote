// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { sample, sampleQuestions } from '@/app/teacher/sample'
import { Editor } from '@/components/homepage/studio/editor'
import { Inbox, useReplyDrafts } from '@/components/homepage/studio/inbox'
import type { DemoControls, DemoQuestion } from '@/components/homepage/studio/demo-types'

const showModal = HTMLDialogElement.prototype.showModal
const close = HTMLDialogElement.prototype.close
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () { this.open = false }
})
function choose(name: string) {
  fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', {name}))
}

afterEach(() => {
  cleanup()
  HTMLDialogElement.prototype.showModal = showModal
  HTMLDialogElement.prototype.close = close
  vi.restoreAllMocks()
})

const q = sampleQuestions.find(row => !row.answer && row.requested_public)!

function demo(questions: DemoQuestion[] = [q]): DemoControls {
  return {
    questions, history: [], changeQuestions: vi.fn(), upload: vi.fn(),
    save: vi.fn(), reset: vi.fn(), download: vi.fn(),
  }
}

function Page({local, auth}: {local: DemoControls; auth?: SupabaseClient}) {
  const drafts = useReplyDrafts(auth)
  return <Inbox db={null} drafts={drafts} demo={local}/>
}

function open(title = q.title) {
  const label = screen.getByText(title)
  const detail = label.closest('details')!
  if (!detail.open) fireEvent.click(label)
  return within(detail)
}

const warned = () => !window.dispatchEvent(new Event('beforeunload', {cancelable: true}))

it('keeps each draft across filters, paging and management menus until discarded', () => {
  const rows = [q, ...Array.from({length: 20}, (_, i) => ({...q, id: 'id-' + i, title: '질문 ' + i}))]
  const local = demo(rows)
  render(<Editor db={null} initial={{doc: sample, revision: null}} assets={{}} demo={local}/>)
  fireEvent.click(screen.getByRole('button',{name:/Q&A 관리/}))
  fireEvent.click(screen.getByRole('button',{name:/^미답변/}))
  expect(warned()).toBe(false)
  const first = open()
  fireEvent.change(first.getByRole('textbox'), {target: {value: '첫 답변'}})
  fireEvent.click(first.getByRole('checkbox'))
  expect(warned()).toBe(true)

  fireEvent.click(screen.getByText('다음'))
  fireEvent.change(open('질문 19').getByRole('textbox'), {target: {value: '다른 답변'}})
  fireEvent.click(screen.getByText('이전'))
  fireEvent.click(screen.getByText('답변 완료', {selector: 'button'}))
  fireEvent.click(screen.getByText('전체', {selector: 'button'}))
  fireEvent.change(screen.getByLabelText('질문 제목 검색'), {target: {value: '질문 19'}})
  expect(open('질문 19').getByDisplayValue('다른 답변')).toBeTruthy()
  expect(screen.queryByDisplayValue('첫 답변')).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: '초안 버리기'}))
  choose('버리기')

  const nav = within(screen.getByRole('navigation', {name: '홈페이지 관리 메뉴'}))
  fireEvent.click(nav.getByRole('button', {name: '운영 현황'}))
  expect(warned()).toBe(true)
  fireEvent.click(nav.getByRole('button', {name: /Q&A 관리/}))
  const restored = open()
  expect(restored.getByDisplayValue('첫 답변')).toBeTruthy()
  expect((restored.getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
  fireEvent.click(restored.getByRole('button', {name: '초안 버리기'}))
  choose('버리기')
  expect(warned()).toBe(false)
  expect(local.changeQuestions).not.toHaveBeenCalled()
  expect(local.save).not.toHaveBeenCalled()
})

it('retains the answer on failure and clears the warning only after a successful retry', async () => {
  const local = demo()
  vi.mocked(local.changeQuestions).mockRejectedValueOnce(new Error())
  render(<Page local={local}/>)
  const row = open()
  fireEvent.change(row.getByRole('textbox'), {target: {value: '답변 내용'}})
  fireEvent.click(row.getByRole('button', {name: '답변 등록'}))
  await screen.findByText(/저장하지 못했습니다/)
  expect(row.getByDisplayValue('답변 내용')).toBeTruthy()
  expect(warned()).toBe(true)
  fireEvent.click(row.getByRole('button', {name: '답변 등록'}))
  await screen.findByText('비공개 답변을 저장했습니다.')
  expect(screen.queryByText('초안 있음')).toBeNull()
  await waitFor(() => expect(warned()).toBe(false))
})

it('does not send a public answer until the moderator confirms', async () => {
  const local = demo()
  render(<Page local={local}/>)
  const row = open()
  fireEvent.change(row.getByRole('textbox'), {target: {value: '수업 시간 안내'}})
  fireEvent.click(row.getByRole('checkbox'))
  fireEvent.click(row.getByRole('button', {name: '답변 등록'}))
  expect(screen.getByRole('alertdialog').textContent).toContain('개인정보')
  choose('취소')
  expect(local.changeQuestions).not.toHaveBeenCalled()
  expect(row.getByDisplayValue('수업 시간 안내')).toBeTruthy()
  fireEvent.click(row.getByRole('button', {name: '답변 등록'}))
  choose('공개')
  await screen.findByText('질문과 답변을 공개했습니다.')
  expect(local.changeQuestions).toHaveBeenCalledOnce()
  expect(local.changeQuestions).toHaveBeenCalledWith([expect.objectContaining({answer:'수업 시간 안내', published:true})])
})

it.each(['질문 삭제', '답변 회수'])('clears the draft after a confirmed %s', async action => {
  const local = demo([{...q, answer: '기존 답변'}])
  render(<Page local={local}/>)
  const row = open()
  fireEvent.change(row.getByRole('textbox'), {target: {value: '수정 중인 답변'}})
  fireEvent.click(row.getByRole('button', {name: action}))
  choose('취소')
  expect(warned()).toBe(true)
  expect(local.changeQuestions).not.toHaveBeenCalled()
  fireEvent.click(row.getByRole('button', {name: action}))
  choose(action === '질문 삭제' ? '삭제' : '회수')
  await screen.findByText(action === '질문 삭제' ? '질문을 삭제했습니다.' : '답변을 회수했습니다.')
  expect(screen.queryByText('초안 있음')).toBeNull()
  // React removes the beforeunload listener in effect cleanup after the result renders.
  await waitFor(() => expect(warned()).toBe(false))
})

it.each([{requested_public: false}, {answer: '새 답변'}, {body: '수정된 질문'}])(
  'requires review and resets approval after another session changes %o', async patch => {
    const local = demo()
    const page = render(<Page local={local}/>)
    const row = open()
    fireEvent.change(row.getByRole('textbox'), {target: {value: '작성 중인 초안'}})
    fireEvent.click(row.getByRole('checkbox'))
    page.rerender(<Page local={{...local, questions: [{...q, ...patch}]}}/>)
    expect((row.getByDisplayValue('작성 중인 초안') as HTMLTextAreaElement).readOnly).toBe(true)
    expect(row.queryByRole('checkbox')).toBeNull()
    expect(row.queryByRole('button', {name: '답변 등록'})).toBeNull()
    expect(local.changeQuestions).not.toHaveBeenCalled()
    fireEvent.click(row.getByRole('button', {name: '초안 이어 쓰기'}))
    fireEvent.click(row.getByRole('button', {name: /답변 (등록|수정)/}))
    await screen.findByText('비공개 답변을 저장했습니다.')
    expect(local.changeQuestions).toHaveBeenCalledWith([
      expect.objectContaining({answer: '작성 중인 초안', published: false}),
    ])
  }
)

it('forgets drafts on logout, even when the same question is reopened', () => {
  const onAuthStateChange = vi.fn().mockReturnValue({data: {subscription: {unsubscribe: vi.fn()}}})
  const auth = {auth: {onAuthStateChange}} as unknown as SupabaseClient
  render(<Page local={demo()} auth={auth}/>)
  fireEvent.change(open().getByRole('textbox'), {target: {value: '비공개 초안'}})
  act(() => { onAuthStateChange.mock.calls[0][0]('SIGNED_OUT', null) })
  expect(open().queryByDisplayValue('비공개 초안')).toBeNull()
  expect(warned()).toBe(false)
})
