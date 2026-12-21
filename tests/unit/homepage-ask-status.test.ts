import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { GET } from '@/app/teacher/ask-status/route'
import { readAskStatus } from '@/components/homepage/studio/ask-status'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: () => { throw new Error('Unexpected session access') } }))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => { throw new Error('Unexpected DB access') },
}))

beforeEach(() => {
  vi.stubEnv('COURSE_KAKAO_REST_KEY', 'fixture')
  vi.stubEnv('COURSE_KAKAO_REDIRECT_URI', 'https://example.test/callback')
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.test')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'fixture')
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'true')
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED', 'true')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('returns only the public gate with short caching and no credentialed CORS', async () => {
  const response = GET()
  expect(await response.json()).toEqual({ status: 'ready' })
  expect(response.headers.get('access-control-allow-origin')).toBe('https://chujihye.pages.dev')
  expect(response.headers.has('access-control-allow-credentials')).toBe(false)
  expect(response.headers.has('set-cookie')).toBe(false)
  expect(response.headers.get('cache-control')).toContain('max-age=30')
  vi.stubEnv('HOMEPAGE_ASK_SUBMISSIONS_ENABLED', 'false')
  expect(await GET().json()).toEqual({ status: 'paused' })
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'false')
  expect(await GET().json()).toEqual({ status: 'offline' })
})

it('honors the existing server privacy checks even when both switches are enabled', async () => {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('HOMEPAGE_PRIVACY_CONTACT', '')
  vi.stubEnv('HOMEPAGE_PRIVACY_URL', '')
  expect(await GET().json()).toEqual({ status: 'offline' })
})

it('coalesces concurrent checks, sends no credentials and never caches errors in memory', async () => {
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ status: 'ready' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ status: 'unknown' }))
    .mockResolvedValueOnce(Response.json({ status: 'paused' }))
    .mockResolvedValueOnce(Response.json({ status: 'ready' }))
  vi.stubGlobal('fetch', request)
  expect(await Promise.all([readAskStatus(), readAskStatus()])).toEqual(['offline', 'offline'])
  expect(request).toHaveBeenCalledTimes(1)
  expect(request).toHaveBeenCalledWith('/teacher/ask-status', {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: expect.any(AbortSignal),
  })
  expect(await readAskStatus()).toBe('offline')
  expect(await readAskStatus()).toBe('paused')
  expect(await readAskStatus()).toBe('ready')
})

it('fails closed if the app takes too long to respond', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', (_url: string, { signal }: { signal: AbortSignal }) =>
    new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('timeout')))))
  const status = readAskStatus()
  await vi.advanceTimersByTimeAsync(4000)
  expect(await status).toBe('offline')
})
