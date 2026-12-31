import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST as runOcrTest } from '@/app/api/dev/ocr-test/route'

const mocks = vi.hoisted(() => ({
  getAuth: vi.fn(),
  getAccess: vi.fn(),
  llm: vi.fn(),
}))

vi.mock('@/lib/api', () => ({
  getAuth: mocks.getAuth,
  getTeacherAccess: mocks.getAccess,
  err: (error: string, status = 400) => Response.json({ error }, { status }),
  ok: (data: unknown) => Response.json(data),
}))

vi.mock('@/lib/llm/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/llm/client')>()
  return { ...actual, callLlmText: mocks.llm }
})
beforeEach(() => {
  vi.resetAllMocks()
  mocks.getAuth.mockResolvedValue({ user: { id: 'teacher-auth' }, supabase: {} })
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('developer OCR access', () => {
  function request() {
    return new Request('http://local/api/dev/ocr-test', { method: 'POST' })
  }

  it('requires a signed-in user', async () => {
    mocks.getAuth.mockResolvedValue({ user: null })
    expect((await runOcrTest(request())).status).toBe(401)
    expect(mocks.getAccess).not.toHaveBeenCalled()
  })

  it.each([
    null,
    { approval_status: 'approved', is_admin: false },
    { approval_status: 'pending', is_admin: true },
    { approval_status: 'blocked', is_admin: true },
  ])('rejects users without approved admin access before reading the request body (%j)', async (access) => {
    mocks.getAccess.mockResolvedValue(access)
    expect((await runOcrTest(request())).status).toBe(403)
  })

  it('uses the configured reader for standard and enhanced OCR, preserving explicit comparisons', async () => {
    vi.stubEnv('EDUNOTE_LLM_PROVIDER', 'openai')
    mocks.getAccess.mockResolvedValue({ approval_status: 'approved', is_admin: true })
    mocks.llm.mockResolvedValue('[]')
    const response = await runOcrTest(new Request('http://local/api/dev/ocr-test', {
      method: 'POST',
      body: JSON.stringify({ fileData: 'aW1hZ2U=', mimeType: 'image/png', tests: ['vision', 'vision-enhanced', 'claude-haiku'] }),
    }))
    expect(response.status).toBe(200)
    expect(mocks.llm.mock.calls.map(([call]) => call.execution.taskBindings['vocab.answerOcr']))
      .toEqual(['gpt-6.2-sol', 'gpt-6.2-sol', 'claude-haiku-4-5-20251001'])
  })

  it('allows an approved administrator to run an OCR comparison', async () => {
    mocks.getAccess.mockResolvedValue({ approval_status: 'approved', is_admin: true })
    mocks.llm.mockResolvedValue('[]')
    const response = await runOcrTest(new Request('http://local/api/dev/ocr-test', {
      method: 'POST',
      body: JSON.stringify({ fileData: 'aW1hZ2U=', mimeType: 'image/png', tests: ['claude-haiku'] }),
    }))
    expect(response.status).toBe(200)
    expect(mocks.llm).toHaveBeenCalledOnce()
    expect((await response.json()).results['claude-haiku'].items).toEqual([])
  })
})
