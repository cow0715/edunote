// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { GuideJoin } from '@/app/guide/guide-join'
import { JoinScreen } from '@/components/course/join-screen'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it.each([false, true])('renders the real invitation without authentication for parent=%s', parent => {
  const network = vi.fn()
  vi.stubGlobal('fetch', network)
  const view = render(<JoinScreen parent={parent} action="/local-test-only"/>)
  const expected = screen.getByRole('main').textContent
  const style = screen.getByRole('link',{name:'카카오로 연결하기'}).className
  view.rerender(<GuideJoin parent={parent} standalone/>)
  const main = screen.getByRole('main')
  expect(main.textContent).toBe(expected)
  expect(screen.queryByRole('navigation')).toBeNull()
  expect(within(main).getAllByRole('link').map(a=>a.getAttribute('href'))).toEqual(['https://chujihye.com/privacy'])
  const button = screen.getByRole('button',{name:'카카오로 연결하기'})
  expect(button.className).toBe(style)
  fireEvent.click(button)
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByRole('link').getAttribute('href')).toBe(parent ? '#parent/home' : '#student/home')
  expect(network).not.toHaveBeenCalled()
})
