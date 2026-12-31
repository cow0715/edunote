import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const m = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('solapi', () => ({ SolapiMessageService: class { send = m.send } }))
import { sendMessages } from '@/lib/solapi'
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('NODE_ENV', 'production')
})
afterEach(() => { vi.unstubAllEnvs() })
const target = { studentId: 'synthetic', studentName: '가상', recipientLabel: '학생', phone: '000-0000-0000', message: '무료 회귀 검증' }
it.each(['preview', 'development', undefined])('blocks live SMS on non-production builds (%s)', async env => {
  vi.stubEnv('VERCEL_ENV', env)
  const notify = vi.fn()
  const result = await sendMessages([{ ...target, scheduledDate: '2030-01-01T10:00:00Z' }], notify)
  expect(result[0].success).toBe(false)
  expect(m.send).not.toHaveBeenCalled()
  expect(notify).not.toHaveBeenCalled()
})

it('allows only the configured local test recipient and rejects mixed batches atomically', async () => {
  vi.stubEnv('VERCEL_ENV', undefined)
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('COURSE_TEST_PHONE', '01011111111')
  const test = { ...target, phone: '010-1111-1111' }
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.invalid')
  expect((await sendMessages([test]))[0].success).toBe(false)
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://otlyfjciikngdoazjusq.supabase.co')
  expect((await sendMessages([test, target])).map(r => r.success)).toEqual([false, false])
  expect(m.send).not.toHaveBeenCalled()
  m.send.mockResolvedValueOnce({})
  expect((await sendMessages([test]))[0].success).toBe(true)
  expect(m.send).toHaveBeenCalledTimes(1)
})

it('preserves successful sends when another recipient fails', async () => {
  m.send.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('일시 장애'))
  const results = await sendMessages([target, { ...target, studentId: 'other' }])
  expect(results.map(r => r.success)).toEqual([true, false])
  expect(results[1].error).toBe('일시 장애')
})
it('treats provider-declared failures as failures even when its request resolves', async () => {
  m.send.mockResolvedValue({ failedMessageList: [{ statusMessage: '잘못된 번호' }] })
  expect((await sendMessages([target]))[0]).toMatchObject({ success: false, error: '잘못된 번호' })
})
it('passes the scheduled time and normalizes phone formatting without real provider calls', async () => {
  m.send.mockResolvedValue({})
  await sendMessages([{ ...target, scheduledDate: '2026-10-20T09:00:00+09:00' }])
  expect(m.send).toHaveBeenCalledWith([expect.objectContaining({ to: '00000000000', text: target.message })], { scheduledDate: '2026-10-20T09:00:00+09:00' })
})

it('emits the provider cause once per batch and skips an invalid recipient', async () => {
  const notify = vi.fn()
  m.send.mockResolvedValueOnce({ failedMessageList: [{ statusCode: '1011' }] })
  await sendMessages([target], notify)
  expect(notify).not.toHaveBeenCalled()
  m.send.mockResolvedValue({ failedMessageList: [{ statusCode: '1030' }] })
  await sendMessages([target, target], notify)
  expect(notify).toHaveBeenCalledExactlyOnceWith('solapi-1030')
})

it('recognizes the public SDK rejection shape as well as resolved per-message codes', async () => {
  const notify = vi.fn()
  m.send.mockRejectedValue(Object.assign(new Error('private provider message'), { name: 'ServerError', httpStatus: 502 }))
  await sendMessages([target], notify)
  expect(notify).toHaveBeenCalledExactlyOnceWith('http-502')
})
