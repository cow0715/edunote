// @vitest-environment jsdom
import { chooseHomepageOption } from './homepage-select-helper'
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
  id: 'one', category: '학습', title: '관계사 구분', body: '내용', requested_public: true, published: false, answer: null,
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
  expect(await screen.findByText(/만 14세 미만은 보호자가/)).toBeTruthy()
  expect(screen.getByText(/로그인이 완료되지/)).toBeTruthy()
  expect(screen.queryByRole('link', { name: '카카오 로그인' })).toBeNull()
  const disabled = screen.getByRole('button', { name: '카카오 로그인' })
  expect(disabled.hasAttribute('disabled')).toBe(true)
  expect(disabled.querySelector('img')?.getAttribute('src')).toBe('/homepage-view/kakao-login.png')
  fireEvent.click(screen.getByRole('checkbox', { name: '만 14세 이상입니다.' }))
  const login = screen.getByRole('link', { name: '카카오 로그인' })
  expect(login.querySelector('img')?.getAttribute('src')).toBe('/homepage-view/kakao-login.png')
  expect(login.getAttribute('href')).toBe(
    '/api/auth/course/login?intent=ask&view=' + view,
  )
  expect(screen.queryByText('질문은 비공개로 등록됩니다.')).toBeNull()
  expect(screen.getByText(/로그인 쿠키는 최대/).closest('details')?.open).toBe(false)
  fireEvent.click(screen.getByText('개인정보 처리 안내'))
  expect(screen.getByText('개인정보 처리방침 보기').getAttribute('href')).toBe('https://example.com/privacy')
  expect(screen.getByText(/개인정보 문의 · 문의 창구/)).toBeTruthy()
})

it.each(['default','public','back-to-private'])('submits a public flag only for an explicit public choice (%s)', async choice => {
  nav.search = 'view=write'
  fetcher.mockResolvedValueOnce(reply(session)).mockResolvedValueOnce(reply({},201)).mockResolvedValue(reply(session))
  render(<Questions />)
  const visibility = await screen.findByRole('combobox',{ name:'공개 설정' })
  expect(visibility.textContent).toBe('비공개')
  expect(screen.queryByText(/운영자 검토 후 질문 제목/)).toBeNull()
  const category = screen.getByRole('combobox',{name:'분류'})
  expect(category.textContent).toBe('수업')
  if (choice === 'public') await chooseHomepageOption(category, '교재')
  expect(screen.getByLabelText('질문 내용').getAttribute('placeholder')).toBe('질문 내용')
  fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수업 일정'}})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'첫 수업은 언제인가요?'}})
  if (choice !== 'default') {
    await chooseHomepageOption(visibility, '공개')
    expect(visibility.getAttribute('aria-describedby')).toBe(screen.getByText(/운영자 검토 후 질문 제목/).id)
  }
  if (choice === 'back-to-private') {
    await chooseHomepageOption(visibility, '비공개')
    expect(screen.queryByText(/운영자 검토 후 질문 제목/)).toBeNull()
  }
  fireEvent.click(screen.getByRole('button',{ name:'질문 등록' }))
  await waitFor(() => expect(nav.replace).toHaveBeenCalledWith('/ask?view=mine'))
  const data = fetcher.mock.calls[1][1].body as FormData
  expect(data.has('visibility')).toBe(false)
  expect(data.getAll('public')).toEqual(choice === 'public' ? ['1'] : [])
  expect(data.get('category')).toBe(choice === 'public' ? '교재' : '수업')
  expect(visibility.textContent).toBe('비공개')
  expect(category.textContent).toBe('수업')
})

