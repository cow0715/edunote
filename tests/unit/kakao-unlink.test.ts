import { createHash } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { processUnlink, unlinkKakaoWithAccessToken } from '@/lib/kakao-unlink'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc }) }))
vi.mock('node:timers/promises', () => ({ setTimeout: async () => {} }))

const settings = { app: '1688938', key: 'test-key' }
const job = { id: 'job-1', lease: 'lease-1', kakao_id: '123', confirmed: false }
const owner = createHash('sha256').update('homepage-question:123').digest('hex')
const network = vi.fn()
const result = (status: number, data: unknown) => ({ status, json: async () => data })
const info = { app_id: 1688938, id: 123, expires_in: 1800 }

beforeEach(() => {
  vi.stubEnv('HOMEPAGE_ASK_ENABLED', 'false')
  vi.stubEnv('COURSE_KAKAO_APP_ID', settings.app)
  vi.stubEnv('COURSE_KAKAO_ADMIN_KEY', settings.key)
  vi.stubGlobal('fetch', network.mockReset().mockRejectedValue(new Error('network disabled')))
  rpc.mockReset().mockImplementation(async (name: string, args: {p_unlinked?: boolean}) => {
    switch (name) {
      case 'queue_kakao_unlink': return { data: job.id }
      case 'claim_kakao_unlink': return { data: { ...job } }
      case 'verify_kakao_unlink': return { data: args.p_unlinked }
      case 'homepage_unlink_ask': return { data: null }
      default: throw new Error('Unexpected operation')
    }
  })
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('checks the exact account and calls the original homepage helper with hashed owner even while paused', async () => {
  network.mockResolvedValueOnce(result(400, { code: -101 }))
  expect(await processUnlink(settings, job.id)).toBe(true)
  const [url, options] = network.mock.calls[0]
  expect(url).toBe('https://kapi.kakao.com/v2/user/me')
  expect(options).toMatchObject({ method: 'POST', redirect: 'error', headers: { Authorization: 'KakaoAK test-key' } })
  expect(Object.fromEntries(options.body)).toEqual({
    target_id_type: 'user_id', target_id: '123', property_keys: '["has_signed_up"]',
  })
  expect(rpc.mock.calls).toEqual([
    ['claim_kakao_unlink', { p_app: settings.app, p_id: job.id }],
    ['verify_kakao_unlink', { p_id: job.id, p_lease: job.lease, p_unlinked: true }],
    ['homepage_unlink_ask', { p_owner: owner }],
  ])
})

it('discards a delayed delivery for a currently linked account', async () => {
  network.mockResolvedValueOnce(result(200, { id: 123 }))
  await processUnlink(settings, null)
  expect(rpc).toHaveBeenCalledTimes(2)
  expect(rpc).toHaveBeenLastCalledWith('verify_kakao_unlink', {
    p_id: job.id, p_lease: job.lease, p_unlinked: false,
  })
})

it.each([[401, { code: -401 }], [429, { code: -101 }], [200, { id: 456 }], [400, { code: -2 }]])(
  'leaves unknown account state queued after response %s', async (status, data) => {
    network.mockResolvedValue(result(status as number, data))
    await expect(processUnlink(settings, null)).rejects.toThrow()
    expect(network).toHaveBeenCalledTimes(2)
    expect(rpc).toHaveBeenCalledOnce()
  },
)

it('stops when the login transaction invalidates an in-flight check', async () => {
  network.mockResolvedValueOnce(result(400, { code: -101 }))
  rpc.mockResolvedValueOnce({ data: { ...job } }).mockResolvedValueOnce({ data: false })
  await processUnlink(settings, null)
  expect(rpc).toHaveBeenCalledTimes(2)
})

it('retries a confirmed job after an RPC failure without a new external request', async () => {
  rpc.mockResolvedValueOnce({ data: { ...job, confirmed: true } }).mockResolvedValueOnce({ error: {} })
  await processUnlink(settings, null)
  expect(network).not.toHaveBeenCalled()
  expect(rpc.mock.calls.slice(1)).toEqual(Array(2).fill(['homepage_unlink_ask', { p_owner: owner }]))
})

it('uses a fresh server token to unlink only its owner and cleans up without waiting for a webhook', async () => {
  network.mockResolvedValueOnce(result(200, info)).mockResolvedValueOnce(result(200, { id: 123 }))
  await unlinkKakaoWithAccessToken('test-token')
  expect(network.mock.calls.map(c => c[0])).toEqual([
    'https://kapi.kakao.com/v1/user/access_token_info', 'https://kapi.kakao.com/v1/user/unlink',
  ])
  expect(network.mock.calls[1][1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer test-token' } })
  expect(rpc.mock.calls[0]).toEqual(['queue_kakao_unlink', { p_app: settings.app, p_kakao: '123' }])
  expect(rpc.mock.invocationCallOrder[0]).toBeLessThan(network.mock.invocationCallOrder[1])
  expect(rpc).toHaveBeenLastCalledWith('homepage_unlink_ask', { p_owner: owner })
  expect(JSON.stringify(rpc.mock.calls)).not.toContain('test-token')
})

it.each([{ app_id: 10 }, { id: -1 }, { expires_in: 0 }])('refuses an unverified internal unlink %#', async override => {
  network.mockResolvedValueOnce(result(200, { ...info, ...override }))
  await expect(unlinkKakaoWithAccessToken('test-token')).rejects.toThrow()
  expect(network).toHaveBeenCalledOnce()
  expect(rpc).not.toHaveBeenCalled()
})

it('never requests an external unlink before a durable status job is created', async () => {
  network.mockResolvedValueOnce(result(200, info))
  rpc.mockResolvedValueOnce({ error: {} })
  await expect(unlinkKakaoWithAccessToken('test-token')).rejects.toThrow()
  expect(network).toHaveBeenCalledOnce()
})

it('does not blindly replay a provider call whose result was lost or mismatched', async () => {
  network.mockResolvedValueOnce(result(200, info)).mockResolvedValueOnce(result(200, { id: 456 }))
  await expect(unlinkKakaoWithAccessToken('test-token')).rejects.toThrow()
  expect(network).toHaveBeenCalledTimes(2)
  expect(rpc.mock.calls.map(c => c[0])).toEqual(['queue_kakao_unlink', 'claim_kakao_unlink'])
})
