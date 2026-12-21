// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ParentAnalysis } from '@/app/share/[token]/parent-analysis'
import { buildShareAnalysis } from '@/lib/share-analysis'
import { analysisAnswer, analysisWeek } from '../fixtures/share-analysis'

afterEach(cleanup)
describe('학부모 분석 기본 화면', () => {
  it('첫 시험도 결과와 복습을 보여주고 정확한 유형으로 이동한다', () => {
    const weeks = [analysisWeek('first', 1)]
    const summary = buildShareAnalysis([analysisAnswer('wrong', 'first', false)], weeks)
    const onTagClick = vi.fn()
    render(<ParentAnalysis summary={summary} weeks={weeks} answers={[analysisAnswer('wrong', 'first', false)]} onTagClick={onTagClick} onOpenWrongNote={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('이번에는 빈칸 추론 문제를')
    expect(screen.getByText('최근 시험의 빈칸 추론 1문항 중 1문항에서 오답이 있었어요.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '최근 빈칸 추론 오답 1문항 보기' }))
    expect(onTagClick).toHaveBeenCalledWith(summary.types[0].id, '빈칸 추론', 'first')
    expect(screen.queryByText('기록 부족')).toBeNull()
    expect(screen.queryByRole('heading', { name: '오답 복습' })).toBeNull()
  })
  it('이전 시험 오답을 최근 시험의 복습 대상으로 표시하지 않는다', () => {
    const weeks = [analysisWeek('first', 1), analysisWeek('last', 2)]
    const answers = [analysisAnswer('wrong', 'first', false), analysisAnswer('correct', 'last', true)]
    render(<ParentAnalysis summary={buildShareAnalysis(answers, weeks)} weeks={weeks} answers={answers} onTagClick={vi.fn()} onOpenWrongNote={vi.fn()} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('최근 시험은')
    expect(screen.queryByRole('button', { name: /^최근 .*오답/ })).toBeNull()
  })

  it('검증된 최근 오답 개념에는 구체적인 복습 순서와 관찰 근거를 표시한다', () => {
    const weeks = [analysisWeek('first', 1)]
    const answer = analysisAnswer('wrong', 'first', false)
    answer.exam_question!.concept_review = {
      concept_id: 'relative-pronoun-vs-adverb', label: '관계대명사와 관계부사 구분',
      review_steps: ['관계사 뒤 절에서 주어·목적어가 빠졌는지 확인해요.', '문장 성분을 표시한 뒤 관계사를 다시 골라요.'],
    }
    render(<ParentAnalysis summary={buildShareAnalysis([answer], weeks)} weeks={weeks} answers={[answer]} onTagClick={vi.fn()} onOpenWrongNote={vi.fn()} />)
    expect(screen.getByRole('heading', { name: '오답 복습' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '관계대명사와 관계부사 구분' })).toBeTruthy()
    expect(screen.getByText('관계사 뒤 절에서 주어·목적어가 빠졌는지 확인해요.')).toBeTruthy()
    expect(screen.getByText('문장 성분을 표시한 뒤 관계사를 다시 골라요.')).toBeTruthy()
    expect(screen.getByText('1문항 중 오답 1문항')).toBeTruthy()
    expect(screen.getByText('시험마다 난도가 달라 점수만으로 실력 변화를 판단하기 어렵습니다.')).toBeTruthy()
    expect(screen.queryByText(/규칙을 모르/)).toBeNull()
  })

  it('채점 확인 중인 문항이나 기간 밖 문항의 세부 개념은 노출하지 않는다', () => {
    const weeks = [analysisWeek('first', 1)]
    const pending = { ...analysisAnswer('pending', 'first', false), needs_review: true }
    const outside = analysisAnswer('outside', 'outside', false)
    for (const answer of [pending, outside]) answer.exam_question!.concept_review = {
      concept_id: 'agreement', label: '주어와 동사의 수일치', review_steps: ['주어의 중심 명사를 먼저 찾아요.'],
    }
    const answers = [analysisAnswer('broad', 'first', false), pending, outside]
    render(<ParentAnalysis summary={buildShareAnalysis(answers, weeks)} weeks={weeks} answers={answers} onTagClick={vi.fn()} onOpenWrongNote={vi.fn()} />)
    expect(screen.queryByRole('heading', { name: '오답 복습' })).toBeNull()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('이번에는 빈칸 추론 문제를')
  })
})