it('keeps the attachment local until submit, removes it and clears previews on reset', async () => {
  nav.search='view=write'
  fetcher.mockResolvedValueOnce(reply(session)).mockResolvedValueOnce(reply({},201)).mockResolvedValue(reply(session))
  const revoke = vi.fn()
  vi.stubGlobal('URL', class extends URL {
    static createObjectURL = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second')
    static revokeObjectURL = revoke
  })
  render(<Questions />)
  const picker = await screen.findByLabelText('사진 첨부') as HTMLInputElement
  const choose = (name: string) => fireEvent.change(picker, { target:{ files:[new File(['jpg'], name, {type:'image/jpeg'})] } })
  choose('연습지.jpg')
  expect(screen.getByText('연습지.jpg')).toBeTruthy()
  expect(screen.getByLabelText('사진 변경').parentElement?.querySelector('img')?.getAttribute('src')).toBe('blob:first')
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByRole('button',{name:'첨부 사진 삭제'}))
  expect(revoke).toHaveBeenCalledWith('blob:first')
  expect(screen.queryByText('연습지.jpg')).toBeNull()
  expect(document.activeElement).toBe(picker)
  choose('두 번째.jpg')
  fireEvent.change(screen.getByLabelText('제목'),{target:{value:'수업 관련'}})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'첫 수업은 언제인가요?'}})
  fireEvent.click(screen.getByRole('button',{name:'질문 등록'}))
  await waitFor(() => expect(revoke).toHaveBeenCalledWith('blob:second'))
  expect(screen.queryByText('두 번째.jpg')).toBeNull()
  expect(screen.getByLabelText('사진 첨부')).toBeTruthy()
})

it('flags rejected photos before upload and allows removing them without losing the draft', async () => {
  nav.search='view=write'
  fetcher.mockResolvedValue(reply(session))
  render(<Questions />)
  const picker = await screen.findByLabelText('사진 첨부')
  const submit = screen.getByRole('button',{name:'질문 등록'})
  fireEvent.change(screen.getByLabelText('질문 내용'),{target:{value:'기출 교재'}})
  for (const [type,size,reason] of [['text/plain',30,'JPG'],['image/png',3145729,'3MB']] as const) {
    fireEvent.change(picker,{target:{files:[new File([new Uint8Array(size)],'파일',{type})]}})
    expect(screen.getByRole('alert').textContent).toContain(reason)
    expect(submit.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button',{name:'첨부 사진 삭제'}))
    expect(screen.queryByRole('alert')).toBeNull()
    expect(submit.hasAttribute('disabled')).toBe(false)
    expect(screen.getByDisplayValue('기출 교재')).toBeTruthy()
  }
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it('offers logout with an isolated nonce when authentication is disabled', async () => {
  fetcher.mockResolvedValueOnce(reply({ login: false, logoutNonce: 'logout-only' }))
    .mockResolvedValueOnce(reply({}, 204)).mockResolvedValue(reply({ login: false }))
  render(<Questions />)
  fireEvent.click(await screen.findByRole('button', { name: '질문 게시판 로그아웃' }))
  await screen.findByText('질문 게시판에서 로그아웃했습니다.')
  expect(fetcher).toHaveBeenNthCalledWith(2, '/api/homepage/logout', expect.objectContaining({
    method:'POST', headers: { 'X-Homepage':'ask', 'X-Ask-Nonce':'logout-only' },
  }))
  expect(screen.queryByRole('button', { name: '질문 게시판 로그아웃' })).toBeNull()
  expect(screen.getByText('검토용 안내')).toBeTruthy()
  expect(screen.getByText(/문의처 설정 전/).getAttribute('href')).toContain('#contact')
})

it('withdraws consent for a pending question and removes the option after refresh', async () => {
  fetcher.mockResolvedValueOnce(reply({ ...session, canSubmit: false }))
    .mockResolvedValueOnce(reply({}, 204))
    .mockResolvedValue(reply({ ...session, rows: [{ ...row, requested_public: false }] }))
  render(<Questions />)
  fireEvent.click(await screen.findByText('관계사 구분'))
  fireEvent.click(screen.getByText('공개 동의 철회'))
  fireEvent.click(screen.getByText('취소'))
  expect(fetcher).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('공개 동의 철회'))
  expect(screen.getByText(/공개 동의를 철회할까요/)).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name:'공개 동의 철회'}))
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
    fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }))
  }
  fireEvent.click(await screen.findByText('101번째 질문'))
  fireEvent.click(screen.getByRole('button', { name: '질문 삭제' }))
  expect(fetcher).toHaveBeenCalledTimes(6)
  fireEvent.click(screen.getByRole('button', { name: '삭제' }))
  await screen.findByText('81번째 질문')
  expect(fetcher).toHaveBeenCalledWith(api+'/101', expect.objectContaining({
    method:'DELETE', headers: { 'X-Homepage':'ask', 'X-Ask-Nonce':'first' },
  }))
  fireEvent.click(screen.getByRole('button', { name: '이전 페이지' }))
  await screen.findByText('61번째 질문')
})

