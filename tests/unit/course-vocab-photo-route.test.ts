import { beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/course/vocab-photo/[id]/route'

const mocks = vi.hoisted(() => ({
  student: vi.fn(), allowed: vi.fn(), exam: vi.fn(), paper: vi.fn(),
  check: vi.fn(), grade: vi.fn(), filter: vi.fn(),
}))
vi.mock('@/lib/course-access', () => ({ studentAccount: mocks.student, canStartExam: mocks.allowed }))
vi.mock('@/app/course/online/service', () => ({ exam: mocks.exam, isOpen: () => true, paper: mocks.paper }))
vi.mock('@/lib/llm/vocab', () => ({ readVocabPhoto: mocks.grade }))
vi.mock('@/lib/supabase/service', () => ({
  createServiceClient: () => ({
    from: (table: string) => ({
      select() { return this },
      eq(key: string, value: string) { mocks.filter(table, key, value); return this },
      maybeSingle: table === 'course_vocab_check' ? mocks.check : () => ({ data: null }),
      order: () => ({ data: [{ id: 'q', test_number: 1, vocab_word: { id: 'w', english_word: 'sea', correct_answer: '바다' } }] }),
    }),
  }),
}))

function preview() {
  return POST(new Request('https://example.org/course/vocab-photo/t', {
    method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: new Uint8Array([255,216,255]),
  }), { params: Promise.resolve({ id: 't' }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.student.mockResolvedValue('me')
  mocks.exam.mockResolvedValue({ item_count: 1, week: { id: 'week', class_id: 'class', start_date: '2026-01-01' } })
  mocks.allowed.mockResolvedValue(true)
  mocks.paper.mockResolvedValue(null)
  mocks.check.mockResolvedValue({ data: null })
})

it('다른 학생의 제출과 무관하게 본인 시험만 조회하고 정답과 사진은 반환하지 않는다', async () => {
  mocks.grade.mockResolvedValue([{ number: 1, student_answer: '산', is_correct: false }])
  const result = await preview()
  expect(mocks.exam).toHaveBeenCalledWith('t', 'me')
  expect(mocks.filter).toHaveBeenCalledWith('course_vocab_check', 'student_id', 'me')
  expect(mocks.grade.mock.calls[0][2]).not.toHaveProperty('correctAnswers')
  expect(await result.json()).toEqual({ answers: { q: '산' }, itemIds: 'q' })
})

it('미로그인, 응시 불가, 온라인 시험, 제출 완료 시 사진 인식을 요청하지 않는다', async () => {
  mocks.student.mockResolvedValueOnce(null)
  expect((await preview()).status).toBe(401)
  mocks.allowed.mockResolvedValueOnce(false)
  expect((await preview()).status).toBe(403)
  mocks.paper.mockResolvedValueOnce({})
  expect((await preview()).status).toBe(403)
  mocks.check.mockResolvedValueOnce({ data: { test_id: 't' } })
  expect((await preview()).status).toBe(409)
  expect(mocks.grade).not.toHaveBeenCalled()
})
