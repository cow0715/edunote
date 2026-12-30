// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Catalog from '@/components/materials/catalog'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('opens approved papers, paginates and restarts a title search without the previous cursor', async () => {
  const item = (id: string) => ({
    ref: { id },
    title: '영어 ' + id,
    teacherMock: { course: '시즌', paperNo: 1, form: 'A', mockKind: 'half_mock', total: 28 },
    counts: { expected: 12 },
  })
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ items: [item('a')], nextCursor: 'abc' }))
    .mockResolvedValueOnce(Response.json({ items: [item('b')], nextCursor: null }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }))
  vi.stubGlobal('fetch', request)
  render(<QueryClientProvider client={new QueryClient()}><Catalog /></QueryClientProvider>)
  expect((await screen.findByRole('link', { name: /영어 a/ })).getAttribute('href')).toBe('/materials?view=teacher_mock&id=a')
  fireEvent.click(screen.getByText('더 보기'))
  await screen.findByText('영어 b')
  expect(request.mock.calls[1][0]).toContain('cursor=abc')
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  기출  ' } })
  fireEvent.click(screen.getByText('검색'))
  await screen.findByText(/검색어가 포함된 자료가 없습니다/)
  const params = new URL(request.mock.calls[2][0], 'https://local').searchParams
  expect(params.get('q')).toBe('기출')
  expect(params.has('cursor')).toBe(false)
})