it('resets cursor history when another tab switches to a different account', async () => {
  fetcher.mockResolvedValueOnce(reply({ ...session, nextCursor:'a+b' }))
    .mockResolvedValueOnce(reply({ ...session, rows:[{...row,title:'두 번째 페이지'}] }))
    .mockResolvedValueOnce(reply({ ...session, nonce:'other', rows:[] }))
    .mockResolvedValue(reply({ ...session, nonce:'other', rows:[{...row,title:'다른 계정 질문'}] }))
  render(<Questions />)
  fireEvent.click(await screen.findByRole('button', { name: '다음 페이지' }))
  await screen.findByText('두 번째 페이지')
  expect(fetcher.mock.calls[1][0]).toBe(api+'?cursor=a%2Bb')
  fireEvent(document,new Event('visibilitychange'))
  await screen.findByText('다른 계정 질문')
  expect(fetcher.mock.calls.at(-1)?.[0]).toBe(api)
  expect(screen.queryByRole('button', { name: '이전 페이지' })).toBeNull()
  expect(screen.queryByText('두 번째 페이지')).toBeNull()
})

it('separates questions from replies and keeps icon-only actions named', async () => {
  fetcher.mockResolvedValue(reply({ ...session, rows: [{ ...row, answer:'뒤에 완전한 절이 오는지 확인해 보세요.' }], nextCursor:'next' }))
  render(<Questions />)
  fireEvent.click(await screen.findByText('관계사 구분'))
  expect(screen.getByRole('group', { name:'질문' }).textContent).toContain('내용')
  expect(screen.getByRole('group', { name:'답변' }).textContent).toContain('뒤에 완전한 절')
  expect(screen.queryByText('선생님 답변')).toBeNull()
  for (const name of ['이전 페이지', '다음 페이지', '질문 삭제', '질문 게시판 로그아웃']) {
    const button = screen.getByRole('button', { name })
    expect(button.textContent?.trim()).toBe('')
    expect(button.querySelector('svg')).toBeTruthy()
  }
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

it('keeps the question draft when leaving is cancelled and warns on reload', async () => {
  nav.search = 'view=write'
  fetcher.mockResolvedValue(reply(session))
  vi.stubGlobal('confirm', vi.fn(() => false))
  render(<Questions canonical />)
  const title = await screen.findByLabelText('제목')
  fireEvent.change(title, {target: {value:'작성 중인 질문'}})
  const link = screen.getByRole('link', {name:'내 질문'})
  expect(link.getAttribute('href')).toBe('/ask/mine')
  expect(fireEvent.click(link)).toBe(false)
  expect(window.confirm).toHaveBeenCalledTimes(1)
  expect(window.dispatchEvent(new Event('beforeunload', {cancelable:true}))).toBe(false)
  expect(screen.getByDisplayValue('작성 중인 질문')).toBeTruthy()
  fireEvent.change(title, {target: {value:''}})
  expect(window.dispatchEvent(new Event('beforeunload', {cancelable:true}))).toBe(true)
})
