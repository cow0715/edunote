// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PortalTrendCard } from '@/app/share/[token]/tabs/portal-trend-card'
import type { PeriodMetric } from '@/app/share/[token]/use-share-model'

const reading: PeriodMetric = {
  points: [
    {weekId: 'first', label: '1주차', date: '12/1', rate: 89, classAvg: 77},
    {weekId: 'second', label: '2주차', date: '12/8', rate: 93, classAvg: 83},
  ],
  latest: 93, mean: 91, delta: 4, classDiff: 11,
}
const homework: PeriodMetric = {
  points: [{weekId: 'second', label: '2주차', date: '12/8', rate: 0, classAvg: null}],
  latest: 0, mean: 0, delta: null, classDiff: null,
}
const empty = {reading: null, vocab: null, homework: null, weekCount: 0}
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({matches: true})) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

it('shows only recorded fields, with the original percentages and clickable weeks in order', () => {
  const select = vi.fn()
  render(<PortalTrendCard summary={{...empty, reading, homework, weekCount: 2}} onSelect={select}/>)
  expect(screen.getByRole('button', {name: '모의고사', pressed: true})).toBeTruthy()
  expect(screen.queryByRole('button', {name: '단어'})).toBeNull()
  expect(screen.getByText('2주 기록')).toBeTruthy()
  expect(screen.getByText('93%')).toBeTruthy()
  expect(screen.getByText('직전 대비 +4%p')).toBeTruthy()
  expect(screen.getByText('기간 평균 91%')).toBeTruthy()
  expect(screen.getByText('반보다 +11%p')).toBeTruthy()
  expect(screen.getByRole('img', {name: /최초 응시 정답률.*점선은 반 평균/})).toBeTruthy()
  const buttons = screen.getAllByRole('button', {name: /기록 보기/})
  fireEvent.click(buttons[0])
  fireEvent.click(buttons[1])
  expect(select.mock.calls).toEqual([['first', 'reading'], ['second', 'reading']])

  fireEvent.click(screen.getByRole('button', {name: '숙제'}))
  expect(screen.getByText('최근 완료율')).toBeTruthy()
  expect(screen.getByText('1주 기록')).toBeTruthy()
  expect(screen.getAllByText('0%')).toHaveLength(1)
  expect(screen.queryByRole('img')).toBeNull()
  expect(screen.queryByText(/기간 평균|반보다|직전 대비/)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: '2주차 기록 보기'}))
  expect(select).toHaveBeenLastCalledWith('second', 'homework')
})

it('falls back when the period changes, and never draws a class line across missing averages', () => {
  const select = vi.fn()
  const vocab = {...reading, points: reading.points.map(point => ({...point, classAvg: null})), classDiff: null, delta: null}
  const {rerender} = render(<PortalTrendCard summary={{...empty, reading, weekCount: 2}} onSelect={select}/>)
  rerender(<PortalTrendCard summary={{...empty, vocab, weekCount: 2}} onSelect={select}/>)
  expect(screen.getByText(/단어 · 최근 정답률/)).toBeTruthy()
  expect(screen.queryByText(/반 평균|반보다|직전 대비/)).toBeNull()
  fireEvent.click(screen.getByRole('button', {name: /1주차.*기록 보기/}))
  expect(select).toHaveBeenCalledWith('first', 'vocab')
  rerender(<PortalTrendCard summary={empty} onSelect={select}/>)
  expect(screen.queryByText('학습 추이')).toBeNull()
})

it('moves the same selection indicator and displays the final score immediately on rapid changes', () => {
  vi.stubGlobal('matchMedia', () => ({matches: false}))
  const raf = vi.fn()
  vi.stubGlobal('requestAnimationFrame', raf)
  render(<PortalTrendCard summary={{...empty, reading, homework, weekCount: 2}} onSelect={vi.fn()}/>)
  const group = screen.getByRole('group', {name: '추이 항목'})
  const indicator = group.querySelector<HTMLElement>('[aria-hidden="true"] > span')!
  expect(indicator.style.transform).toBe('translateX(0%)')
  fireEvent.click(screen.getByRole('button', {name:'숙제'}))
  expect(indicator.style.transform).toBe('translateX(100%)')
  expect(screen.getByText('0%')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', {name:'모의고사'}))
  expect(indicator.style.transform).toBe('translateX(0%)')
  expect(screen.getByText('93%')).toBeTruthy()
  expect(raf).not.toHaveBeenCalled()
})
