'use client'
import { ActionControl } from '@/components/ui/interaction'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { LearningLink as Link } from '@/components/course/learning-link'
import { BookOpenCheck, ChevronRight } from 'lucide-react'
import { CourseRecords } from './course-records'
import { Card, SURFACE_CLASS } from '@/app/share/[token]/share-components'
import { PRESS } from '@/app/share/[token]/share-tokens'

// Only the student portal supplies navigation. The server still controls the actual note contents.
export const CourseNoteContext = createContext<{
  limit?: number
  more?: (limit:number)=>void
  type: string | null
  open: (type: string) => void
  clear: () => void
} | null>(null)

type NoteExam = {
  id: string
  title: string
  week?: number
  retry?: {label:string; remaining:number[]} | null
  practiceHref?: string
  rows: { type: string; label: string; tagId?: string; number: number; item: ReactNode }[]
}

export function CourseNoteList({exams, periodId}: {exams: NoteExam[]; periodId?: string}) {
  const note = useContext(CourseNoteContext)
  const type = note?.type
  const [remainingOnly,setRemainingOnly]=useState<string|null>(null)
  const [localLimit, setLimit] = useState(4)
  const limit = note?.limit ?? localLimit
  const shown = exams.map(exam => ({
    ...exam, rows: type ? exam.rows.filter(row => row.type === type) : exam.rows,
  })).filter(exam => exam.rows.length > 0)
  const count = shown.reduce((sum, exam) => sum + exam.rows.length, 0)
  const playable = shown.reduce((sum, exam) => sum + (exam.practiceHref ? exam.rows.length : 0), 0)
  if (!type || !note) {
    if (!count) return <Card title="모의고사 오답노트"><p className="text-sm">이 기간에는 틀린 문제가 없어요.</p></Card>
    return <CourseRecords title="모의고사 오답노트" entries={shown.map(exam => ({
      id: 'note-' + exam.id,
      label: [exam.week != null ? exam.week + '주차' : null, exam.title, '오답 ' + exam.rows.length + '개'].filter(Boolean).join(' · '),
      content: <Card>
        <h3 data-study-guide="record" className="text-[15px] font-bold [overflow-wrap:anywhere]">{exam.title}</h3>
        {exam.retry && <div className="mt-3">
          <p className="learner-summary mb-4">{exam.retry.remaining.length?<><span className="text-[var(--share-blue-deep)]">{exam.retry.remaining.length}문제</span> 남았어요</>:'복습을 모두 마쳤어요'}</p>
          <div aria-hidden className="mb-3 h-2 overflow-hidden rounded-full bg-[var(--share-line-strong)]">
            <div className="h-full rounded-full bg-[var(--share-blue)]" style={{width:(100-100*exam.retry.remaining.length/exam.rows.length)+'%'}}/>
          </div>
          <p className="text-[13px] font-medium text-[var(--share-body2)]">
            최초 오답 {exam.rows.length}개 · {exam.retry.label}
          </p>
          {exam.retry.remaining.length > 0 && <Link data-study-guide="remaining" href={'/course/task/omr/'+exam.id} prefetch={false}
            className={`${PRESS} mt-3 flex min-h-12 items-center justify-center rounded-[14px] bg-[var(--share-blue-solid)] text-[15px] font-bold text-[var(--share-on-solid)]`}>
            남은 오답 다시 풀기
          </Link>}
          {exam.practiceHref && <p className="mt-4 text-xs font-semibold text-[var(--share-body2)]">다시 풀어 맞히면 복습률에 반영돼요. 최초 점수는 그대로예요.</p>}
        </div>}
        {exam.practiceHref && exam.rows.length > 1 && <Link prefetch={false} scroll={false} href={exam.practiceHref}
          className={`${PRESS} mt-1 flex min-h-11 items-center justify-center text-sm font-medium text-[var(--share-body2)] underline underline-offset-4`}>
          최초 오답 {exam.rows.length}개 연습하기
        </Link>}
        {!!exam.retry?.remaining.length && exam.retry.remaining.length<exam.rows.length && <ActionControl type="button" aria-pressed={remainingOnly===exam.id} onClick={()=>setRemainingOnly(remainingOnly===exam.id?null:exam.id)}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--share-box-on-card)] px-3 text-[13px] font-bold aria-pressed:text-[var(--share-blue-deep)]">
          <span aria-hidden>{remainingOnly===exam.id?'✓':'○'}</span>남은 문제만 보기 · {exam.retry.remaining.length}개
        </ActionControl>}
        <ul className="mt-2 divide-y divide-[var(--share-line)]">
          {exam.rows.filter(row=>remainingOnly!==exam.id||!exam.retry?.remaining.length||exam.retry.remaining.includes(row.number)).map(row => <li key={row.number}>{row.item}</li>)}
        </ul>
      </Card>,
    }))}/>
  }
  const selected = shown[0]?.rows[0]
  const filter: Record<string,string> = selected?.tagId ? {tagId:selected.tagId} : {type}
  return <section className="grid min-w-0 grid-cols-1 gap-3">
    <Card>
      <div className="flex items-center justify-between gap-2">
        <h2 className="min-w-0 text-[16px] min-[365px]:text-[18px] font-extrabold break-keep [overflow-wrap:anywhere]">{selected?.label ?? '유형별'} 오답노트</h2>
        <ActionControl type="button" className={`${PRESS} -my-2 flex min-h-11 shrink-0 items-center text-[13px] font-bold text-[var(--share-blue-deep)]`}
          onClick={note.clear}>전체 보기<ChevronRight size={15} aria-hidden="true"/></ActionControl>
      </div>
      <p className="mt-1 text-[13px] text-[var(--share-body2)]">처음 틀린 문제 {count}개</p>
      {playable > 0 && <p className="mt-1 text-xs text-[var(--share-body2)]">다시 풀어 맞히면 복습률에 반영돼요. 최초 점수는 그대로예요.</p>}
      {playable > 0 && <Link prefetch={false} scroll={false}
        href={'/course/practice/type?' + new URLSearchParams({...filter, ...(periodId ? {periodId} : {})})}
        className={`${PRESS} mt-4 flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-[var(--share-blue-solid)] px-3 text-[14px] font-bold text-[var(--share-on-solid)]`}>
        <BookOpenCheck size={17} aria-hidden="true"/>{playable < count ? '문제지가 있는 ' : ''}{playable}문제 연습하기
      </Link>}
    </Card>
    <div className={`${SURFACE_CLASS} divide-y divide-[var(--share-line-strong)] px-4`}>
      {shown.slice(0,limit).map(exam => <article key={exam.id} className="py-2">
        <h3 className="pt-1.5 text-[13px] font-bold text-[var(--share-body2)] [overflow-wrap:anywhere]">{exam.title}</h3>
        <ul className="divide-y divide-[var(--share-line)]">
          {exam.rows.map(row => <li key={row.number}>{row.item}</li>)}
        </ul>
      </article>)}
      {shown.length > limit && <ActionControl type="button" className={`${PRESS} min-h-12 w-full text-sm font-bold text-[var(--share-blue-deep)]`}
        onClick={() => (note?.more ?? setLimit)(limit + 6)}>지난 시험 {Math.min(6,shown.length - limit)}회 더 보기</ActionControl>}
    </div>
  </section>
}
