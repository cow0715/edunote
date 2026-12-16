export type LearningMode = 'legacy' | 'csat'

// A share token covers historical terms too. Never unlock a mixed history on a link alone.
export function legacyOnly(rows: readonly { class: { learning_mode?: string | null } | null }[]) {
  return rows.length > 0 && rows.every(row => row.class?.learning_mode === 'legacy')
}
