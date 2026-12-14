import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { askCookie, issueAskSession } from '@/app/api/homepage/ask-session'
import { GET, POST } from '@/app/api/homepage/questions/route'
import { POST as logout } from '@/app/api/homepage/logout/route'

const service = vi.hoisted(() => vi.fn())
const jar = vi.hoisted(() => ({ get: vi.fn(), set: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: async () => jar }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: service }))

const origin = 'https://example.com'
const url = origin + '/api/homepage/questions'
const hash = (value: string) => createHash('sha256').update(value).digest('hex')
const owner = hash('homepage-question:123')
const token = 'A'.repeat(43)
const cookie = askCookie + '=' + token + '; edunote_course=other'
const get = (value = cookie) => GET(new NextRequest(url, { headers: { cookie: value } }))
function request(nonce: string, body?: FormData, value = cookie) {
  return new NextRequest(body ? url : origin + '/api/homepage/logout', {
    method: 'POST', headers: { origin, cookie: value, 'x-homepage': 'ask', 'x-ask-nonce': nonce }, body,
  })
}
function question(consent: string[] = []) {
  const form = new FormData()
  form.set('title', '질문')
  form.set('category', '학습')
  form.set('body', '공부 방법')
  form.set('owner_key', 'bad')
  form.set('published', 'yes')
  for (const value of consent) form.append('public', value)
  return form
}
function dbMock() {
  const session = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), gt: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data: { owner_key: owner } }),
    delete: vi.fn().mockReturnThis(), lte: vi.fn().mockResolvedValue({}),
    insert: vi.fn().mockResolvedValue({}),
  }
  const questions = {
    select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(),
    gte: vi.fn().mockResolvedValue({ count: 0 }), limit: vi.fn().mockResolvedValue({ data: [] }),
    insert: vi.fn().mockResolvedValue({}),
  }
  const from = vi.fn((name: string) => {
    if (name === 'homepage_ask_session') return session
    if (name === 'homepage_question') return questions
    throw new Error('Unexpected table: ' + name)
  })
  service.mockReturnValue({ from, storage: { from: () => ({}) } })
  return { session, questions, from }
}

beforeEach(() => {
  for (const name of ['COURSE_KAKAO_REST_KEY', 'COURSE_KAKAO_REDIRECT_URI', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_URL']) {
    vi.stubEnv(name, 'test')
  }
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'true')
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED', 'true')
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

it('keeps login and writes closed by default even with course credentials', async () => {
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', undefined)
  expect(await (await get()).json()).toEqual({ login: false })
  expect((await POST(request('', question()))).status).toBe(503)
  await expect(issueAskSession('123')).rejects.toThrow()
  expect(service).not.toHaveBeenCalled()
})
it('never uses an existing student session to access questions', async () => {
  const course = 'edunote_course=teacher'
  expect(await (await get(course)).json()).toEqual({ login: true })
  expect((await POST(request('bad', question(), course))).status).toBe(401)
  expect(service).not.toHaveBeenCalled()
})
it('rejects cross-site mutations before authentication', async () => {
  for (const route of [POST, logout]) {
    const req = request('test')
    req.headers.set('origin', 'https://elsewhere.com')
    expect((await route(req)).status).toBe(403)
  }
  expect(service).not.toHaveBeenCalled()
})
it('stores a token hash and the existing owner digest, rotating only the ask cookie', async () => {
  const { session, from } = dbMock()
  jar.get.mockReturnValue({ value: token })
  await issueAskSession('123')
  expect(jar.get).toHaveBeenCalledWith(askCookie)
  expect(session.eq).toHaveBeenCalledWith('token_hash', hash(token))
  expect(jar.set).toHaveBeenCalledWith(askCookie, expect.stringMatching(/^[\w-]{43}$/), expect.objectContaining({
    httpOnly: true, path: '/', maxAge: 86400, sameSite: 'lax',
  }))
  const next = jar.set.mock.calls[0][1]
  expect(next).not.toBe(token)
  expect(session.insert).toHaveBeenCalledWith({ token_hash: hash(next), owner_key: owner })
  expect(from.mock.calls.every(([name]) => name === 'homepage_ask_session')).toBe(true)
})
it('does not issue a cookie on invalid identity or failed storage', async () => {
  const { session } = dbMock()
  await expect(issueAskSession('')).rejects.toThrow()
  session.insert.mockResolvedValue({ error: new Error('DB') })
  await expect(issueAskSession('123')).rejects.toThrow()
  expect(jar.set).not.toHaveBeenCalled()
})
it('distinguishes expiry from a session store error', async () => {
  const { session, questions } = dbMock()
  session.maybeSingle.mockResolvedValue({ data: null })
  expect(await (await get()).json()).toEqual({ login: true })
  expect(session.gt).toHaveBeenCalledWith('expires_at', expect.any(String))
  expect((await POST(request('nonce', question()))).status).toBe(401)
  session.maybeSingle.mockResolvedValue({ error: new Error('DB') })
  expect((await get()).status).toBe(503)
  expect((await POST(request('nonce', question()))).status).toBe(503)
  expect(questions.select).not.toHaveBeenCalled()
})
it('allows reading during an intake pause without leaking session credentials', async () => {
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED', undefined)
  const { questions } = dbMock()
  const response = await get()
  const data = await response.json()
  expect(response.headers.get('cache-control')).toContain('no-store')
  expect(questions.eq).toHaveBeenCalledWith('owner_key', owner)
  expect(data).toEqual({ rows: [], nonce: expect.any(String), canSubmit: false })
  expect([token, hash(token), owner]).not.toContain(data.nonce)
  expect((await POST(request(data.nonce, question()))).status).toBe(503)
  expect(questions.insert).not.toHaveBeenCalled()
})
it('blocks a previous tab from writing or logging out a different session', async () => {
  const { questions, session } = dbMock()
  const { nonce } = await (await get(askCookie + '=' + 'B'.repeat(43))).json()
  expect((await POST(request(nonce, question()))).status).toBe(403)
  expect((await logout(request(nonce))).status).toBe(403)
  expect(questions.insert).not.toHaveBeenCalled()
  expect(session.delete).not.toHaveBeenCalled()
})
it.each([
  { fields: [], consent: false }, { fields: ['false'], consent: false },
  { fields: ['1', '1'], consent: false }, { fields: ['1'], consent: true },
])('derives ownership and treats public=$fields as consent=$consent', async ({ fields, consent }) => {
  const { questions } = dbMock()
  const { nonce } = await (await get()).json()
  expect((await POST(request(nonce, question(fields)))).status).toBe(201)
  expect(questions.insert).toHaveBeenCalledWith({
    owner_key: owner, category: '학습', title: '질문', body: '공부 방법', photo: null, requested_public: consent,
    ...(consent && { public_consent_at: expect.any(String), public_consent_version: 'ask-v1' }),
  })
})
it('allows logout during a shutdown and removes only the ask session', async () => {
  const { session } = dbMock()
  const { nonce } = await (await get()).json()
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'false')
  const response = await logout(request(nonce))
  expect(response.status).toBe(204)
  expect(response.cookies.getAll().map(c => c.name)).toEqual([askCookie])
  expect(session.delete).toHaveBeenCalledOnce()
  expect(session.eq).toHaveBeenLastCalledWith('token_hash', hash(token))
})
it('clears an expired cookie without requiring a nonce', async () => {
  const { session } = dbMock()
  session.maybeSingle.mockResolvedValue({ data: null })
  const response = await logout(request(''))
  expect(response.status).toBe(204)
  expect(response.cookies.get(askCookie)?.value).toBe('')
})
