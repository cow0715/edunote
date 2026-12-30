export type Destination = { classId: string; weekId: string }
export type GradingState = {
  hash: string
  approval: { points: number[]; at: string } | null
  classes: {
    id: string
    name: string
    weeks: { id: string; label: string; assigned: boolean }[]
  }[]
}

export function pointError(points: number[], full: boolean) {
  if (points.length !== (full ? 45 : 12)) return full ? '풀 45문항이 필요합니다.' : '하프 12문항이 필요합니다.'
  if (points.some(n => n !== 2 && n !== 3)) return '모든 문항에 2점 또는 3점을 선택하세요.'
  if (full && points.reduce((sum, n) => sum + n, 0) !== 100) return '풀 모의고사의 배점 합계는 100점이어야 합니다.'
  return ''
}
