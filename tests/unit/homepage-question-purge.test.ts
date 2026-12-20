import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GET } from '@/app/api/cron/homepage-question-purge/route'

const { rpc, bucket, remove } = vi.hoisted(() => ({
  rpc: vi.fn(), bucket: vi.fn(), remove: vi.fn(),
}))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({ rpc, storage: { from: bucket } }),
}))

const id = '12345678-1234-4321-8765-123456789abc'
const photo = '87654321-4321-4321-8765-abcdef123456.webp'
function request(token = 'purge-test') {
  return new Request('https://example.test/api/cron/homepage-question-purge', {
    headers: { authorization: 'Bearer ' + token },
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('CRON_SECRET', 'purge-test')
  bucket.mockReturnValue({ remove })
})
afterEach(() => vi.unstubAllEnvs())

describe('homepage question purge cron', () => {
  it('rejects invalid credentials and preview before reaching storage or SQL', async () => {
    expect((await GET(request('wrong'))).status).toBe(401)
    vi.stubEnv('VERCEL_ENV', 'preview')
    expect((await GET(request())).status).toBe(404)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('deletes a photo before finalizing its question and also handles a text-only question', async () => {
    rpc.mockResolvedValueOnce({ data: [{ id, photo }, { id, photo: null }], error: null })
      .mockResolvedValue({ data: true, error: null })
    remove.mockResolvedValue({ error: null })
    const res = await GET(request())
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ examined: 2, completed: 2 })
    expect(bucket).toHaveBeenCalledExactlyOnceWith('homepage-inquiries')
    expect(remove).toHaveBeenCalledExactlyOnceWith([photo])
    const index = rpc.mock.calls.findIndex(([name, params]) =>
      name === 'homepage_purge_finish' && params.p_photo === photo)
    expect(rpc.mock.invocationCallOrder[index]).toBeGreaterThan(remove.mock.invocationCallOrder[0])
  })

  it('leaves a failed storage deletion and an invalid photo path queued', async () => {
    rpc.mockResolvedValueOnce({ data: [{ id, photo }, { id, photo: '../other.webp' }], error: null })
    remove.mockResolvedValue({ error: { message: 'storage unavailable' } })
    expect((await GET(request())).status).toBe(503)
    expect(remove).toHaveBeenCalledExactlyOnceWith([photo])
    expect(rpc).toHaveBeenCalledExactlyOnceWith('homepage_purge_due', { p_limit: 10 })
  })
})
