'use client'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { ReportPicker } from '@/components/course/report-picker'

export const CourseRecordTarget = createContext<{id: string | null; onPick?: (id: string) => void}>({id:null})
type Entry = {id: string; label: string; content: ReactNode; extra?: ReactNode}

// Keep the week chosen on the home graph, even if it is far outside the latest few weeks.
export function CourseRecords({title, entries, children}: {title: string; entries: Entry[]; children?: ReactNode}) {
  const target = useContext(CourseRecordTarget)
  const [picked, setPicked] = useState(target.id)
  const active = entries.find(r => r.id === picked) ?? entries[0]
  if (!active) return null
  return <section className="grid min-w-0 grid-cols-1 gap-2">
    <div className="flex min-h-11 items-center justify-between gap-2">
      <h2 className="min-w-0 text-[15px] font-extrabold">{title}</h2>
      {entries.length > 1 && <ReportPicker title={title + ' 선택'} compact className="max-w-[53%]"
        value={active.id} options={entries.map(({ id, label }) => ({ value: id, label }))}
        onPick={id => { setPicked(id); target.onPick?.(id) }} />}
    </div>
    <div key={active.id} className="min-w-0">{active.content}
      {children && <details className="mt-1 px-1">
        <summary className="text-sm font-semibold text-[var(--share-blue-deep)]">재시험 및 오답 상세</summary>
        {active.extra}
        {children}
      </details>}
    </div>
  </section>
}
