// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SchoolField } from '@/app/join/class/school-field'

afterEach(cleanup)

it('직접 입력은 제출할 수 없고 학교를 선택한 뒤 수정하면 ID도 지운다', () => {
  const { container } = render(<form><SchoolField/></form>)
  const form = container.querySelector('form')!
  const input = screen.getByRole('searchbox')
  fireEvent.change(input, { target: { value: 'ㅂㅅㄱ' } })
  expect(form.checkValidity()).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: /보성고등학교/ }))
  expect(form.checkValidity()).toBe(true)
  expect(new FormData(form).get('schoolId')).toBe('B000012082')
  fireEvent.change(input, { target: { value: '중앙고등학교' } })
  expect(form.checkValidity()).toBe(false)
  expect(new FormData(form).get('schoolId')).toBe('')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(form.checkValidity()).toBe(true)
})
