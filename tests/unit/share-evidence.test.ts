import { describe, expect, it } from 'vitest'
import { describeResultEvidence } from '@/lib/share-evidence'

function subject(counts: [number, number][]) {
  return { points: counts.map(([correct, total], index) => ({ weekId: `${index}`, correct, total, rate: Math.round(correct / total * 100) })) }
}

describe('학부모용 관찰 근거', () => {
  it('첫 시험은 약점 판정 없이 오답을 안내한다', () => {
    const result = describeResultEvidence(subject([[0, 1]]))
    expect(result.comparison).toBeNull()
    expect(result.explanation).toContain('1문항 중 1문항')
  })
  it('한두 문제의 0→100 변화로 개선을 확정하지 않는다', () => {
    expect(describeResultEvidence(subject([[0, 1], [0, 1], [1, 1], [1, 1]])).comparison).toBeNull()
  })
  it('반복 오답은 실력 고착 대신 실제 관찰 회차로 안내한다', () => {
    const result = describeResultEvidence(subject([[1, 3], [2, 4], [3, 5]]))
    expect(result.label).toBe('오답이 반복됐어요')
    expect(result.explanation).toContain('3회 출제 중 3회')
  })
  it('충분히 분리된 관찰 결과는 방향과 문항 분수를 함께 보여준다', () => {
    const result = describeResultEvidence(subject([[0, 20], [1, 20], [19, 20], [20, 20]]))
    expect(result.comparison).toBe('higher')
    expect(result.explanation).toContain('1/40문항 정답 → 뒤 2회 39/40')
    expect(result.explanation).toContain('난도는 보정하지 않은')
  })
  it('한 번의 큰 시험만으로 변화 상태를 붙이지 않는다', () => {
    expect(describeResultEvidence(subject([[0, 40], [40, 40]])).comparison).toBeNull()
  })
})
