'use client'
import { ViewStatus } from '@/components/ui/view-status'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { ReportPicker } from '@/components/course/report-picker'

export const CourseRecordTarget = createContext<{id: string | null; weekId?:string; hasResources?:boolean; compact?:boolean; onPick?: (id: string) => void}>({id:null})
export function LessonMaterials({children}:{children:ReactNode}){
  const target=useContext(CourseRecordTarget)
  return target.weekId&&!target.hasResources?<ViewStatus className="text-sm text-[var(--share-body2)]">이 주차에 등록된 수업 자료가 없어요.</ViewStatus>:children
}

export function WeekContent({id,children}:{id:string;children:ReactNode}){
  const {weekId}=useContext(CourseRecordTarget)
  return !weekId||weekId===id ? children : null
}

type Entry = {weekId?:string; id: string; label: string; content: ReactNode; extra?: ReactNode}

// Keep the week chosen on the home graph, even if it is far outside the latest few weeks.
export function CourseRecords({title, entries, children}: {title: string; entries: Entry[]; children?: ReactNode}) {
  const target = useContext(CourseRecordTarget)
  const [picked, setPicked] = useState(target.id)
  const scoped=target.weekId && entries.some(row=>row.weekId)
  const available=scoped?entries.filter(row=>row.weekId===target.weekId):entries
  const active = available.find(r => target.onPick && r.id === target.id) ?? available.find(r=>r.id===picked) ?? available[0]
  if (!active && scoped && target.compact) return null
  if (!active && scoped) return <section className="rounded-2xl bg-[var(--share-card)] p-4 text-sm"><h2 className="font-bold">{title.split(' · ')[0]}</h2><p className="mt-2 text-[var(--share-body2)]">이 주차에 표시할 기록이 없어요.</p></section>
  if (!active) return null
  function pick(id:string) {
    setPicked(id)
    target.onPick?.(id)
  }
  return <section className="grid min-w-0 grid-cols-1 gap-2">
    <div className="flex min-h-12 items-center justify-between gap-2 px-2">
      <h2 className="min-w-0 text-[15px] font-extrabold">{scoped?title.split(' · ')[0]:title}</h2>
      {available.length > 1 && <ReportPicker title={title + ' 선택'} compact className="max-w-[53%]"
        value={active.id} options={available.map(({ id, label }) => ({ value: id, label }))}
        onPick={pick} />}
    </div>
    <div className="min-w-0"><div key={active.id} className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150">{active.content}</div>
      {children && <details className="mt-2 rounded-panel bg-[var(--share-card)] px-5 open:pb-4">
        <summary className="min-h-12 cursor-pointer content-center text-sm font-semibold text-[var(--share-blue-deep)]">오답 상세</summary>
        {active.extra}
        <CourseRecordTarget.Provider value={{id:active.id,onPick:pick,weekId:target.weekId}}>
          {children}
        </CourseRecordTarget.Provider>
      </details>}
    </div>
  </section>
}
