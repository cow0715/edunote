// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MockLearningAnalysis } from '@/app/share/[token]/mock-learning-analysis'
import type { MockLearningRecord } from '@/lib/mock-learning-insight'

afterEach(cleanup)
const record: MockLearningRecord = { exam_id: 'exam1', exam_date: '2026-05-29', exam_year: 2026, exam_month: 5, school_grade: 1, raw_score: 63, grade: 4, question_number: 31, question_type: '빈칸', section: 'reading', points: 3, earned_points: 0, is_correct: false, is_void: false, all_correct: false }

describe('모의고사 학습 흐름', () => {
  it('배점 근거에서 유형별 계획으로 이동하고 미연결 연습·후속 결과를 구분한다', () => {
    render(<MockLearningAnalysis sample={{ sample: '사례', records: [record] }} />)
    fireEvent.click(screen.getByRole('button', { name: '빈칸 보완 계획 보기' }))
    expect(screen.getByRole('region', { name: '보완 학습 계획' })).toBeTruthy()
    expect(screen.getByText('새 문제 연습 · 자료 연결 대기')).toBeTruthy()
    expect(screen.getByText(/고1에 맞는 자료/)).toBeTruthy()
    expect(screen.getByText('3. 이후 시험 · 아직 확인 전')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /오답.*보기/ })).toBeNull()
  })
})
