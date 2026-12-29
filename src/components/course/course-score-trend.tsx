'use client'
import { ActionControl } from '@/components/ui/interaction'
import { reviewLabel } from '@/lib/mock-retries'

import { LearningLink as Link } from '@/components/course/learning-link'
import { ChartNoAxesCombined, ChevronRight, CircleCheck } from 'lucide-react'
import { CourseRecordTarget } from './course-records'
import { useContext, useId, useLayoutEffect, useRef, useState } from 'react'
import { Card } from '@/app/share/[token]/share-components'
import { PRESS, PRESS_ROW, T } from '@/app/share/[token]/share-tokens'
import { Chevron } from '@/app/share/[token]/share-ui'
import { fmtWeekLabel } from '@/app/share/[token]/share-utils'
import { SummaryChart } from '@/app/share/[token]/summary-chart'

type ExamScore = {
  id: string
  title: string
  score: number
  total: number
  week?: number
  date?: string
  review?: {
    groups: { type: string; numbers: number[]; href?: string }[]
    retry?: { round: number; remaining: number[]; href?: string }
  } | null
}

function examWhen({ week, date }: ExamScore) {
  const day = date ? fmtWeekLabel({start_date: date, week_number: week ?? 0}) : ''
  return [week != null && `${week}주차`, day].filter(Boolean).join(' · ')
}

export function CourseScoreTrend({ newestFirst }: { newestFirst: readonly ExamScore[] }) {
  const scores = newestFirst.filter(exam => exam.total > 0)
  if (!scores.length) return null
  return <ScoreOverview key={scores[0].id} scores={scores}/>
}

