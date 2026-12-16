// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { Questions } from '@/app/ask/questions'

const nav = vi.hoisted(() => ({ replace: vi.fn(), search: '' }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: nav.replace }),
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock('next/link', () => ({ default: 'a' }))

const fetcher = vi.fn()
const api = '/api/homepage/questions'
const row = {
  id: 'one', category: '학습', title: '내 질문', body: '내용', requested_public: true, published: false, answer: null,
}
const session = { rows: [row], nextCursor: null, nonce: 'first', canSubmit: true }
function reply(data: unknown = {}, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data }
}

beforeEach(() => {
  nav.search = ''
  nav.replace.mockReset()
  fetcher.mockReset()
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it.each(['write','mine'])('requires age confirmation before %s login and preserves the destination', async view => {
  nav.search = 'view=' + view + '&login=retry'
  fetcher.mockResolvedValue(reply({ login: true, canSubmit: true }))
  render(<Questions privacy={{ contact: '문의 창구', url: 'https://example.com/privacy' }} />)
  expect(await screen.findByText(/만 14세 미만이면/)).toBeTruthy()
  expect(screen.getByText(/로그인이 완료되지/)).toBeTruthy()
  expect(screen.queryByRole('link', { name: '카카오 로그인' })).toBeNull()
  fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다.' }))
  expect(screen.getByRole('link', { name: '카카오 로그인' }).getAttribute('href')).toBe(
    '/api/auth/course/login?intent=ask&view=' + view,
  )
  fireEvent.click(screen.getByText('개인정보 처리 안내 및 문의'))
  expect(screen.getByText('개인정보 처리방침 보기').getAttribute('href')).toBe('https://example.com/privacy')
  expect(screen.getByText(/개인정보 문의 · 문의 창구/)).toBeTruthy()
})

it('offers logout with an isolated nonce when authentication is disabled', async () => {
  fetcher.mockResolvedValueOnce(reply({ login: false, logoutNonce: 'logout-only' }))
    .mockResolvedValueOnce(reply({}, 204)).mockResolvedValue(reply({ login: false }))
  render(<Questions />)
  fireEvent.click(await screen.findByRole('button', { name: '질문 로그아웃' }))
  await screen.findByText('질문 게시판에서 로그아웃했습니다.')
  expect(fetcher).toHaveBeenNthCalledWith(2, '/api/homepage/logout', expect.objectContaining({
    method:'POST', headers: { 'X-Homepage':'ask', 'X-Ask-Nonce':'logout-only' },
  }))
  expect(screen.queryByRole('button', { name: '질문 로그아웃' })).toBeNull()
  expect(screen.getByText('검토용 안내')).toBeTruthy()
  expect(screen.getByText(/문의처 설정 전/).getAttribute('href')).toContain('#contact')
})

it('withdraws consent for a pending question and removes the option after refresh', async () => {
  fetcher.mockResolvedValueOnce(reply({ ...session, canSubmit: false }))
    .mockResolvedValueOnce(reply({}, 204))
    .mockResolvedValue(reply({ ...session, rows: [{ ...row, requested_public: false }] }))
  render(<Questions />)
  fireEvent.click(await screen.findByText('내 질문'))
  fireEvent.click(screen.getByText('공개 동의 철회'))
  fireEvent.click(screen.getByText('취소'))
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('공개 동의 철회'))
  fireEvent.click(screen.getByText('철회 확정'))
  await screen.findByText('공개 동의를 철회했습니다.')
  await waitFor(() => expect(screen.queryByText('공개 동의 철회')).toBeNull())
  expect(fetcher).toHaveBeenNthCalledWith(2, api + '/one/withdraw', expect.objectContaining({
    method:'POST', headers: { 'X-Homepage':'ask', 'X-Ask-Nonce':'first' },
  }))
})

it('paginates beyond the first hundred and returns to the preceding page after deleting its last row', async () => {
  fetcher.mockImplementation(async (url: string, init: RequestInit) => {
    if (init.method === 'DELETE') return reply({}, 202)
    const start = Number(new URL(url, 'https://example.com').searchParams.get('cursor'))
    const rows = Array.from({ length: start === 100 ? 1 : 20 }, (_, i) =>
      ({ ...row, id:String(start+i+1), title:(start+i+1)+'번째 질문' }))
    return reply({ ...session, rows, nextCursor:start === 100 ? null : String(start+20) })
  })
  render(<Questions />)
  for (let page = 0; page < 5; page++) {
    await screen.findByText((page*20+1)+'번째 질문')
    fireEvent.click(screen.getByText('다음'))
  }
  fireEvent.click(await screen.findByText('101번째 질문'))
  fireEvent.click(screen.getByText('질문 삭제'))
  expect(fetcher).toHaveBeenCalledTimes(6)
  fireEvent.click(screen.getByText('삭제 확정'))
  await screen.findByText('81번째 질문')
  expect(fetcher).toHaveBeenCalledWith(api+'/101', expect.objectContaining({
    method:'DELETE', headers: { 'X-Homepage':'ask', 'X-Ask-Nonce':'first' },
  }))
  fireEvent.click(screen.getByText('이전'))
  await screen.findByText('61번째 질문')
})

it('resets cursor history when another tab switches to a different account', async () => {
  fetcher.mockResolvedValueOnce(reply({ ...session, nextCursor:'a+b' }))
    .mockResolvedValueOnce(reply({ ...session, rows:[{...row,title:'두 번째 페이지'}] }))
    .mockResolvedValueOnce(reply({ ...session, nonce:'other', rows:[] }))
    .mockResolvedValue(reply({ ...session, nonce:'other', rows:[{...row,title:'다른 계정 질문'}] }))
  render(<Questions />)
  fireEvent.click(await screen.findByText('다음'))
  await screen.findByText('두 번째 페이지')
  expect(fetcher.mock.calls[1][0]).toBe(api+'?cursor=a%2Bb')
  fireEvent(document,new Event('visibilitychange'))
  await screen.findByText('다른 계정 질문')
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe(api)
  expect(screen.queryByText('이전')).toBeNull()
  expect(screen.queryByText('두 번째 페이지')).toBeNull()
})

it('clears the draft on a stale nonce and rechecks access before enabling submission', async () => {
  nav.search='view=write'
  fetcher.mockResolvedValueOnce(reply(session)).mockResolvedValueOnce(reply({},403))
    .mockResolvedValue(reply({ ...session, nonce:'another' }))
  render(<Questions />)
  const title = await screen.findByLabelText('제목')
  fireEvent.change(title,{target:{value:'이전 계정 초안'}})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'내용'}})
  fireEvent.click(screen.getByRole('button',{name:'질문 등록'}))
  await screen.findByText(/로그인 정보가 변경/)
  await waitFor(()=>expect(screen.queryByDisplayValue('이전 계정 초안')).toBeNull())
  expect((await screen.findByLabelText('제목') as HTMLInputElement).value).toBe('')
  expect(nav.replace).not.toHaveBeenCalled()
})
