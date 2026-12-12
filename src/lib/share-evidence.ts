import type { AnalysisPoint, AnalysisType } from './share-analysis'

export type ResultEvidence = {
  label: string
  explanation: string
  comparison: 'higher' | 'lower' | null
}

/** Wilson 95% interval: uncertainty in observed responses, not calibrated ability. */
function interval(points: AnalysisPoint[]) {
  const n = points.reduce((sum, point) => sum + point.total, 0)
  const correct = points.reduce((sum, point) => sum + point.correct, 0)
  if (!n) return { low: 0, high: 1, correct, n }
  const z = 1.959963984540054
  const p = correct / n
  const denominator = 1 + z * z / n
  const centre = (p + z * z / (2 * n)) / denominator
  const margin = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denominator
  return { low: centre - margin, high: centre + margin, correct, n }
}

export function describeResultEvidence(type: Pick<AnalysisType, 'points'>): ResultEvidence {
  const points = type.points
  if (!points.length) return { label: '기록 없음', explanation: '문항별 결과가 등록되면 보여드려요.', comparison: null }
  const latest = points.at(-1)!
  const middle = Math.ceil(points.length / 2)
  const before = interval(points.slice(0, middle))
  const after = interval(points.slice(middle))
  // Two observed appearances per side prevent a single test driving a trend label.
  // Non-overlap is a conservative screening rule, not a significance test or causal claim.
  const comparable = middle >= 2 && points.length - middle >= 2
  const comparison = comparable && after.low > before.high ? 'higher'
    : comparable && after.high < before.low ? 'lower' : null
  if (comparison) return {
    label: comparison === 'higher' ? '최근 정답이 늘었어요' : '최근 결과를 다시 확인해요',
    explanation: `앞 ${middle}회 ${before.correct}/${before.n}문항 정답 → 뒤 ${points.length - middle}회 ${after.correct}/${after.n}문항 정답. 시험 난도는 보정하지 않은 기록이에요.`,
    comparison,
  }
  const recent = points.slice(-3)
  const wrongAppearances = recent.filter(point => point.correct < point.total).length
  if (wrongAppearances >= 2) return {
    label: '오답이 반복됐어요',
    explanation: `최근 ${recent.length}회 출제 중 ${wrongAppearances}회에서 오답이 있었어요.`, comparison: null,
  }
  if (latest.correct === latest.total) return {
    label: '최근 출제는 모두 정답',
    explanation: `최근 출제에서 ${latest.total}문항을 모두 맞혔어요. 적은 문항으로 숙련을 확정하지 않아요.`, comparison: null,
  }
  return { label: '이번 오답부터 복습해요', explanation: `최근 출제에서 ${latest.total}문항 중 ${latest.total - latest.correct}문항을 틀렸어요.`, comparison: null }
}
