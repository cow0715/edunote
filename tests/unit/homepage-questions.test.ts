import { createHash } from 'node:crypto'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { askCookie, issueAskSession, unlinkAskAccount } from '@/app/api/homepage/ask-session'
import { GET, POST } from '@/app/api/homepage/questions/route'
import { POST as withdraw } from '@/app/api/homepage/questions/[id]/withdraw/route'
import { DELETE as erase } from '@/app/api/homepage/questions/[id]/route'
import { POST as logout } from '@/app/api/homepage/logout/route'

const changeState = vi.hoisted(() => vi.fn())
vi.mock('@/lib/services/question-state', () => ({ changeQuestionState: changeState }))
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
    is: vi.fn().mockReturnThis(), gt: vi.fn().mockReturnThis(), or: vi.fn().mockReturnThis(),
    gte: vi.fn().mockResolvedValue({ count: 0 }), limit: vi.fn().mockResolvedValue({ data: [] }),
    insert: vi.fn().mockResolvedValue({}),
  }
  const from = vi.fn((name: string) => {
    if (name === 'homepage_ask_session') return session
    if (name === 'homepage_question') return questions
    throw new Error('Unexpected table: ' + name)
  })
  const rpc = vi.fn().mockResolvedValue({ data:true })
  service.mockReturnValue({ from, rpc, storage: { from: () => ({}) } })
  return { session, questions, from, rpc }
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
  expect(await (await get('')).json()).toEqual({ login: false })
  expect(await (await get()).json()).toEqual({login:false,logoutNonce:hash('homepage-ask-write:'+token)})
  expect((await POST(request('', question()))).status).toBe(503)
  await expect(issueAskSession('123')).rejects.toThrow()
  expect(service).not.toHaveBeenCalled()
})
it('never uses an existing student session to access questions', async () => {
  const course = 'edunote_course=teacher'
  expect(await (await get(course)).json()).toEqual({ login: true, canSubmit:true })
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
  expect(await (await get()).json()).toEqual({ login: true, canSubmit:true })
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
  expect(data).toEqual({ rows: [], nextCursor:null, nonce: expect.any(String), canSubmit: false })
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
  const { rpc } = dbMock()
  const { nonce } = await (await get()).json()
  expect((await POST(request(nonce, question(fields)))).status).toBe(201)
  expect(rpc).toHaveBeenCalledWith('homepage_submit_question',{
    p_token_hash:hash(token), p_owner:owner, p_category:'학습', p_title:'질문',
    p_body:'공부 방법', p_photo:null, p_public:consent,
  })
})
it('allows logout during a shutdown and removes only the ask session', async () => {
  const { session } = dbMock()
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'false')
  const { logoutNonce } = await (await get()).json()
  const response = await logout(request(logoutNonce))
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

const id = 'fedcba98-1234-4321-aaaa-0123456789ab'
const context={params:Promise.resolve({id})}

it('paginates ties at microsecond precision and scopes every read to a live owner', async () => {
  const {questions}=dbMock()
  const date='2026-12-14T11:32:01.123456+00:00'
  const data=Array.from({length:21},()=>({id,created_at:date}))
  questions.limit.mockResolvedValueOnce({data})
  const result=await (await get()).json()
  expect(result.rows).toHaveLength(20)
  const next=await GET(new NextRequest(url+'?cursor='+result.nextCursor,{headers:{cookie}}))
  expect((await next.json()).nextCursor).toBeNull()
  expect(questions.or).toHaveBeenCalledWith(`created_at.lt.${date},and(created_at.eq.${date},id.lt.${id})`)
  expect(questions.eq).toHaveBeenCalledTimes(2)
  expect(questions.eq).toHaveBeenLastCalledWith('owner_key',owner)
  expect(questions.is).toHaveBeenLastCalledWith('deleted_at',null)
  expect(questions.gt).toHaveBeenLastCalledWith('expires_at',expect.any(String))
  expect((await GET(new NextRequest(url+'?cursor=invalid',{headers:{cookie}}))).status).toBe(400)
  expect(questions.or).toHaveBeenCalledOnce()
})

it.each([['withdraw',withdraw,204],['delete',erase,202]] as const)(
  'keeps %s available to the owner during an intake pause', async (operation, handler, status) => {
    const {rpc}=dbMock()
    changeState.mockReset().mockResolvedValue(true)
    vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED','false')
    const {nonce}=await (await get()).json()
    expect((await handler(request('stale'),context)).status).toBe(403)
    expect((await handler(request(nonce,undefined,''),context)).status).toBe(401)
    const crossSite=request(nonce)
    crossSite.headers.set('origin','https://elsewhere.com')
    expect((await handler(crossSite,context)).status).toBe(403)
    expect(rpc).not.toHaveBeenCalled()
    expect(changeState).not.toHaveBeenCalled()
    expect((await handler(request(nonce),context)).status).toBe(status)
    expect(changeState).toHaveBeenCalledWith(id,{action:operation,owner})
    changeState.mockResolvedValueOnce(false)
    expect((await handler(request(nonce),context)).status).toBe(404)
    vi.stubEnv('HOMEPAGE_ASK_ENABLED','false')
    expect((await handler(request(nonce),context)).status).toBe(503)
  }
)

it('revokes only the hashed homepage identity when Share signals unlink during shutdown',async()=>{
  const {rpc,from}=dbMock()
  vi.stubEnv('HOMEPAGE_ASK_ENABLED','false')
  await expect(unlinkAskAccount('')).rejects.toThrow()
  expect(rpc).not.toHaveBeenCalled()
  await unlinkAskAccount('123')
  expect(rpc).toHaveBeenCalledWith('homepage_unlink_ask',{p_owner:owner})
  expect(from).not.toHaveBeenCalled()
})

it('does not accept an upload under a session revoked before the insert',async()=>{
  const {rpc}=dbMock()
  rpc.mockResolvedValueOnce({data:false})
  const {nonce}=await (await get()).json()
  expect((await POST(request(nonce,question()))).status).toBe(401)
})

it('requires a contact and HTTPS policy for production login',async()=>{
  vi.stubEnv('NODE_ENV','production')
  vi.stubEnv('HOMEPAGE_PRIVACY_CONTACT','')
  vi.stubEnv('HOMEPAGE_PRIVACY_URL','https://example.com/privacy')
  expect(await (await get('')).json()).toEqual({login:false})
  vi.stubEnv('HOMEPAGE_PRIVACY_CONTACT','privacy@example.com')
  vi.stubEnv('HOMEPAGE_PRIVACY_URL','http://example.com/privacy')
  expect(await (await get('')).json()).toEqual({login:false})
  vi.stubEnv('HOMEPAGE_PRIVACY_URL','https://example.com/privacy')
  expect(await (await get('')).json()).toEqual({login:true,canSubmit:true})
})
