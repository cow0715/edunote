// @vitest-environment jsdom
import { webcrypto } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { CourseBoard } from '@/components/course/course-board'

const fetchBoard = vi.fn<typeof fetch>()
const notice = {
  id: 'winter', section: 'notice', title: '강의실 변경', text: '3층', pinned: true,
  category: '', date: '2026-12-15', link: '', file: null, images: [],
}
const material = {
  ...notice, id: 'wk-1', section: 'resource', title: '복습 문장', pinned: false,
  link:'https://example.org/one',extraLinks:['https://example.org/two'],extraFiles:[{name:'듣기.mp3',type:'mp3'}],
  file: { name: '복습.pdf', type: 'pdf' }, images: [{ asset: 'image-0', alt: '학습 순서' }],
}
const reply = (title = notice.title) => Response.json({ posts: [{ ...notice, title }, material] })
const privateRead = expect.objectContaining({ cache: 'no-store', referrerPolicy: 'no-referrer' })

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('crypto',webcrypto)
  vi.stubGlobal('fetch', fetchBoard.mockReset())
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it.each([
  { guardianToken: undefined, base: '/api/share/board' },
  { guardianToken: 'child', base: '/api/share/child/board' },
])('rechecks $base and its attachments before serving resources', async ({ guardianToken, base }) => {
  fetchBoard.mockImplementation(async () => reply())
  const go=vi.fn()
  const view=render(<CourseBoard guardianToken={guardianToken} onResources={go}/>)
  await screen.findByText(notice.title)
  expect(fetchBoard).toHaveBeenCalledWith(base, privateRead)
  expect(screen.queryByRole('link', {name:'공개 학습 자료'})).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '자료실' }))
  expect(go).toHaveBeenCalledOnce()
  view.rerender(<CourseBoard guardianToken={guardianToken} resources onBack={()=>{}}/>)
  expect(screen.queryByRole('dialog')).toBeNull()
  const modal = within(await screen.findByRole('main'))
  const download = await modal.findByRole('button', { name: '복습.pdf 내려받기' })
  expect(fetchBoard).toHaveBeenCalledTimes(2)
  expect(within(download).getByText('PDF')).toBeTruthy()
  expect(modal.queryByText(notice.title)).toBeNull()
  const extra = modal.queryByRole('link', {name:'공개 학습 자료'})
  if (guardianToken === undefined) {
    expect(extra?.getAttribute('href')).toBe('https://chujihye.com/#resources')
    expect(extra?.getAttribute('rel')).toContain('noreferrer')
    expect(extra?.getAttribute('referrerpolicy')).toBe('no-referrer')
    expect(extra?.getAttribute('target')).toBeNull()
  } else {
    expect(extra).toBeNull()
  }
  expect(modal.queryByRole('link', {name:'홈페이지 질문 내역'})).toBeNull()
  fireEvent.click(modal.getByText(material.title))
  expect(modal.getByRole('link',{name:'링크 열기 2'}).getAttribute('href')).toBe('https://example.org/two')
  expect(modal.getByRole('button',{name:'듣기.mp3 내려받기'})).toBeTruthy()
  expect((modal.getByAltText('학습 순서') as HTMLImageElement).src).toBe(location.origin + base + '/wk-1/image-0')
  fetchBoard.mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json({ posts: [] }))
  fireEvent.click(download)
  await modal.findByText(/등록된 자료가 없어요|게시물이 변경됐어요/)
  expect(fetchBoard).toHaveBeenCalledWith(base + '/wk-1/file', privateRead)
  expect(fetchBoard).toHaveBeenLastCalledWith(base, privateRead)
  expect(modal.queryByText(material.title)).toBeNull()
})

it('discards the previous child’s private posts and ignores a late response after switching children', async () => {
  const late = Promise.withResolvers<Response>()
  fetchBoard.mockResolvedValueOnce(reply('첫째 공지')).mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(reply('둘째 공지'))
  const view = render(<CourseBoard guardianToken="first" />)
  await screen.findByText('첫째 공지')
  fireEvent(window, new Event('focus'))
  const signal = fetchBoard.mock.calls[1][1]?.signal
  view.rerender(<CourseBoard guardianToken="second" />)
  expect(signal?.aborted).toBe(true)
  expect(screen.queryByText('첫째 공지')).toBeNull()
  await screen.findByText('둘째 공지')
  await act(async () => { late.resolve(reply('이전 응답')) })
  expect(screen.queryByText('이전 응답')).toBeNull()
  expect(screen.getByText('둘째 공지')).toBeTruthy()
})

