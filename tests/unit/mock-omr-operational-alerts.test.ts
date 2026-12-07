import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { SaveError } from '@/lib/db/errors'
import { LlmError } from '@/lib/llm/errors'
import { POST } from '@/app/api/mock-exams/[id]/omr-batch/route'

const state = vi.hoisted(() => ({ ocr: vi.fn(), save: vi.fn() }))
vi.mock('@/lib/anthropic', () => ({ ocrExamOmrBatch: state.ocr }))
vi.mock('@/lib/mock-exam-server', () => ({ assertMockExamOwner: async () => true }))
vi.mock('@/lib/services/mock-results', () => ({ captureMockInputs: async () => ({ version: 0, results: {} }), saveMockResult: state.save }))
vi.mock('@/lib/db/transaction', () => ({ withTeacherTransaction: (_id: string, handler: () => unknown) => handler() }))
vi.mock('@/lib/api', () => ({
  getTeacherId: async () => 'teacher', ok: Response.json,
  getAuth: async () => ({ user: { id: 'test' }, supabase: { from: (table: string) => {
    const rows = table === 'student'
      ? [{ id: 'student', name: '테스트', grade: '1', class_student: [{ left_at: null }] }]
      : [{ question_number: 1, is_void: false }]
    const query = { select: () => query, eq: () => query, order: async () => ({ data: rows }), single: async () => ({ data: { grade: '1' } }) }
    return query
  } } }),
}))

async function submit() {
  const body = { files: [{ fileData: 'test', mimeType: 'image/png' }] }
  return POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'exam' }) })
}
const page = { student_name: '테스트', confidence: 1, warnings: [], answers: [{ question_number: 1, student_answer: 1 }] }
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('VERCEL_ENV', 'production')
  vi.stubEnv('SENTRY_DSN', '')
  state.ocr.mockResolvedValue({ results: [page, page], pagesProcessed: 2 })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('reports a batch DB timeout once even when several students are returned for review', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  state.save.mockRejectedValue({ code: '57014' })
  const response = await submit()
  expect((await response.json()).review_count).toBe(2)
  expect(log).toHaveBeenCalledExactlyOnceWith('[operational-alert]', 'mock-omr', 'score-save--statement-timeout')
})

it('skips ambiguous name matching and expected save conflicts', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  state.ocr.mockResolvedValue({ results: [page, { ...page, student_name: null }], pagesProcessed: 2 })
  state.save.mockRejectedValue(new SaveError('동시 변경', 409))
  expect((await (await submit()).json()).review_count).toBe(2)
  expect(state.save).toHaveBeenCalledTimes(1)
  expect(log).not.toHaveBeenCalled()
})

it('reports the actual provider cause before propagating the OCR failure', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  state.ocr.mockRejectedValue(new LlmError('timeout', 'private'))
  await expect(submit()).rejects.toThrow('private')
  expect(log).toHaveBeenCalledExactlyOnceWith('[operational-alert]', 'mock-omr', 'omr-read--timeout')
})
