import { beforeEach, describe, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ auth: vi.fn(), teacher: vi.fn(), owner: vi.fn(), drain: vi.fn() }))
vi.mock('@/lib/api', () => ({
  getAuth: mocks.auth, getTeacherId: mocks.teacher, assertWeekOwner: mocks.owner,
  ok: (body: unknown) => Response.json(body), err: (error: string, status = 400) => Response.json({ error }, { status }),
}))
vi.mock('@/lib/question-concept-service', () => ({ drainWeekQuestionConcepts: mocks.drain }))
import { POST } from '@/app/api/weeks/[id]/concepts-drain/route'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.mockResolvedValue({ user: { id: 'user' }, supabase: {} })
  mocks.teacher.mockResolvedValue('teacher')
  mocks.owner.mockResolvedValue(true)
  mocks.drain.mockResolvedValue({ processed: 1, accepted: 1, remaining: 0, available: true })
})
const call = () => POST(new Request('http://localhost/api/weeks/week/concepts-drain', { method: 'POST' }), { params: Promise.resolve({ id: 'week' }) })
describe('자동 개념 분석 API 권한', () => {
  it('비로그인과 다른 강사의 주차에서는 LLM 작업을 실행하지 않는다', async () => {
    mocks.auth.mockResolvedValueOnce({ user: null, supabase: {} })
    expect((await call()).status).toBe(401)
    mocks.owner.mockResolvedValueOnce(false)
    expect((await call()).status).toBe(403)
    expect(mocks.drain).not.toHaveBeenCalled()
  })
  it('소유 주차만 제한된 처리 함수에 넘긴다', async () => {
    expect((await call()).status).toBe(200)
    expect(mocks.drain).toHaveBeenCalledWith({}, 'week')
  })
  it('분석 실패 시 내부 에러·키 정보를 노출하지 않는다', async () => {
    mocks.drain.mockRejectedValueOnce(Error('PRIVATE_PROVIDER_ERROR'))
    const response = await call()
    expect(response.status).toBe(500)
    expect(await response.text()).not.toContain('PRIVATE_PROVIDER_ERROR')
  })
})