it('clears private data while hidden or offline and revalidates the session on return', async () => {
  fetchBoard.mockResolvedValueOnce(reply()).mockResolvedValueOnce(reply('변경 공지'))
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
  render(<CourseBoard />)
  await screen.findByText(notice.title)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  fireEvent(document, new Event('visibilitychange'))
  expect(screen.queryByText(notice.title)).toBeNull()
  hidden.mockReturnValue(false)
  fireEvent(document, new Event('visibilitychange'))
  await screen.findByText('변경 공지')
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  fireEvent(window, new Event('offline'))
  expect(screen.queryByText('변경 공지')).toBeNull()
  online.mockReturnValue(true)
  fireEvent(window, new Event('online'))
  await screen.findByRole('button', { name: '다시 로그인하기' })
  expect(screen.queryByText('변경 공지')).toBeNull()
})

it('retries a temporary failure and removes stale content on history navigation', async () => {
  fetchBoard.mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(reply())
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
  render(<CourseBoard />)
  fireEvent.click(await screen.findByRole('button', { name: '다시 시도' }))
  await screen.findByText(notice.title)
  fireEvent(window, new Event('popstate'))
  await screen.findByText('현재 수강 중인 반을 확인해 주세요.')
  expect(screen.queryByText(notice.title)).toBeNull()
})


it('shows the first two notices, opens an unread mandatory notice once and scopes read marks to the reader', async()=>{
  const mandatory={...notice,category:'필독'}
  const other={...notice,id:'late',title:'강의 자료 복습 안내'}
  const last={...notice,id:'third',title:'결석 안내'}
  fetchBoard.mockImplementation(async()=>Response.json({posts:[mandatory,other,last]}))
  const view=render(<CourseBoard readerKey="student" allowAuto/>)
  await screen.findByText(other.title)
  expect(screen.queryByText(last.title)).toBeNull()
  const dialog=within(await screen.findByRole('dialog',undefined,{timeout:2500}))
  await dialog.findByText('3층')
  fireEvent.click(dialog.getByRole('button',{name:'닫기'}))
  expect(screen.getAllByText('읽지 않음')).toHaveLength(1)
  const stored=JSON.stringify(localStorage)
  for(const text of [notice.title,notice.text,notice.id,'student']) expect(stored).not.toContain(text)
  view.unmount()
  const next=render(<CourseBoard readerKey="student" allowAuto/>)
  await screen.findByText(other.title)
  expect(screen.getAllByText('읽지 않음')).toHaveLength(1)
  next.rerender(<CourseBoard readerKey="guardian" guardianToken="parent"/>)
  await screen.findByText(other.title)
  expect(screen.getAllByText('읽지 않음')).toHaveLength(2)
  fireEvent.click(screen.getByRole('button',{name:'공지사항 전체 보기'}))
  await within(await screen.findByRole('dialog')).findByText(last.title)
})

it('waits for manual image retry when the first tablet resource has a broken attachment',async()=>{
  vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()}))
  fetchBoard.mockImplementation(async()=>reply())
  render(<CourseBoard resources onBack={()=>{}}/>)
  fireEvent.error(await screen.findByAltText('학습 순서'))
  const retry=await screen.findByRole('button',{name:'이미지 다시 불러오기'})
  expect(screen.queryByAltText('학습 순서')).toBeNull()
  expect(fetchBoard).toHaveBeenCalledTimes(2)
  fireEvent.click(retry)
  expect(await screen.findByAltText('학습 순서')).toBeTruthy()
  expect(fetchBoard).toHaveBeenCalledTimes(3)
})

it.each([undefined,'child'])('opens a homepage link only from the authorized feed for %s',async guardianToken=>{
  fetchBoard.mockImplementation(async()=>reply())
  history.replaceState(null,'','#board=wk-1')
  render(<CourseBoard guardianToken={guardianToken}/>)
  const dialog=await screen.findByRole('dialog')
  expect(within(dialog).getByText(material.title)).toBeTruthy()
  expect(location.hash).toBe('')
})
it('does not show a restricted attachment to a different family',async()=>{
  fetchBoard.mockImplementation(async()=>Response.json({posts:[]}))
  history.replaceState(null,'','#board=wk-1')
  render(<CourseBoard guardianToken="other"/>)
  await screen.findByText(/현재 계정에 공개된 글이 아니거나/)
  expect(screen.queryByText(material.title)).toBeNull()
})
