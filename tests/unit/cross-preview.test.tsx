// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { CrossAnalysisPreview } from '@/app/dev/share-design/cross-preview'
import type { CrossLearningRow } from '@/lib/cross-learning-insight'

vi.mock('@/components/layout/theme-select', () => ({ ThemeSelect: () => null }))
afterEach(cleanup)

describe('교차 분석 범위 선택', () => {
  it('학생 전환 시 다른 학생의 학습기간과 추천을 남기지 않는다', () => {
    const base: CrossLearningRow = { student: 1, period: 1, tag_id: 'tag', tag: '어휘', category: '독해 유형', question_style: 'objective', period_start: '2026-08-01', period_type: 'midterm', is_current: true, grade_level: 1, n: 20, correct: 4, weeks: 5, wrong_weeks: 4, parents: 15, recent_n: 6, recent_wrong: 4, peer_covered: 20, expected: 60, matched_rate: 20, min_peers: 5, last_seen: '2026-09-01', max_week_n: 5 }
    render(<CrossAnalysisPreview rows={[base, { ...base, student: 2, period: 2, period_start: '2026-05-01', correct: 18, matched_rate: 90, recent_wrong: 0 }]} />)
    expect(screen.getByRole('heading', { name: '먼저 점검할 내용' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('익명 학생 선택'), { target: { value: '2' } })
    expect(screen.queryByRole('heading', { name: '먼저 점검할 내용' })).toBeNull()
    expect(screen.getByRole('heading', { name: '잘 유지하고 있는 내용' })).toBeTruthy()
    expect((screen.getByLabelText('학습기간 선택') as HTMLSelectElement).value).toBe('2')
  })
})
