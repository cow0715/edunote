// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { FilePicker } from '@/components/homepage/studio/file-picker'

afterEach(cleanup)

it('opens the file chooser without submitting and allows choosing the same file again', () => {
  const onPick = vi.fn()
  const submit = vi.fn()
  render(<form onSubmit={submit}><FilePicker kind="image" hasImage={false} onPick={onPick} /></form>)
  const picker = screen.getByLabelText(/이미지 · JPG/) as HTMLInputElement
  const open = vi.spyOn(picker, 'click')
  fireEvent.click(screen.getByRole('button', {name: '이미지 첨부'}))
  expect(open).toHaveBeenCalledOnce()
  expect(picker.accept).toBe('image/png,image/jpeg,image/webp')
  const file = new File(['image'], 'photo.jpg', {type:'image/jpeg'})
  for (let n = 0; n < 2; n++) {
    fireEvent.change(picker, {target: {files: [file]}})
    expect(picker.value).toBe('')
  }
  fireEvent.change(picker, {target: {files: []}})
  expect(onPick).toHaveBeenCalledTimes(2)
  expect(onPick).toHaveBeenCalledWith(file)
  expect(submit).not.toHaveBeenCalled()
})

it('distinguishes cancelling an addition from removing the saved file and keeps keyboard focus', () => {
  const file = new File(['audio'], '수능듣기.mp3')
  const props = {onPick: vi.fn(), onRemove: vi.fn(), saved: [{file:'saved',filename:'수능독해.pdf'}]}
  const {rerender} = render(<FilePicker kind="attachment" pending={[file]} {...props} />)
  expect(screen.getByLabelText(/첨부파일 · PDF/).getAttribute('accept')).toBe('.pdf,.mp3')
  fireEvent.click(screen.getByRole('button', {name: '수능듣기.mp3 첨부 취소'}))
  expect(props.onRemove).toHaveBeenCalledOnce()
  rerender(<FilePicker kind="attachment" pending={[]} {...props} />)
  expect(document.activeElement).toBe(screen.getByRole('button', {name: '파일 첨부'}))
  expect(screen.getByRole('button', {name: '수능독해.pdf 제거'})).toBeTruthy()
})