function ScoreOverview({ scores }: { scores: ExamScore[] }) {
  const record = useContext(CourseRecordTarget)
  const [localId, setLocalId] = useState(scores[0].id)
  const linked = record.id?.startsWith('mock-') && record.onPick
  const selectedId = linked ? record.id?.slice(5) : localId
  function setSelectedId(id:string) {
    if (linked) linked('mock-'+id)
    else setLocalId(id)
  }
  const [open, setOpen] = useState(false)
  const [showTrend, setShowTrend] = useState(false)
  const historyId = useId()
  const chartId = useId()
  const chart = useRef<HTMLDivElement>(null)
  const returnToChart = useRef(false)
  const index = Math.max(0, scores.findIndex(exam => exam.id === selectedId))
  const exam = scores[index]
  const previous = scores[index + 1]
  const delta = previous?.total === exam.total ? exam.score - previous.score : null
  const sameTotal = scores.every(score => score.total === exam.total)
  const when = examWhen(exam)
  const { review } = exam

  // 목록에서 화면 밖의 회차를 골라도 선택한 점과 키보드 포커스를 함께 옮긴다.
  useLayoutEffect(() => {
    if (open || !returnToChart.current) return
    returnToChart.current = false
    const point = chart.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')
    point?.focus({preventScroll: true})
    point?.scrollIntoView?.({block: 'nearest', inline: 'nearest', behavior: 'instant'})
  }, [open])

  const points = scores.map(({id, title, week, date, score, total}, i) => {
    const rate = score / total * 100
    return {
      weekId: id, label: title, rate, classAvg: null,
      date: date || week != null
        ? fmtWeekLabel({start_date: date || null, week_number: week ?? 0})
        : `${scores.length - i}회`,
      valueLabel: sameTotal ? String(score) : `${Math.round(rate)}%`,
      accessibleValue: `${total}점 만점에 ${score}점`,
    }
  }).reverse()

  return <div className="grid min-w-0 grid-cols-1 gap-3">
    <Card>
      <div className="-my-2 flex min-h-11 items-center justify-between gap-2">
        <h2 className="min-w-0 text-[15px] font-extrabold">{when || '모의고사 성적'}</h2>
        {scores.length > 1 && <ActionControl type="button" aria-expanded={showTrend} aria-controls={chartId}
          className={`${PRESS} -mr-2 inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-[13px] font-bold text-[var(--share-blue-deep)] md:hidden`}
          onClick={() => { setOpen(false); setShowTrend(value => !value) }}>
          <ChartNoAxesCombined size={16} aria-hidden="true"/>지난 성적 <Chevron open={showTrend}/>
        </ActionControl>}
        {scores.length > 1 && <ActionControl type="button" aria-expanded={open} aria-controls={historyId}
          className={`${PRESS} -mr-2 hidden min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-2 text-[13px] font-semibold text-[var(--share-body2)] md:inline-flex`}
          onClick={() => setOpen(value => !value)}>
          전체 {scores.length}회 <Chevron open={open}/>
        </ActionControl>}
      </div>
      <div role="status" aria-atomic="true" className={record.weekId?'sr-only':'mt-3'}>
        <span className="sr-only">{when}</span>
        <p className="text-[13px] font-medium text-[var(--share-body2)] [overflow-wrap:anywhere]">{exam.title}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5 tabular-nums">
          <span className="whitespace-nowrap text-[32px] font-extrabold leading-tight tracking-[-0.025em]">
            {exam.score}점 <span className="text-[14px] font-medium text-[var(--share-muted)]">/ {exam.total}점</span>
          </span>
          {delta !== null && <span className="whitespace-nowrap text-[13px] font-semibold text-[var(--share-body2)]">
            {delta === 0 ? '지난 시험과 같아요' : <>지난번보다 <b style={{color: delta > 0 ? T.blueDeep : T.redDeep}}>{Math.abs(delta)}점 {delta > 0 ? '상승' : '하락'}</b></>}
          </span>}
        </div>
      </div>
      {scores.length > 1 && <div ref={chart} id={chartId} className={showTrend ? 'mt-2' : 'mt-2 hidden md:block'}>
        <SummaryChart compact={sameTotal} points={points} selectedWeekId={exam.id} onSelectWeek={id => { setSelectedId(id); setOpen(false) }}
          caption={sameTotal ? `회차별 점수 · ${exam.total}점 만점` : '회차별 득점률 · 각 시험 만점 기준'}/>
        <ActionControl type="button" aria-expanded={open} aria-controls={historyId}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[13px] font-bold text-[var(--share-body2)] md:hidden"
          onClick={() => setOpen(value => !value)}>
          {open ? '목록 접기' : '시험 목록 보기'} <Chevron open={open}/>
        </ActionControl>
      </div>}

      <div id={historyId}>
        {open && <ol aria-label="전체 모의고사 성적" className="-mx-2 mt-3 max-h-64 overflow-y-auto overscroll-contain">
          {scores.map(row => {
            const active = row.id === exam.id
            const label = examWhen(row)
            return <li key={row.id}>
              <ActionControl treatment="row" type="button" aria-current={active ? 'true' : undefined}
                className={`${PRESS_ROW} flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-2 py-2.5 text-left text-[13px] focus-visible:-outline-offset-2`}
                style={active ? {background: T.blueBg, color: T.blueDeep} : {color: T.body}}
                onClick={() => {
                  returnToChart.current = true
                  setSelectedId(row.id)
                  setShowTrend(true)
                  setOpen(false)
                }}>
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">
                  {label && <span className="block text-[11px] text-[var(--share-muted)] tabular-nums">{label}</span>}
                  {row.title}
                </span>
                <b className="shrink-0 whitespace-nowrap tabular-nums">{row.score}/{row.total}점</b>
              </ActionControl>
            </li>
          })}
        </ol>}
      </div>

      {review === null && <p className="mt-4 flex items-center gap-2 border-t border-[var(--share-line)] pt-4 text-sm font-bold text-[var(--share-blue-deep)]">
        <CircleCheck size={18} aria-hidden="true"/>이번 시험은 모두 맞혔어요.
      </p>}
      {review && <ExamMistakes key={exam.id} review={review}/>}
    </Card>
  </div>
}

type Review = NonNullable<ExamScore['review']>

