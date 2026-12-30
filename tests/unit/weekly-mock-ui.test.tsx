// @vitest-environment jsdom
import { it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import Materials from '@/components/materials/weekly-materials'

const upload = vi.hoisted(() => vi.fn(async () => ({ error: null })))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ storage: { from: () => ({ uploadToSignedUrl: upload }) } }),
}))
afterEach(() => {
  cleanup()
  upload.mockClear()
  vi.unstubAllGlobals()
})

it('requires a course and explicit confirmation before registering a ZIP', async () => {
  const preview = {
    number: 1,
    form: 'A',
    title: '하프 테스트',
    total: 3,
    units: 1,
    paper: 'paper.pdf',
    commentary: 'key.pdf',
    warnings: [],
    items: [
      {
        seat: 1,
        original: 21,
        answer: 1,
        points: 3,
        stem: 'Test',
        choices: ['a'],
        unit: '1',
        explanation: 'Note',
      },
    ],
  }
  const http = vi.fn()
  for (const data of [
    { materials: [] },
    { key: 'key', path: 'private', token: 'test' },
    { preview, sha256: 'test' },
    { material: { id: 'id', course: 'S1', paper_no: 1, form: 'A', item_count: 1 } },
  ]) {
    http.mockResolvedValueOnce({ ok: true, json: async () => data })
  }
  vi.stubGlobal('fetch', http)
  render(<Materials />)
  await screen.findByText('저장된 자료가 없습니다.')
  fireEvent.change(screen.getByLabelText(/EX2 ZIP 선택/), {
    target: { files: [new File(['zip'], 'half.zip')] },
  })
  const save = (await screen.findByRole('button', { name: '자료함에 등록' })) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  expect(upload).toHaveBeenCalledOnce()
  fireEvent.change(screen.getByLabelText('과정 및 시즌'), { target: { value: 'S1' } })
  expect(save.disabled).toBe(true)
  fireEvent.click(screen.getByRole('checkbox'))
  expect(save.disabled).toBe(false)
  expect(http).toHaveBeenCalledTimes(3)
  fireEvent.click(save)
  await screen.findByText(/교사 자료함에 등록했습니다/)
  expect(JSON.parse(http.mock.calls[3][1].body)).toEqual({
    op: 'confirm',
    key: 'key',
    course: 'S1',
    sha256: 'test',
    approved: true,
  })
})
it('retries the real library, filters by form and only previews the selection', async () => {
  const materials = ['A', 'B'].map((form) => ({
    id: form, form, title: '하프', course: '시즌 1', paper_no: 1, item_count: 12,
  }))
  const preview = {
    title: '선택한 B형', number: 1, form: 'B', total: 28, units: 1,
    paper: 'paper.pdf', commentary: 'key.pdf', warnings: [], items: [],
  }
  const http = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: '목록 오류' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ materials, unfinished: [] }))
    .mockResolvedValueOnce(Response.json({ preview }))
  vi.stubGlobal('fetch', http)
  render(<Materials />)
  fireEvent.click(await screen.findByText('목록 다시 불러오기'))
  fireEvent.change(await screen.findByLabelText('자료 검색'), { target: { value: '1회 b형' } })
  expect(screen.queryByText(/1회 A형/)).toBeNull()
  const errors = vi.spyOn(console, 'error')
  try {
    fireEvent.click(screen.getByText(/1회 B형/))
    await screen.findByRole('heading', { name: '선택한 B형' })
    expect(errors.mock.calls.flat().join(' ')).not.toContain('same key')
  } finally {
    errors.mockRestore()
  }
  expect(http.mock.calls.map(([url]) => url)).toEqual([
    '/api/weekly-mocks', '/api/weekly-mocks', '/api/weekly-mocks?id=B',
  ])
  expect(http.mock.calls.every(([, options]) => !options.method || options.method === 'GET')).toBe(true)
})
it('previews a mixed batch, replaces one invalid ZIP and retries only a failed confirmation', async () => {
  const http = vi.fn()
  function respond(data: object, status = 200) {
    http.mockResolvedValueOnce({ ok: status === 200, status, json: async () => data })
  }
  const file = (name: string) => new File(['zip'], name + '.zip')
  const preview = (number: number) => ({
    preview: {
      title: 'Exam ' + number,
      number,
      form: 'A',
      items: [],
      warnings: [],
      units: 1,
      total: 28,
      fingerprint: 'fp' + number,
    },
    sha256: 'sha' + number,
  })
  const staged = (key: string) => respond({ key, path: key, token: 't' })
  respond({ materials: [] })
  staged('one')
  respond(preview(1))
  staged('bad')
  respond({ error: '파일 형식 오류' }, 422)
  staged('three')
  respond({ error: '일시 장애' }, 503)
  vi.stubGlobal('fetch', http)
  render(<Materials />)
  await screen.findByText('저장된 자료가 없습니다.')
  fireEvent.change(screen.getByLabelText(/EX2 ZIP 선택/), {
    target: { files: [file('one'), file('bad'), file('three')] },
  })
  const check = await screen.findByText('검사 실패 1건 재시도')
  await waitFor(() => expect(check.hasAttribute('disabled')).toBe(false))
  respond(preview(3))
  fireEvent.click(check)
  await screen.findByText('Exam 3')
  expect(upload).toHaveBeenCalledTimes(3)
  staged('two')
  respond(preview(2))
  respond({ updated: 1 })
  fireEvent.change(screen.getByLabelText('bad.zip 수정 ZIP 선택'), { target: { files: [file('two')] } })
  await screen.findByText('Exam 2')
  fireEvent.change(screen.getByLabelText('과정 및 시즌'), { target: { value: 'S1' } })
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByText('다음 미검토 자료'))
  fireEvent.click(screen.getByRole('checkbox'))
  const saved = (id: string) =>
    respond({ material: { id, title: 'Exam', course: 'S1', item_count: 12, paper_no: Number(id), form: 'A' } })
  saved('2')
  respond({ error: '저장 장애' }, 503)
  fireEvent.click(screen.getByText('선택한 2건 등록'))
  const retry = await screen.findByText('저장 실패 1건 재시도')
  fireEvent.change(screen.getByLabelText('과정 및 시즌'), { target: { value: 'S2' } })
  saved('3')
  fireEvent.click(retry)
  await waitFor(() => expect(screen.queryByText('저장 실패 1건 재시도')).toBeNull())
  const calls = http.mock.calls.slice(1).map((c) => JSON.parse(c[1].body))
  expect(calls.filter((c) => c.op === 'confirm').map((c) => [c.key, c.course])).toEqual([
    ['two', 'S1'],
    ['three', 'S1'],
    ['three', 'S1'],
  ])
  expect(calls.filter((c) => c.op === 'preview').map((c) => c.key)).toEqual([
    'one',
    'bad',
    'three',
    'three',
    'two',
  ])
  expect(upload).toHaveBeenCalledTimes(4)
}, 20000)
it('restores an unfinished review without reuploading or approving it', async () => {
  const job = { filename: 'paused.zip', id: 'paused', stage: 'confirm', course: 'S1', expires_at: '2027-01-01' }
  const http = vi.fn()
  for (const data of [
    { materials: [], unfinished: [job] },
    {
      preview: { title: 'Restored', number: 2, form: 'A', items: [], warnings: [], total: 28 },
      sha256: 'verified',
    },
    { updated: 1 },
    { materials: [], unfinished: [job] },
  ])
    http.mockResolvedValueOnce({ ok: true, json: async () => data })
  vi.stubGlobal('fetch', http)
  render(<Materials />)
  fireEvent.click(await screen.findByText('이어서 검토'))
  await screen.findByText('Restored')
  expect(upload).not.toHaveBeenCalled()
  expect(JSON.parse(http.mock.calls[1][1].body)).toEqual({ op: 'preview', key: 'paused' })
  expect((screen.getByLabelText('과정 및 시즌') as HTMLInputElement).value).toBe('S1')
  expect((screen.getByRole('checkbox') as HTMLInputElement).checked).toBe(false)
  fireEvent.click(screen.getByText('나중에 계속하기'))
  await screen.findByText('이어서 검토')
  expect(JSON.parse(http.mock.calls[2][1].body)).toEqual({ op: 'pause', keys: ['paused'], course: 'S1' })
})

