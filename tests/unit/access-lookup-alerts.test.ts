import { afterEach, describe, expect, it, vi } from 'vitest'
import { assertWeekOwner, getTeacherId, type SupabaseServerClient } from '@/lib/api'
import { assertMockExamOwner } from '@/lib/mock-exam-server'
import { withAccessLookupResponse } from '@/lib/access-lookup'

function database(code: string): SupabaseServerClient {
  const query = { select: () => query, eq: () => query, single: async () => ({ data: null, error: { code } }) }
  return { from: () => query } as unknown as SupabaseServerClient
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs() })
describe('server incidents during ownership checks', () => {
  it.each([
    ['teacher', (db: SupabaseServerClient) => getTeacherId(db, 'user', 'mock-ocr')],
    ['week', (db: SupabaseServerClient) => assertWeekOwner(db, 'week', 'teacher', 'mock-ocr')],
    ['mock exam', (db: SupabaseServerClient) => assertMockExamOwner(db, 'exam', 'teacher', 'mock-ocr')],
  ] as const)('distinguishes a %s lookup outage from a missing owned record', async (_label, lookup) => {
    vi.stubEnv('VERCEL_ENV', 'production')
    vi.stubEnv('SENTRY_DSN', '')
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const route = withAccessLookupResponse(async (code: string) =>
      new Response(null, { status: await lookup(database(code)) ? 200 : 403 }))
    expect((await route('PGRST116')).status).toBe(403)
    expect(log).not.toHaveBeenCalled()
    expect((await route('57014')).status).toBe(503)
    expect(log).toHaveBeenCalledExactlyOnceWith('[operational-alert]', 'mock-ocr', 'access-lookup--statement-timeout')
  })
})
