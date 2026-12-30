import { vi, it, expect, afterEach } from 'vitest'
import { GET } from '@/app/api/cron/weekly-mock-cleanup/route'
const service = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: service }))
afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})
it('requires a cron secret and keeps failed cleanup claims until Storage removal succeeds', async () => {
  const call = () =>
    GET(
      new Request('https://local/api/cron/weekly-mock-cleanup', {
        headers: { authorization: 'Bearer test' },
      }),
    )
  vi.stubEnv('CRON_SECRET', '')
  expect((await call()).status).toBe(401)
  expect(service).not.toHaveBeenCalled()
  vi.stubEnv('CRON_SECRET', 'test')
  const remove = vi.fn().mockResolvedValueOnce({ error: {} }).mockResolvedValue({ error: null })
  const finish = vi.fn().mockResolvedValue({ error: null })
  const del = vi.fn(() => ({ eq: () => ({ in: finish }) }))
  const rpc = vi.fn(async (name: string) => ({
    data: name === 'claim_expired_weekly_mocks' ? [{ teacher_id: 'teacher', id: 'job' }] : [],
  }))
  service.mockReturnValue({ rpc, storage: { from: () => ({ remove }) }, from: () => ({ delete: del }) })
  expect((await call()).status).toBe(503)
  expect(del).not.toHaveBeenCalled()
  expect(await (await call()).json()).toEqual({ processed: 1 })
  expect(rpc).toHaveBeenCalledWith('claim_expired_weekly_mocks')
  expect(remove).toHaveBeenCalledWith(['teacher/job.zip'])
  expect(finish).toHaveBeenCalledWith('id', ['job'])
  rpc.mockResolvedValue({ data: [] })
  expect(await (await call()).json()).toEqual({ processed: 0 })
})
