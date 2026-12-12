import { describe, expect, it } from 'vitest'
import { buildCrossLearningInsight, type CrossLearningRow } from '@/lib/cross-learning-insight'

function row(overrides: Partial<CrossLearningRow> = {}): CrossLearningRow {
  return { student: 1, period: 1, tag_id: 'tag', tag: '어휘', category: '독해 유형', question_style: 'objective', period_start: '2026-08-01', period_type: 'midterm', is_current: true, grade_level: 1, n: 20, correct: 4, weeks: 5, wrong_weeks: 4, parents: 15, recent_n: 6, recent_wrong: 4, peer_covered: 20, expected: 60, matched_rate: 20, min_peers: 5, last_seen: '2026-09-01', max_week_n: 5, ...overrides }
}

describe('교차 학습 분석의 보수적 후보 구분', () => {
  it('반복·동일 문항 격차가 있는 항목을 후보로 올린다', () => {
    expect(buildCrossLearningInsight([row()]).priorities).toHaveLength(1)
  })
  it('다른 학생도 어려웠던 문제를 개인 핵심 약점으로 올리지 않는다', () => {
    const result = buildCrossLearningInsight([row({ expected: 22 })])
    expect(result.priorities).toHaveLength(0)
    expect(result.common).toHaveLength(1)
  })
  it('정답 하나로 경계를 넘는 항목을 보류한다', () => {
    expect(buildCrossLearningInsight([row({ expected: 38 })]).priorities).toHaveLength(0)
  })
  it('소문항이 많아도 원래 문제나 출제 회차가 부족하면 보류한다', () => {
    const result = buildCrossLearningInsight([row({ parents: 3 })])
    expect(result.priorities).toHaveLength(0)
    expect(result.limited).toHaveLength(1)
    expect(buildCrossLearningInsight([row({ max_week_n: 14 })]).priorities).toHaveLength(0)
  })
  it('최근 결과가 모두 정답이면 과거 오답을 첫 추천에 올리지 않는다', () => {
    const result = buildCrossLearningInsight([row({ recent_wrong: 0 })])
    expect(result.priorities).toHaveLength(0)
    expect(result.recentClear).toHaveLength(1)
  })
  it('비교 응답이 부족하거나 비교값이 없으면 추측하지 않는다', () => {
    expect(buildCrossLearningInsight([row({ peer_covered: 5 })]).priorities).toHaveLength(0)
    expect(buildCrossLearningInsight([row({ expected: null })]).priorities).toHaveLength(0)
  })
  it('정답률과 충분한 최근 정답 기록이 뒷받침되면 강점을 보여준다', () => {
    expect(buildCrossLearningInsight([row({ correct: 18, matched_rate: 90, recent_wrong: 0 })]).strengths).toHaveLength(1)
  })
})
