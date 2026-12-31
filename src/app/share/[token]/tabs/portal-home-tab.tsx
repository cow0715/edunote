'use client'
import { ActionControl } from '@/components/ui/interaction'

import type { ReactNode } from 'react'
import { CourseBoard } from '@/components/course/course-board'
import type { CourseReportWeek } from '@/components/course/course-report-metrics'
import { PortalTrendCard } from './portal-trend-card'
import { portalReport, reportDestination } from '../portal-report'
import type { ShareModel } from '../use-share-model'
import { CommentCard, PeriodSummaryCard, ThisWeekCard } from './home-tab'

export type PortalHomeData = {
  inlineRecords?:boolean
  clinic?:ReactNode
  cleanUrls?:boolean
  startTab?:string
  readerKey: string
  allowAuto: boolean
  weeks?:{examStates?:string[];checklist?:import('@/components/course/checklist-status').ChecklistStatus;value:string;label:string;status?:string;resources:boolean;date?:string;upcoming?:boolean}[]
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
  onResources, shortcuts, onAttendance, onRecord, onWeekly,
}: {
  model: ShareModel
  periodLabel: string
  guardianToken?: string
  home?: PortalHomeData
  tasks: ReactNode
  allowAuto: boolean
  onResources?: () => void
  shortcuts?: ReactNode
  onWeekly?: () => void
  onAttendance: () => void
  onRecord: (id: string, lesson: boolean) => void
}) {
  const parent = guardianToken !== undefined
  const {lesson, summary, course, prior} = portalReport(model, home?.metrics)
  const [current, ...previous] = model.commentFeed.filter(entry => entry.memo.trim())
    .sort((a,b) => (b.week.start_date ?? '').localeCompare(a.week.start_date ?? ''))
  const comments = current && <CommentCard key={current.week.id}
    memo={current.memo} date={current.week.start_date} older={previous}/>
  const period = course ? <PortalTrendCard metrics={home?.metrics} summary={summary} onSelect={(weekId, field) => {
    const row = home?.metrics?.find(item => item.weekId === weekId)
    onRecord(reportDestination(row, field, weekId), !parent && field === 'homework' && !!row?.homework)
  }}/> : <PeriodSummaryCard
    summary={summary} periodLabel={periodLabel} attendanceStreak={model.attendanceStreak}
    absentCount={model.attendance.length ? model.attendance.filter(a => a.status !== 'present').length : null}
    onGoHistory={onAttendance} onGoHistoryWeek={weekId => onRecord('history-' + weekId, false)}
  />
  const showLegacy = lesson && !home?.metrics?.some(row => row.weekId === lesson.week.id)
  return <div className="grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-2 md:gap-5">
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {!parent && tasks}
      {showLegacy && <ThisWeekCard report={lesson} periodLabel={periodLabel}/>}
      {parent && tasks}
      {parent&&!home?.inlineRecords&&!!home?.weeks?.length&&onWeekly&&<div className="grid grid-cols-2 gap-2">
        <ActionControl treatment="surface" className="min-h-13 rounded-[16px] bg-[var(--share-card)] text-[15px] font-bold text-[var(--share-blue-deep)]" onClick={onAttendance}>출결 내역 보기</ActionControl>
        <ActionControl treatment="primary" className="min-h-13 rounded-[16px] bg-[var(--share-blue-solid)] text-[15px] font-bold text-[var(--share-on-solid)]" onClick={onWeekly}>주간기록 보기</ActionControl>
      </div>}
      {parent&&home?.inlineRecords&&<ActionControl treatment="row" className="min-h-11 text-sm font-semibold text-[var(--share-blue-deep)]" onClick={onAttendance}>출결 내역 보기</ActionControl>}
      {parent && comments}
      {!parent && home?.secondary}
    </div>
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {!parent && shortcuts}
      <div className={'grid min-w-0 grid-cols-1 gap-3 empty:hidden' + (parent ? '' : ' order-1 md:order-none')}>
        {(parent || !course || !home?.weeks?.length) && period}
        {prior && <PeriodSummaryCard
          summary={prior} periodLabel="기존 수업" attendanceStreak={0} absentCount={null}
          onGoHistory={onAttendance} onGoHistoryWeek={weekId => onRecord('history-' + weekId, false)}
        />}
      </div>
      {parent && home?.secondary}
      {!parent && comments && <div className="order-2">{comments}</div>}
      {home?.readerKey && <CourseBoard guardianToken={guardianToken} readerKey={home.readerKey}
        allowAuto={home.allowAuto && allowAuto} onResources={parent?onResources:undefined}/>}
    </div>
    {home?.footer}
  </div>
}