function ExamMistakes({review}: {review: Review}) {
  const {groups, retry} = review
  const [showOriginal, setShowOriginal] = useState(false)
  const total = groups.reduce((sum, row) => sum + row.numbers.length, 0)
  const followUp = retry && retry.round > 1 && retry.remaining.length > 0
  // 복습으로 맞힌 문항은 원래 오답 목록에만 남긴다.
  const pending = followUp ? groups.map(({type, numbers}) => ({
    type, numbers: numbers.filter(n => retry.remaining.includes(n)),
  })).filter(row => row.numbers.length > 0) : null

  return <section className="mt-4 border-t border-[var(--share-line)] pt-4">
    {retry && <p className="mb-2 text-sm font-bold">{reviewLabel(total,retry.remaining.length)}</p>}
    <h3 className="mb-1 text-[15px] font-extrabold">
      {followUp
        ? retry.href ? `다시 풀 문제 ${retry.remaining.length}개` : `남은 문제 ${retry.remaining.length}개`
        : `${retry && !retry.remaining.length ? '처음 틀린 문제' : '틀린 문제'} ${total}개`}
    </h3>
    <MistakeGroups groups={pending ?? groups}/>
    {retry && (retry.remaining.length === 0
      ? <p className="mt-2 flex min-h-11 items-center gap-2 rounded-[14px] bg-[var(--share-blue-bg)] px-3 text-sm font-bold text-[var(--share-blue-deep)]">
          <CircleCheck size={17} aria-hidden="true"/>오답 복습 완료
        </p>
      : retry.href
        ? <Link prefetch={false} href={retry.href}
            className={`${PRESS} mt-3 flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-[var(--share-blue-solid)] px-3 text-[15px] font-bold text-[var(--share-on-solid)]`}>
            남은 오답 다시 풀기 · {retry.remaining.length}문제
          </Link>
        : !followUp && <p className="mt-3 text-sm font-bold text-[var(--share-body2)]">남은 문제 {retry.remaining.length}개</p>
    )}
    {followUp && <>
      <ActionControl type="button" aria-expanded={showOriginal} onClick={() => setShowOriginal(value => !value)}
        className="mt-2 flex min-h-11 w-full items-center justify-center gap-1.5 text-[13px] font-bold text-[var(--share-body2)]">
        처음 틀린 문제 {total}개 {showOriginal ? '접기' : '보기'} <Chevron open={showOriginal}/>
      </ActionControl>
      {showOriginal && <MistakeGroups groups={groups} showAll/>}
    </>}
  </section>
}

function MistakeGroups({groups, showAll = false}: {groups: Review['groups']; showAll?: boolean}) {
  const [expanded, setExpanded] = useState(false)
  const shown = expanded || showAll ? groups : groups.slice(0, 3)
  return <>
    <ul className="divide-y divide-[var(--share-line)]">
      {shown.map(({type, numbers, href}) => {
        const row = <>
          <b className="min-w-0 flex-1 break-keep text-[14px] [overflow-wrap:anywhere]">{type}</b>
          <span className="max-w-[54%] text-right text-[13px] font-medium tabular-nums text-[var(--share-body2)] [overflow-wrap:anywhere]">
            {numbers.map(n => n + '번').join(', ')}
          </span>
          {href && <span className="inline-flex shrink-0 items-center text-[13px] font-bold text-[var(--share-blue-deep)]">
            복습하기<ChevronRight size={14} aria-hidden="true"/>
          </span>}
        </>
        const style = 'flex min-h-11 items-center gap-2 py-2'
        return <li key={type}>{href
          ? <Link scroll={false} prefetch={false} href={href} className={`${PRESS_ROW} ${style}`}>{row}</Link>
          : <div className={style}>{row}</div>}
        </li>
      })}
    </ul>
    {!showAll && groups.length > 3 && <ActionControl type="button" aria-expanded={expanded}
      className="flex min-h-11 w-full items-center justify-center gap-1.5 text-[13px] font-bold text-[var(--share-body2)]"
      onClick={() => setExpanded(!expanded)}>
      {expanded ? '접기' : '나머지 ' + (groups.length - 3) + '개 유형 보기'} <Chevron open={expanded}/>
    </ActionControl>}
  </>
}
