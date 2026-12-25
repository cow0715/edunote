'use client'

import type { ReactNode } from 'react'
import { BookOpen, BookOpenCheck, FolderOpen } from 'lucide-react'
import { CourseBoard } from '@/components/course/course-board'
import type { CourseReportWeek } from '@/components/course/course-report-metrics'
import { PortalTrendCard } from './portal-trend-card'
import { portalReport, reportDestination } from '../portal-report'
import { PRESS, CARD_CLASS } from '../share-tokens'
import type { ShareModel } from '../use-share-model'
import { CommentCard, PeriodSummaryCard, ThisWeekCard } from './home-tab'

export type PortalHomeData = {
  cleanUrls?:boolean
  startTab?:string
  readerKey: string
  allowAuto: boolean
  weeks?:{value:string;label:string;status?:string;resources:boolean}[]
  pendingExams?:ReactNode
  focusWeek?:string
  metrics?: CourseReportWeek[]
  secondary: ReactNode
  authenticatedParent?:boolean
  switchChild?:ReactNode
  footer: ReactNode
}

export function PortalHomeTab({
  model, periodLabel, guardianToken, home, tasks, allowAuto,
  onResources, onVocab, onWrongNote, onAttendance, onRecord,
}: {
  model: ShareModel
  periodLabel: string
  guardianToken?: string
  home?: PortalHomeData
  tasks: ReactNode
  allowAuto: boolean
  onResources?: () => void
  onVocab: () => void
  onWrongNote: () => void
  onAttendance: () => void
  onRecord: (id: string, lesson: boolean) => void
}) {
  const parent = guardianToken !== undefined
  const {lesson, summary, course, prior} = portalReport(model, home?.metrics)
  const [current, ...previous] = model.commentFeed.filter(entry => entry.memo.trim())
    .sort((a,b) => (b.week.start_date ?? '').localeCompare(a.week.start_date ?? ''))
  const comments = current && <CommentCard key={current.week.id}
    memo={current.memo} date={current.week.start_date} older={previous}/>
  const period = course ? <PortalTrendCard summary={summary} onSelect={(weekId, field) => {
    const row = home?.metrics?.find(item => item.weekId === weekId)
    onRecord(reportDestination(row, field, weekId), !parent && field === 'homework' && !!row?.homework)
  }}/> : <PeriodSummaryCard
    summary={summary} periodLabel={periodLabel} attendanceStreak={model.attendanceStreak}
    absentCount={model.attendance.length ? model.attendance.filter(a => a.status !== 'present').length : null}
    onGoHistory={onAttendance} onGoHistoryWeek={weekId => onRecord('history-' + weekId, false)}
  />
  const shortcuts = !parent && <nav aria-label="학습 바로가기"
    className={`${CARD_CLASS} flex items-center divide-x divide-[var(--share-line-strong)] py-3 [&>button]:flex [&>button]:min-h-12 [&>button]:flex-1 [&>button]:flex-col [&>button]:items-center [&>button]:justify-center [&>button]:gap-1.5 [&>button]:text-[13px] [&>button]:font-bold`}>
    <button className={PRESS} onClick={onVocab}><BookOpen size={19} aria-hidden/>단어장</button>
    <button className={PRESS} onClick={onWrongNote}><BookOpenCheck size={19} aria-hidden/>오답노트</button>
    {home && <button className={PRESS} onClick={onResources}><FolderOpen size={19} aria-hidden/>자료실</button>}
  </nav>
  const showLegacy = lesson && !home?.metrics?.some(row => row.weekId === lesson.week.id)
  return <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 md:gap-5">
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {showLegacy && <ThisWeekCard report={lesson} periodLabel={periodLabel}/>}
      {tasks}
      {shortcuts}
      {parent && comments}
      {home?.secondary}
    </div>
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <div className={'grid min-w-0 grid-cols-1 gap-3 empty:hidden' + (parent ? '' : ' order-1 md:order-none')}>
        {(parent || !course || !home?.weeks?.length) && period}
        {prior && <PeriodSummaryCard
          summary={prior} periodLabel="기존 수업" attendanceStreak={0} absentCount={null}
          onGoHistory={onAttendance} onGoHistoryWeek={weekId => onRecord('history-' + weekId, false)}
        />}
      </div>
      {!parent && comments && <div className="order-2">{comments}</div>}
      {home?.readerKey && <CourseBoard guardianToken={guardianToken} readerKey={home.readerKey}
        allowAuto={home.allowAuto && allowAuto} onResources={parent ? onResources : undefined}/>}
    </div>
    {home?.footer}
  </div>
}
