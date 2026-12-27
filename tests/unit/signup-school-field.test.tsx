// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { SchoolField } from '@/components/students/school-field'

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

it('강사 등록은 공란을 허용하고 선택하면 정식 이름만 전달한다', () => {
  let value = ''
  const { container } = render(<form><SchoolField onTeacherChange={name => { value = name }}/></form>)
  const form = container.querySelector('form')!
  const input = screen.getByRole('searchbox')
  expect(form.checkValidity()).toBe(true)
  fireEvent.change(input, { target: { value: '홍대부고' } })
  expect(form.checkValidity()).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: /홍대부고/ }))
  expect(value).toBe('홍익대학교사범대학부속고등학교')
  expect(form.checkValidity()).toBe(true)
  fireEvent.change(input, { target: { value: '' } })
  expect(value).toBe('')
  expect(form.checkValidity()).toBe(true)
})

it('수정할 때 기존 중학교는 허용하고 다른 자유 입력은 막는다', () => {
  const { container } = render(<form><SchoolField initialName="숭문중" onTeacherChange={() => {}}/></form>)
  const form = container.querySelector('form')!
  expect(form.checkValidity()).toBe(true)
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '다른학교' } })
  expect(form.checkValidity()).toBe(false)
})