it('filters review seats and only requests private artwork on demand', async () => {
  const { MockReview } = await import('@/components/materials/mock-review')
  const base = {
    original: 21, answer: 1, points: 3, type: 'listening', stem: 'Question', passage: '',
    choices: ['① A', '② B'], unit: '1', explanation: 'A\u2003B',
  }
  const preview = {
    title: 'Review', number: 1, form: '', paper: '', commentary: '', fingerprint: '', externalId: null,
    revision: 2, answersMatched: true, warnings: [], units: 2, total: 5,
    items: [
      { ...base, seat: 1, answerOnly: true, response: 'Man', figures: ['q/a.svg'] },
      { ...base, seat: 2, points: 2, unit: '2-3', type: 'reading' },
    ],
  }
  const http = vi.fn().mockResolvedValueOnce(Response.json({ error: '원본 확인 필요' }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ figures: { 'q/a.svg': 'PHN2Zy8+' } }))
  vi.stubGlobal('fetch', http)
  const { container } = render(<MockReview preview={preview} source="id=test" />)
  expect(screen.getByText(/판본 r02 · 정답표 2문항 일치/)).toBeTruthy()
  expect(screen.getByText('2-3번 공통 해설')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: '정답만 1' }))
  expect(container.querySelectorAll('details')).toHaveLength(1)
  fireEvent.click(screen.getByText('1번'))
  expect(screen.getByText('정답만 수록')).toBeTruthy()
  expect(screen.getByText('Man:')).toBeTruthy()
  expect(screen.getByText('A B').textContent).toBe('A B')
  expect(preview.items[0].explanation).toBe('A\u2003B')
  expect(http).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('원본 그림 불러오기'))
  await screen.findByText('원본 확인 필요')
  fireEvent.click(screen.getByText('원본 그림 불러오기'))
  const image = await screen.findByAltText('1번 그림 1')
  expect(image.getAttribute('src')).toBe('data:image/svg+xml;base64,PHN2Zy8+')
  fireEvent.click(screen.getByText('그림 확대'))
  expect(screen.getByText('원래 크기')).toBeTruthy()
  expect(http).toHaveBeenCalledWith('/api/weekly-mocks?figures=1&id=test', { cache: 'no-store' })
})
