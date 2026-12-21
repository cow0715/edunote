import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET, POST } from '@/app/api/webhooks/kakao-unlink/route'
import { GET as retry } from '@/app/api/cron/kakao-unlink/route'
import { proxy } from '@/proxy'

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  create: vi.fn(),
  getUser: vi.fn(),
  fetch: vi.fn(),
  jobs: [] as Array<() => unknown>,
}))
vi.mock('server-only', () => ({}))
vi.mock('next/server', async importOriginal => ({
  ...await importOriginal<typeof import('next/server')>(),
  after: (callback: () => unknown) => { mocks.jobs.push(callback) },
}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.create }))
vi.mock('@supabase/ssr', () => ({ createServerClient: () => ({ auth: { getUser: mocks.getUser } }) }))

const hook = 'https://example.test/api/webhooks/kakao-unlink'
const cron = 'https://example.test/api/cron/kakao-unlink'
const app = '1234567'
const user = '8462035190'
const admin = 'a'.repeat(32)
const authorization = 'KakaoAK ' + admin
const cronSecret = 'test-cron-credential'
const fields = 'app_id=' + app + '&user_id=' + user + '&referrer_type=UNLINK_FROM_APPS'
const job = 'a1bcdef0-1234-4abc-8765-a123456789ab'

function form(body = fields, query = '', type = 'application/x-www-form-urlencoded; charset=UTF-8') {
  return new Request(hook + query, { method: 'POST', headers: { authorization, 'content-type': type }, body })
}

function expectNoWork() {
  expect(mocks.create).not.toHaveBeenCalled()
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(mocks.jobs).toHaveLength(0)
}

beforeEach(() => {
  mocks.jobs.length = 0
  mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null })
  mocks.create.mockReset().mockReturnValue({ rpc: mocks.rpc })
  mocks.getUser.mockReset().mockResolvedValue({ data: { user: null } })
  mocks.fetch.mockReset().mockRejectedValue(new Error('No network in route tests'))
  vi.stubGlobal('fetch', mocks.fetch)
  vi.stubEnv('COURSE_KAKAO_ADMIN_KEY', admin)
  vi.stubEnv('COURSE_KAKAO_APP_ID', app)
  vi.stubEnv('CRON_SECRET', cronSecret)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  expect(mocks.fetch).not.toHaveBeenCalled()
})

describe('Kakao unlink webhook', () => {
  it.each(['GET', 'POST'])('persists an authenticated %s before processing its specific job', async method => {
    mocks.rpc.mockResolvedValueOnce({ data: job, error: null })
    const response = method === 'GET'
      ? await GET(new Request(hook + '?' + fields, { headers: { authorization } }))
      : await POST(form())
    expect(response.status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('queue_kakao_unlink', { p_app: app, p_kakao: user })
    expect(mocks.jobs).toHaveLength(1)
    await mocks.jobs[0]()
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'claim_kakao_unlink', { p_app: app, p_id: job })
  })

  it('acknowledges an already processed event without scheduling it again', async () => {
    expect((await POST(form())).status).toBe(200)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('queue_kakao_unlink', { p_app: app, p_kakao: user })
    expect(mocks.jobs).toHaveLength(0)
  })

  it('retries a failed queue write after acknowledgement with the same verified account', async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { message: 'unavailable' } })
      .mockResolvedValueOnce({ data: job, error: null })
    expect((await POST(form())).status).toBe(200)
    expect(mocks.jobs).toHaveLength(1)
    await mocks.jobs[0]()
    expect(mocks.rpc.mock.calls).toEqual([
      ['queue_kakao_unlink', { p_app: app, p_kakao: user }],
      ['queue_kakao_unlink', { p_app: app, p_kakao: user }],
      ['claim_kakao_unlink', { p_app: app, p_id: job }],
    ])
  })

  it('acknowledges a stalled write within Kakao’s 3-second deadline and defers recovery', async () => {
    vi.useFakeTimers()
    mocks.rpc.mockReturnValueOnce(new Promise(() => {}))
    const response = GET(new Request(hook + '?' + fields, { headers: { authorization } }))
    await vi.advanceTimersByTimeAsync(2999)
    expect(mocks.jobs).toHaveLength(1)
    expect((await response).status).toBe(200)
    await mocks.jobs[0]()
    expect(mocks.rpc).toHaveBeenNthCalledWith(2, 'queue_kakao_unlink', { p_app: app, p_kakao: user })
  })

  it.each(['', 'KakaoAK ' + 'b'.repeat(32), 'Bearer ' + admin])('rejects invalid authorization (%#)', async value => {
    await GET(new Request(hook + '?' + fields, { headers: value ? { authorization: value } : {} }))
    expectNoWork()
  })

  it.each(['COURSE_KAKAO_APP_ID', 'COURSE_KAKAO_ADMIN_KEY'])('fails closed when %s is missing', async key => {
    vi.stubEnv(key, '')
    await POST(form())
    expectNoWork()
  })

  it.each([
    fields.replace(app, '1234568'),
    fields.replace(user, '0'),
    fields.replace(user, '1.5'),
    fields.replace(user, '2e4'),
    fields.replace(user, ''),
    fields.replace('UNLINK_FROM_APPS', 'UNKNOWN'),
    fields.split('&referrer_type')[0],
    fields + '&app_id=' + app,
    fields + '&user_id=12345',
    fields + '&referrer_type=ACCOUNT_DELETE',
  ])('ignores invalid or ambiguous fields for both transports (%#)', async body => {
    await GET(new Request(hook + '?' + body, { headers: { authorization } }))
    await POST(form(body))
    expectNoWork()
  })

  it('does not mix query and form data or accept an unsupported content type', async () => {
    await POST(form(fields, '?user_id=12345'))
    await POST(form(fields, '', 'text/plain'))
    await POST(form(JSON.stringify(Object.fromEntries(new URLSearchParams(fields))), '', 'application/json'))
    expectNoWork()
  })
})

describe('Kakao unlink retries', () => {
  it('checks for due work for the configured app with a dedicated cron credential', async () => {
    const response = await retry(new Request(cron, { headers: { authorization: 'Bearer ' + cronSecret } }))
    expect(response.status).toBe(204)
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('claim_kakao_unlink', { p_app: app, p_id: null })
  })

  it('rejects missing, incorrect and unconfigured cron credentials before accessing the queue', async () => {
    await retry(new Request(cron))
    await retry(new Request(cron, { headers: { authorization } }))
    await retry(new Request(cron, { headers: { authorization: 'Bearer invalid' } }))
    vi.stubEnv('CRON_SECRET', '')
    await retry(new Request(cron, { headers: { authorization: 'Bearer ' + cronSecret } }))
    expectNoWork()
  })
})

describe('Kakao unlink proxy routing', () => {
  it.each([['GET', hook], ['POST', hook], ['GET', cron]])('delegates %s %s to the handler', async (method, url) => {
    const response = await proxy(new NextRequest(url, { method }))
    expect(response.headers.get('x-middleware-next')).toBe('1')
    expect(mocks.getUser).not.toHaveBeenCalled()
  })

  it.each([['PATCH', hook], ['GET', hook + '-other'], ['POST', hook + '/other'], ['POST', cron], ['GET', cron + '/other']])(
    'retains normal proxy checks on %s %s', async (method, url) => {
      await proxy(new NextRequest(url, { method }))
      expect(mocks.getUser).toHaveBeenCalledOnce()
    }
  )
})
