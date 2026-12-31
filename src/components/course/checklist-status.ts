type Receipt = { checks?: number; submitted: boolean; completed: string[]; remaining: string[] }

// An assigned checklist exists before its first receipt. Never count an
// unsubmitted assignment as a zero score or a missed paper deadline.
export function checklistStatus(count: number, receipt?: Receipt) {
  // An untouched legacy no-show can still be replaced by the student's first submission.
  if (!receipt || (!receipt.submitted && receipt.checks === 0 && !receipt.completed.length && !receipt.remaining.length)) return { state: 'pending', count, remaining: count, label: count+'개 · 제출 전' } as const
  if (!receipt.submitted) return { state: 'review', count, remaining: 0, label: '선생님 확인 중' } as const
  const remaining = receipt.remaining.length
  const total = receipt.completed.length + remaining
  return remaining
    ? { state: 'partial', count: total, remaining, label: remaining+'개 남음' } as const
    : { state: 'done', count: total, remaining, label: total+'개 완료' } as const
}
export type ChecklistStatus = ReturnType<typeof checklistStatus>
