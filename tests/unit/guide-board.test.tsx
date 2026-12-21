// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { GuideBoard } from '@/app/guide/guide-board'

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it.each([false, true])('keeps guide notices and resources local for parent=%s', parent => {
  const fetchBoard = vi.fn()
  vi.stubGlobal('fetch', fetchBoard)
  const read = vi.spyOn(Storage.prototype, 'getItem')
  const write = vi.spyOn(Storage.prototype, 'setItem')
  const view = render(<GuideBoard parent={parent}/>)
  const notice = parent ? '3주차 재시험 결과 확인 방법' : '3주차 모의고사 복습 안내'
  fireEvent.click(screen.getByText(notice))
  expect(screen.getByRole('dialog').textContent).toContain(parent ? '최초 점수' : '오답노트')
  fireEvent.click(screen.getByRole('button', {name:'닫기'}))
  view.rerender(<GuideBoard parent={parent} resources/>)
  fireEvent(window, new Event('focus'))
  fireEvent.change(screen.getByRole('searchbox', {name:'자료 검색'}), {target:{value:'문장 삽입'}})
  fireEvent.click(screen.getByRole('button', {name:'문장 삽입을 푸는 두 가지 단서'}))
  expect(screen.getByText(/This map/)).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  expect(fetchBoard).not.toHaveBeenCalled()
  expect(read).not.toHaveBeenCalled()
  expect(write).not.toHaveBeenCalled()
})
