export type CrossLearningRow = {
  student: number; period: number; tag_id: string | null; tag: string | null
  category: string | null; question_style: string; period_start: string
  period_type: string; is_current: boolean; grade_level: number | null
  n: number; correct: number; weeks: number; wrong_weeks: number; parents: number
  recent_n: number; recent_wrong: number; peer_covered: number
  expected: number | null; matched_rate: number | null; min_peers: number
  last_seen: string; max_week_n: number
}

export const RESPONSE_LABELS: Record<string, string> = {
  objective: '객관식', subjective: '서술형', multi_select: '복수정답', ox: 'OX 교정형', find_error: '오류교정',
}

/** Exploratory preview rules. Not mastery labels, causal diagnoses, or significance tests. */
export function buildCrossLearningInsight(rows: CrossLearningRow[]) {
  const supported = (row: CrossLearningRow) => !!row.tag && row.n >= 10 && row.parents >= 6 && row.weeks >= 3
  const covered = (row: CrossLearningRow) => row.peer_covered >= row.n * .8 && row.expected !== null && row.matched_rate !== null
  const gap = (row: CrossLearningRow) => covered(row) ? row.matched_rate! - row.expected! : null
  const comparable = rows.filter(row => supported(row) && covered(row))
  // One corrected response must not alone remove the 15pp candidate difference.
  // A single remaining recent error is not enough to support the main recommendation.
  const priorities = comparable.filter(row => row.recent_wrong >= 2 && row.wrong_weeks >= 2 && row.max_week_n <= row.n / 2 && gap(row)! + 100 / row.peer_covered <= -15)
    .sort((a, b) => gap(a)! - gap(b)! || b.parents - a.parents)
  const common = comparable.filter(row => row.correct / row.n < .6 && gap(row)! >= -5 && row.recent_wrong > 0)
    .sort((a, b) => b.wrong_weeks - a.wrong_weeks || b.parents - a.parents)
  const strengths = comparable.filter(row => row.correct / row.n >= .8 && gap(row)! >= 0 && row.recent_n >= 3 && row.recent_wrong === 0)
    .sort((a, b) => b.weeks - a.weeks || b.n - a.n)
  const recentClear = rows.filter(row => supported(row) && row.wrong_weeks >= 2 && row.recent_n > 0 && row.recent_wrong === 0 && !strengths.includes(row))
  const classified = new Set([...priorities, ...common, ...strengths, ...recentClear])
  return {
    priorities, common, strengths, recentClear,
    limited: rows.filter(row => !!row.tag && !supported(row)),
    other: rows.filter(row => !!row.tag && supported(row) && !classified.has(row)),
    untagged: rows.filter(row => !row.tag).reduce((sum, row) => sum + row.n, 0),
    gap,
  }
}
