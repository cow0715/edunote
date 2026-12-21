// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { AutoTextarea } from '@/components/homepage/auto-textarea'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('grows on input and shrinks after deletions and a form reset in older webviews', async () => {
  vi.stubGlobal('CSS', { supports: () => false })
  render(<form><AutoTextarea name="body" /></form>)
  const area = screen.getByRole('textbox') as HTMLTextAreaElement
  Object.defineProperty(area, 'scrollHeight', { get: () => area.value.split('\n').length * 24 })
  fireEvent.input(area, { target: { value: 'one\ntwo\nthree' } })
  expect(area.style.height).toBe('72px')
  fireEvent.input(area, { target: { value: 'one\ntwo' } })
  expect(area.style.height).toBe('48px')
  expect(new FormData(area.form!).get('body')).toBe('one\ntwo')
  area.form!.reset()
  await Promise.resolve()
  expect(area.style.height).toBe('24px')
})

it('measures a restored answer after opening a collapsed question and when changing drafts', () => {
  vi.stubGlobal('CSS', { supports: () => false })
  let resize: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { resize = callback }
    observe() {}
    disconnect = disconnect
  })
  const { rerender, unmount } = render(<AutoTextarea value={'first\nsecond'} readOnly />)
  const area = screen.getByRole('textbox') as HTMLTextAreaElement
  Object.defineProperties(area, {
    clientWidth: { value: 288 },
    scrollHeight: { get: () => area.value.split('\n').length * 25 },
    offsetHeight: { value: 112 },
    clientHeight: { value: 110 },
  })
  resize!()
  expect(area.style.height).toBe('52px')
  rerender(<AutoTextarea value="replacement" readOnly />)
  expect(area.style.height).toBe('27px')
  unmount()
  expect(disconnect).toHaveBeenCalled()
})

it('leaves sizing to CSS where field-sizing is available', () => {
  vi.stubGlobal('CSS', { supports: () => true })
  render(<AutoTextarea />)
  const area = screen.getByRole('textbox')
  fireEvent.input(area, { target: { value: 'one\ntwo' } })
  expect(area.style.height).toBe('')
})
