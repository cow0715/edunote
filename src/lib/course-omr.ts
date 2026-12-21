export type Point = { x: number; y: number }
export type Choice = 1 | 2 | 3 | 4 | 5
export const choices = [1, 2, 3, 4, 5] as const
export const sheetSize = { width: 210, height: 297 }
export const markerSize = 8
export const bubbleRadius = 2.6

// Physical millimetres on the A4 master. The printer and decoder share this geometry.
export const markers: readonly Point[] = [
  { x: 16, y: 24 }, { x: 194, y: 24 }, { x: 194, y: 273 }, { x: 16, y: 273 },
]
export const formatMarks = Array.from({ length: 8 }, (_, i) => ({ x: 70 + i * 10, y: 66 }))

function makeRows(first: number, count: number, x: number) {
  return Array.from({ length: count }, (_, i) => {
    const y = 93 + 9.8 * i
    return {
      number: first + i,
      y,
      labelX: x - 12,
      bubbles: choices.map((_, choice) => ({ x: x + 10 * choice, y })),
    }
  })
}

const half = {
  id: 'HALF-01',
  title: '하프 모의고사 답안지',
  range: '1~12번',
  code: [1, 0, 1, 1, 0, 1, 0, 0],
  rows: makeRows(1, 12, 85),
}
const full = {
  id: 'FULL-01',
  title: '풀 모의고사 답안지',
  range: '18~45번',
  code: [1, 1, 0, 1, 0, 0, 1, 0],
  rows: [...makeRows(18, 14, 47), ...makeRows(32, 14, 128)],
}
export const omrLayouts = [half, full] as const
export type OmrLayout = typeof omrLayouts[number]
export const courseOmrLayout = (size: number) => size === 12 ? half : size === 45 ? full : null

export type Mark = { kind: 'marked'; value: Choice } | { kind: 'blank' | 'multiple' | 'uncertain' }
export type Scan = { number: number; mark: Mark }[]
export type ReviewFlags = Record<number, 'multiple' | 'uncertain' | 'conflict'>

export function classifyMarks(fills: number[]): Mark {
  const marked = choices.filter(choice => fills[choice - 1] >= 0.58)
  if (marked.length > 1) return { kind: 'multiple' }
  const partial = choices.some(choice => choice !== marked[0] && fills[choice - 1] >= 0.25)
  if (marked.length === 1 && !partial) return { kind: 'marked', value: marked[0] }
  return { kind: partial ? 'uncertain' : 'blank' }
}

export function mergeOmrScan(answers: number[], previous: ReviewFlags, scan: Scan) {
  const next = [...answers]
  const flags = { ...previous }
  for (const { number, mark } of scan) {
    const index = number - 1
    if (index < 0 || index >= next.length) continue
    if (mark.kind === 'marked') {
      if (next[index] && next[index] !== mark.value) flags[number] = 'conflict'
      else {
        next[index] = mark.value
        delete flags[number]
      }
    } else if (mark.kind === 'multiple' || mark.kind === 'uncertain') {
      flags[number] = mark.kind
    }
  }
  return { answers: next, flags }
}

