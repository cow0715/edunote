// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { courseAction } from '@/app/course/actions'
import { MakeupRecord } from '@/components/course/makeup-record'

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }))
vi.mock('@/app/course/actions', () => ({ courseAction: vi.fn() }))
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
})

const fields = { classId: 'c1', weekId: 'w2', role: '' }
const students = [{ id: 's1', name: '학생 하나' }, { id: 's2', name: '학생 둘' }]
const props = { fields, students, weekLabel: '중간 2주차' }
const link = 'https://youtu.be/example'
const urlInput = () => screen.getByLabelText('유튜브 링크') as HTMLInputElement

it('opens the named recipient and sends only the selected weekly student and current scope', () => {
  window.history.replaceState(null, '', '?tab=add&makeup=s2')
  render(<MakeupRecord {...props}/>)
  expect(screen.getByText('유튜브 보강 링크 · 학생 둘').closest('details')?.open).toBe(true)
  expect(screen.queryByRole('combobox')).toBeNull()
  const form = screen.getByRole('button', { name: '학생 둘 학생 화면에 링크 공유' }).closest('form')!
  expect(form.checkValidity()).toBe(false)
  fireEvent.change(urlInput(), { target: { value: link } })
  expect(form.checkValidity()).toBe(true)
  const data = new FormData(form)
  expect(data.getAll('studentId')).toEqual(['s2'])
  expect(Object.fromEntries(data)).toMatchObject({
    ...fields, op: 'activity', kind: 'makeup', title: '중간 2주차 보강 영상', url: link,
  })
})

it.each(['makeup=gone', 'makeup=', 'makeup=s1&makeup=s2'])('requires explicit selection for an invalid link (%s)', query => {
  window.history.replaceState(null, '', '?tab=add&' + query)
  render(<MakeupRecord {...props}/>)
  expect(screen.getByRole('alert').textContent).toContain('학생을 다시 선택')
  const select = screen.getByRole('combobox', { name: '학생' }) as HTMLSelectElement
  expect(select.value).toBe('')
  fireEvent.change(urlInput(), { target: { value: link } })
  expect(select.form!.checkValidity()).toBe(false)
  fireEvent.change(select, { target: { value: 's1' } })
  expect(select.form!.checkValidity()).toBe(true)
  expect(new FormData(select.form!).getAll('studentId')).toEqual(['s1'])
})

it.each([['', '?tab=add'], ['assistant', '?record=add&makeup=s1']])('keeps the regular picker for role %s on %s', (role, search) => {
  window.history.replaceState(null, '', search)
  render(<MakeupRecord {...props} fields={{ ...fields, role }}/>)
  const summary = screen.getByText('유튜브 보강 링크 · 학생 한 명')
  expect(summary.closest('details')?.open).toBe(false)
  fireEvent.click(summary)
  expect(screen.queryByRole('alert')).toBeNull()
  expect((screen.getByRole('combobox', { name: '학생' }) as HTMLSelectElement).value).toBe('')
})

it('preserves a draft across record tabs but never transfers it to another student or week', () => {
  window.history.replaceState(null, '', '?tab=add&makeup=s2')
  const { rerender } = render(<MakeupRecord {...props}/>)
  fireEvent.change(urlInput(), { target: { value: link } })
  window.history.replaceState(null, '', '?tab=history&makeup=s2')
  rerender(<MakeupRecord {...props}/>)
  expect(urlInput().value).toBe(link)
  window.history.replaceState(null, '', '?tab=add&makeup=s1')
  rerender(<MakeupRecord {...props}/>)
  expect(urlInput().value).toBe('')
  fireEvent.change(urlInput(), { target: { value: link } })
  rerender(<MakeupRecord {...props} fields={{ ...fields, weekId: 'w3' }} weekLabel="기말 3주차"/>)
  expect(urlInput().value).toBe('')
  rerender(<MakeupRecord {...props} students={[]}/>)
  expect(screen.getByRole('status').textContent).toContain('안내할 학생이 없습니다')
  expect(screen.queryByRole('button')).toBeNull()
})

it('keeps the link and its recipient on failed save and clears the link only after a successful retry', async () => {
  const save = vi.mocked(courseAction)
  save.mockResolvedValueOnce({ ok: false, message: '저장 실패' })
    .mockResolvedValueOnce({ ok: true, message: '기록했습니다.' })
  window.history.replaceState(null, '', '?tab=add&makeup=s2')
  render(<MakeupRecord {...props}/>)
  fireEvent.change(urlInput(), { target: { value: link } })
  const submit = screen.getByRole('button', { name: '학생 둘 학생 화면에 링크 공유' })
  fireEvent.click(submit)
  expect((await screen.findByRole('alert')).textContent).toBe('저장 실패')
  expect(urlInput().value).toBe(link)
  fireEvent.click(submit)
  expect((await screen.findByRole('status')).textContent).toBe('기록했습니다.')
  expect(urlInput().value).toBe('')
  expect(save.mock.calls.map(([, data]) => [data.get('studentId'), data.get('url')])).toEqual([
    ['s2', link], ['s2', link],
  ])
})
