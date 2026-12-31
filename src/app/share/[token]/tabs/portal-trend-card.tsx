'use client'
import { ActionControl } from '@/components/ui/interaction'

import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { Card } from '../share-components'
import { deltaColor, PRESS, rateColor } from '../share-tokens'
import { Segmented } from '../share-ui'
import { fmtClassDiff, fmtDelta, type ScoreField } from '../share-utils'
import { SummaryChart } from '../summary-chart'
import type { CourseReportWeek } from '@/components/course/course-report-metrics'
import type { ShareModel } from '../use-share-model'

const labels = {reading: '모의고사', vocab: '단어', homework: '숙제'}

export function PortalTrendCard({summary, metrics, onSelect}: {
  metrics?: CourseReportWeek[]
  summary: ShareModel['periodSummary']
  onSelect: (weekId: string, field: ScoreField) => void
}) {
  const [picked, setPicked] = useState<ScoreField>('reading')
  const available = (['reading', 'vocab', 'homework'] as const).filter(key => summary[key]?.points.length)
  const field = available.includes(picked) ? picked : available[0]
  if (!field) return null

  const {points, latest, delta, mean, classDiff} = summary[field]!
  const result=field==='vocab'?metrics?.find(row=>row.weekId===points.at(-1)?.weekId)?.vocabResult:undefined
  const single = points.length === 1
  const homework = field === 'homework'
  const hasLine = points.some((p, i) => i > 0 && p.classAvg !== null && points[i - 1].classAvg !== null)
  const basis = homework ? '숙제 항목 완료율' : '최초 응시 정답률'
  const caption = basis + ' (%)' + (hasLine ? ' · 점선은 반 평균' : '')
  const select = (weekId: string) => onSelect(weekId, field)

  return <Card title={single?"최근 학습 결과":"학습 추이"} aside={points.length + '주 기록'}>
    {available.length > 1 && (
      <div role="group" aria-label="추이 항목" className="mb-3 [&>div]:w-full [&_button]:min-h-11 [&_button]:px-1">
        <Segmented<ScoreField> equalWidth value={field} options={available.map(value => ({value, label: labels[value]}))} onChange={setPicked}/>
      </div>
    )}
    {result && <p className="mb-2 text-lg font-bold tabular-nums text-[var(--share-blue-deep)]">
      {points.at(-1)?.label} · {result}
    </p>}
    <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 tabular-nums">
      <p className="flex items-baseline gap-2 text-[13px] font-semibold text-[var(--share-body2)]">
        {available.length === 1 && labels[field] + ' · '}{result?'첫 시험':'최근'} {homework ? '완료율' : '정답률'}
        <span className={result?"text-sm":"text-[30px] font-bold tracking-tight"} style={result?undefined:{color: rateColor(latest)}}>
          {latest}%
        </span>
      </p>
      {delta !== null && <span className="text-[12px] font-semibold" style={{color: deltaColor(delta)}}>
        직전 대비 {fmtDelta(delta)}
      </span>}
    </div>
    {single ? (
      <div className="flex flex-wrap items-center justify-between gap-x-2 text-[12px] text-[var(--share-muted)]">
        <span>{homework ? '숙제 항목 기준' : '최초 응시 기준'}</span>
        <ActionControl type="button" onClick={() => select(points[0].weekId)}
          className={PRESS + ' flex min-h-11 items-center font-bold text-[var(--share-blue-deep)]'}>
          {points[0].label} 기록 보기<ChevronRight size={15} aria-hidden/>
        </ActionControl>
      </div>
    ) : (
      <SummaryChart key={field} points={points} caption={caption} onSelectWeek={select}/>
    )}
    {(!single || classDiff !== null) && (
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 border-t border-[var(--share-line)] pt-3 text-[12px] font-semibold tabular-nums text-[var(--share-body2)]">
        {!single && <span>기간 평균 {mean}%</span>}
        {classDiff !== null && <span style={{color: deltaColor(classDiff)}}>{fmtClassDiff(classDiff)}</span>}
      </div>
    )}
  </Card>
}
