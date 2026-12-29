type Membership = { student_id: string; joined_at?: string | null; left_at?: string | null; created_at?: string }

const seoulDay = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul'})

// DB timestamps represent instants. A lesson date is a Korean calendar day.
export function enrollmentDay(value?:string|null) {
  if (!value || !value.includes('T')) return value
  const timestamp=Date.parse(value)
  return Number.isFinite(timestamp) ? seoulDay.format(timestamp) : value.slice(0,10)
}

/** Historical records remain visible even when imported enrollment dates disagree. */
export function rosterAtDate<T extends Membership>(memberships: T[], date: string | null, recordedStudentIds: Iterable<string> = []): T[] {
  const recorded = new Set(recordedStudentIds)
  return memberships.filter(member => {
    if (recorded.has(member.student_id)) return true
    if (!date) return !member.left_at
    const joined = enrollmentDay(member.joined_at ?? member.created_at)
    const left = enrollmentDay(member.left_at)
    return (!joined || joined <= date) && (!left || left > date)
  })
}
