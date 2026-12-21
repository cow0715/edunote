import { describe, expect, it } from 'vitest'
import { buildMockLearningInsight, type MockLearningRecord } from '@/lib/mock-learning-insight'

export function mockRecord(overrides: Partial<MockLearningRecord> = {}): MockLearningRecord {
  return { exam_id: 'exam1', exam_date: '2026-05-29', exam_year: 2026, exam_month: 5, school_grade: 1, raw_score: 63, grade: 4, question_number: 31, question_type: '빈칸', section: 'reading', points: 3, earned_points: 0, is_correct: false, is_void: false, all_correct: false, ...overrides }
}

describe('모의고사 보완 후보', () => {
  it('놓친 배점을 우선하며 듣기와 무효·전원정답 문항을 후보에서 제외한다', () => {
    const result = buildMockLearningInsight([
      mockRecord(), mockRecord({ question_number: 32 }),
      mockRecord({ question_type: '어휘', points: 2 }),
      mockRecord({ question_type: '듣기', section: 'listening', points: 20 }),
      mockRecord({ question_type: '무효', is_void: true, points: 20 }),
      mockRecord({ question_type: '전원', all_correct: true, points: 20 }),
    ])
    expect(result.focus?.name).toBe('빈칸')
    expect(result.focus?.lostPoints).toBe(6)
    expect(result.reading.total).toBe(3)
    expect(result.listening.lost).toBe(20)
  })
  it('최근 시험을 모두 맞히면 과거 오답으로 보완 후보를 만들지 않는다', () => {
    const result = buildMockLearningInsight([mockRecord(), mockRecord({ exam_id: 'exam2', exam_date: '2026-09-01', is_correct: true, earned_points: 3 })])
    expect(result.focus).toBeNull()
    expect(result.examCount).toBe(2)
  })
  it('같은 시험의 여러 오답을 반복 시험 횟수로 부풀리지 않는다', () => {
    expect(buildMockLearningInsight([mockRecord(), mockRecord({ question_number: 32 })]).focus?.appearances).toBe(1)
  })
  it('빈 기록을 처리한다', () => {
    expect(buildMockLearningInsight([]).latest).toBeNull()
  })
})
