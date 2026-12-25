// @vitest-environment jsdom
import { chooseHomepageOption } from './homepage-select-helper'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { sample, sampleQuestions } from '@/app/teacher/sample'
import { Editor } from '@/components/homepage/studio/editor'
import type { DemoControls } from '@/components/homepage/studio/demo-types'

afterEach(cleanup)

function openManager() {
  const demo: DemoControls = {
    questions: sampleQuestions, history: [],
    changeQuestions: vi.fn(), upload: vi.fn(), reset: vi.fn(), download: vi.fn(), save: vi.fn(),
  }
  render(<Editor db={null} initial={{ doc: sample, revision: null }} assets={{ portrait: '/photo.webp' }} demo={demo} />)
}

it('moves from dashboard to schedules and filters by the area of the linked academy', () => {
  openManager()
  fireEvent.click(screen.getByRole('button',{name:'기존 자료 보관함'}))
  const workspace = screen.getByRole('navigation', { name: '홈페이지 관리 메뉴' }).parentElement!
  workspace.scrollIntoView = vi.fn()
  fireEvent.click(screen.getByRole('button', { name: '시간표' }))
  expect(workspace.scrollIntoView).toHaveBeenCalledWith({ block: 'start' })
  expect(document.activeElement).toBe(screen.getByRole('heading', { name: '시간표 8건' }))
  const search = screen.getByRole('searchbox', { name: '시간표 검색' })
  fireEvent.change(search, { target: { value: '대치' } })
  expect(screen.getByText('2건 / 전체 8건')).toBeTruthy()
  expect(screen.getAllByText(/대치 가람예시학원/)).toHaveLength(2)
  expect(screen.queryByText(/목동 나래예시학원/)).toBeNull()
  fireEvent.change(search, { target: { value: '제주' } })
  expect(screen.getByText('0건 / 전체 8건')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '검색 조건 초기화' }))
  expect(screen.getByText('8건')).toBeTruthy()
})

it('keeps approval filters in the previous review archive', async () => {
  openManager()
  fireEvent.click(screen.getByRole('button',{name:'기존 자료 보관함'}))
  fireEvent.click(screen.getByRole('button',{name:'수강후기'}))
  await chooseHomepageOption(screen.getByRole('combobox',{name:'게시 상태'}),'승인 대기')
  expect(screen.getByText('1건 / 전체 4건')).toBeTruthy()
  await chooseHomepageOption(screen.getByRole('combobox', { name: '게시 상태' }), '전체 상태')
  expect(screen.getByText('4건')).toBeTruthy()
})

it('opens the academy list inside the active schedule dialog and picks a required value', async () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  openManager()
  fireEvent.click(screen.getByRole('button',{name:'기존 자료 보관함'}))
  fireEvent.click(screen.getByRole('button',{name:'시간표'}))
  fireEvent.click(screen.getByRole('button',{name:'등록'}))
  const dialog = screen.getByRole('dialog')
  const trigger = within(dialog).getByRole('combobox', { name:'학원' })
  expect(trigger.textContent).toBe('학원 선택')
  expect(trigger.getAttribute('aria-required')).toBe('true')
  fireEvent.keyDown(trigger, {key:'Enter'})
  const list = await within(dialog).findByRole('listbox')
  const option = within(list).getByRole('option', {name:'목동 나래예시학원'})
  fireEvent.keyDown(option, {key:'Enter'})
  expect(trigger.textContent).toBe('목동 나래예시학원')
  expect(screen.getByRole('dialog')).toBe(dialog)
  expect(screen.queryByRole('listbox')).toBeNull()
})

it('restores editing position after returning from the library or selecting a photo', () => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  openManager()
  fireEvent.click(screen.getByRole('button', { name: '공지 작성' }))
  const dialog = screen.getByRole('dialog')
  const form = within(dialog)
  fireEvent.change(form.getByLabelText('제목'), { target: { value: '반 편성 안내' } })
  dialog.scrollTop = 420
  const library = () => form.getByRole('button', { name: '이미지 보관함' })
  fireEvent.click(library())
  expect(dialog.scrollTop).toBe(0)
  const back = form.getByRole('button', { name: '편집으로 돌아가기' })
  expect(document.activeElement).toBe(back)
  fireEvent.click(back)
  expect(dialog.scrollTop).toBe(420)
  expect(document.activeElement).toBe(library())
  fireEvent.click(library())
  fireEvent.click(form.getByRole('button', { name: '1번 사진 사용' }))
  expect(document.activeElement).toBe(library())
  expect(form.getByAltText('선택한 이미지').getAttribute('src')).toBe('/photo.webp')
  expect(form.getByDisplayValue('반 편성 안내')).toBeTruthy()
})
