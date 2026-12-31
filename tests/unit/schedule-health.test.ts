import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { watchCron } from '@/lib/schedule-health'
import { GET } from '@/app/api/cron/schedule-health/route'
import { schedules } from '@/lib/schedule-names'
import { crons } from '../../vercel.json'

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), alert: vi.fn(), result: vi.fn() }))
vi.mock('@/lib/report-operational-failure', () => ({ reportOperationalFailure: mocks.alert }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: () => ({ rpc: mocks.rpc }) }))
const req = () => new Request('https://example.test', { headers: { authorization: 'Bearer test' } })
beforeEach(() => {
  vi.stubEnv('NODE_ENV','production')
  vi.stubEnv('VERCEL_ENV','production')
  vi.stubEnv('CRON_SECRET','test')
  mocks.rpc.mockReturnValue({ abortSignal: mocks.result })
  mocks.result.mockResolvedValue({ data: [] })
})
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })

it('covers every scheduled route without scheduling the alternate purge', () => {
  expect(crons.map(c => c.path.split('/').pop()).sort()).toEqual(
    Object.keys(schedules).filter(k => !['talk-reviews','lesson-notices'].includes(k)).sort())
})
it('does not record unsigned or preview calls', async () => {
  expect((await GET(new Request('https://example.test'))).status).toBe(401)
  vi.stubEnv('VERCEL_ENV','preview')
  expect((await GET(req())).status).toBe(404)
  expect(mocks.rpc).not.toHaveBeenCalled()
})
it('keeps disabled cleanup and skipped rotations distinct from successes', async () => {
  vi.stubEnv('HOMEPAGE_ASK_PURGE_ENABLED','false')
  await watchCron('maintenance',async () => new Response(null,{status:204}))(req())
  const res = await watchCron('rotate-share-tokens',async () => Response.json({ skipped:true }))(req())
  expect(await res.json()).toEqual({skipped:true})
  for (const job of ['maintenance','rotate-share-tokens']) {
    expect(mocks.rpc).toHaveBeenCalledWith('observe_schedule',{ p_job:job, p_result:'skipped' })
  }
})
it('only reports allowlisted overdue jobs',async () => {
  mocks.result.mockResolvedValue({data:[{reason:'overdue',problem:'talk-reviews'},{reason:'overdue',problem:'private'}]})
  expect((await GET(req())).status).toBe(204)
  expect(mocks.alert).toHaveBeenCalledExactlyOnceWith('schedule','talk-reviews-overdue')
})
it('keeps the original failure and never retries work when telemetry fails',async () => {
  mocks.result.mockRejectedValue(new Error('private'))
  const work=vi.fn().mockResolvedValue(new Response(null,{status:503}))
  expect((await watchCron('sync-costs',work)(req())).status).toBe(503)
  expect(work).toHaveBeenCalledTimes(1)
  expect(mocks.alert.mock.calls).toEqual([['schedule','sync-costs-failed'],['schedule','record-failed']])
})
it('propagates exceptions without sending error details', async () => {
  await expect(watchCron('kakao-unlink',async () => {throw Error('private')})(req())).rejects.toThrow('private')
  expect(mocks.alert).toHaveBeenCalledExactlyOnceWith('schedule','kakao-unlink-failed')
})
