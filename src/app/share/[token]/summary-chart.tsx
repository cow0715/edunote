'use client'
import { ActionControl } from '@/components/ui/interaction'

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { T } from './share-tokens'
import type { SummaryPoint } from './use-share-model'

const COLUMN = 48
type ChartProps = {
  points: (SummaryPoint & { valueLabel?: string; accessibleValue?: string })[]
  caption: string
  onSelectWeek: (weekId: string) => void
  selectedWeekId?: string
  drawLine?: boolean
  compact?: boolean
}

export function SummaryChart(props: ChartProps) {
  const {points} = props
  if (!points.length) return null
  // 기간이 바뀌면 직전에 보던 스크롤 위치 대신 새 기간의 최신 기록에서 시작한다.
  return <Series key={points[0].weekId + ':' + points.at(-1)!.weekId} {...props}/>
}

function Series({points, caption, onSelectWeek, selectedWeekId, drawLine, compact}: ChartProps) {
  const viewport = useRef<HTMLDivElement>(null)
  const drag = useRef<{id: number; x: number; left: number; moved: boolean} | null>(null)
  const skipClick = useRef(false)
  const [viewWidth, setViewWidth] = useState(0)
  const [offset, setOffset] = useState(0)
  const capacity = viewWidth ? Math.max(1, Math.floor(viewWidth / COLUMN)) : points.length
  const visible = Math.min(capacity, points.length)
  const limit = points.length - visible
  const start = Math.max(0, limit - offset)

  useLayoutEffect(() => {
    const el = viewport.current
    if (!el || typeof ResizeObserver === 'undefined') return
    // 열린 상세 패널과 화면 회전도 반영한다. 한 화면에는 온전한 열만 넣는다.
    const observer = new ResizeObserver(() => {
      if (el.clientWidth) setViewWidth(el.clientWidth)
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  function move(first: number) {
    const el = viewport.current
    if (!el) return
    // RTL 스크롤 원점은 오른쪽(최신)이고, 데이터와 버튼 순서는 과거부터다.
    const distance = limit - Math.min(limit, Math.max(0, first))
    el.scrollTo({left: -distance * el.scrollWidth / points.length,
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'})
  }

  // 터치와 트랙패드는 브라우저의 관성 스크롤에 맡긴다. 마우스는 클릭과 드래그를 구별한다.
  function begin(event: PointerEvent<HTMLDivElement>) {
    skipClick.current = false
    drag.current = limit && event.pointerType === 'mouse' && event.button === 0
      ? {id: event.pointerId, x: event.clientX, left: event.currentTarget.scrollLeft, moved: false}
      : null
  }

  function pan(event: PointerEvent<HTMLDivElement>) {
    const pointer = drag.current
    if (!pointer || pointer.id !== event.pointerId || !(event.buttons & 1)) return
    const distance = event.clientX - pointer.x
    const el = event.currentTarget
    if (!pointer.moved) {
      if (Math.abs(distance) < 6) return
      pointer.moved = true
      skipClick.current = true
      el.setPointerCapture(event.pointerId)
      el.style.scrollSnapType = 'none'
    }
    el.scrollLeft = pointer.left - distance
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current?.moved || drag.current.id !== event.pointerId) return
    const el = event.currentTarget
    const nearest = Math.round(Math.abs(el.scrollLeft) * points.length / el.scrollWidth)
    el.style.removeProperty('scroll-snap-type')
    move(limit - nearest)
    drag.current = null
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const targets: Record<string, number> = {
      ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: points.length - 1,
    }
    const target = targets[event.key]
    if (target === undefined || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    const button = event.currentTarget.parentElement?.querySelectorAll('button')[target]
    if (!button) return
    button.focus({preventScroll: true})
    if (target < start) move(target)
    else if (target >= start + visible) move(target - visible + 1)
  }

  // 좌표와 실제 너비를 맞춘다. SVG를 가로로 늘리면 non-scaling-stroke와 pathLength의
  // 축척이 달라져 긴 그래프의 마지막 구간이 비어 보일 수 있다.
  const column = Math.max(COLUMN, viewWidth / visible)
  const width = points.length * column
  const x = (i: number) => (i + 0.5) * column
  const lastIndex = points.length - 1
  const padding = compact ? 10 : 22
  const height = 86 + 2 * padding
  const y = (rate: number) => padding + (1 - Math.max(0, Math.min(100, rate)) / 100) * (height - padding * 2)
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.rate)}`).join(' ')
  const area = `${line} L${x(lastIndex)} ${y(0)} L${x(0)} ${y(0)} Z`

  // 결측 구간을 건너 이어 그리지 않는다. 앞뒤 모두 평균이 없는 단일 점도 선에서 제외한다.
  const classLine = points.map((p, i) => {
    if (p.classAvg === null) return ''
    const first = points[i - 1]?.classAvg == null
    if (first && points[i + 1]?.classAvg == null) return ''
    return `${first ? 'M' : 'L'}${x(i)} ${y(p.classAvg)}`
  }).filter(Boolean).join(' ')

  return (
    <div className="min-w-0">
      <div ref={viewport} dir="rtl" role="group" aria-label="회차별 기록"
        className="snap-x snap-mandatory overflow-x-auto overscroll-x-contain select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onPointerDown={begin} onPointerMove={pan} onLostPointerCapture={finish}
        onPointerUp={finish} onPointerCancel={finish}
        onClickCapture={e => { if (skipClick.current && e.detail > 0) e.stopPropagation() }}
        onScroll={({currentTarget: el}) => {
          if (el.scrollWidth) setOffset(Math.round(Math.abs(el.scrollLeft) * points.length / el.scrollWidth))
        }}>
        <div dir="ltr" className={drawLine ? 'relative flex' : 'share-trend-enter relative flex'} style={{ minWidth: points.length * COLUMN, width: `${100 * points.length / visible}%` }}>
          <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" height={height}
            className="pointer-events-none absolute inset-x-0 top-0 w-full" role="img" aria-label={caption}>
            {[0, 50, 100].map((v) => (
              <line key={v} x1={0} x2={width} y1={y(v)} y2={y(v)} stroke={T.lineStrong} strokeWidth="1" />
            ))}
            <path d={area} fill={T.blue} fillOpacity={0.08} style={drawLine ? {animation: 'share-area-in .8s ease both'} : undefined}/>
            {/* 두 값이 근접하거나 교차해도 평균선의 테두리가 개인선을 지우지 않게 한다. */}
            {classLine && (
              <g fill="none" strokeLinecap="round">
                <path d={classLine} stroke={T.card} strokeWidth="4" vectorEffect="non-scaling-stroke"/>
                <path d={classLine} stroke={T.body2} strokeWidth="1.5" strokeDasharray="4 4" vectorEffect="non-scaling-stroke"/>
              </g>
            )}
            <path
              d={line}
              fill="none"
              stroke={T.blue}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength={1}
              strokeDasharray={drawLine ? 1 : undefined}
              style={drawLine ? {animation: 'share-draw .8s cubic-bezier(.4,0,.2,1) both'} : undefined}
            />
          </svg>

          {points.map((p, i) => {
            const active = selectedWeekId === undefined ? i === lastIndex : p.weekId === selectedWeekId
            const average = p.classAvg === null ? '' : `, 반 평균 ${p.classAvg}%`
            return (
              <ActionControl
                key={p.weekId}
                type="button"
                aria-label={`${p.label}, ${p.date}, ${p.accessibleValue ?? p.rate + '%'}${average}, 기록 보기`}
                aria-pressed={selectedWeekId === undefined ? undefined : active}
                onClick={() => onSelectWeek(p.weekId)}
                tabIndex={i === start + visible - 1 ? 0 : -1}
                onKeyDown={e => navigate(e, i)}
                className="relative flex min-w-0 flex-1 cursor-pointer snap-start flex-col items-center rounded-xl active:bg-[var(--share-blue-bg)]/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--share-blue)]"
              >
                <svg aria-hidden="true" height={height} className="w-full">
                  <circle
                    className="share-point"
                    cx="50%"
                    cy={y(p.rate)}
                    r={active ? 5.5 : 3.5}
                    fill={active ? T.blue : T.canvas}
                    stroke={T.blue}
                    strokeWidth={active ? 0 : 2}
                    style={drawLine ? {
                      animation: 'share-fade-in .3s ease both',
                      animationDelay: `${lastIndex ? (i / lastIndex) * 800 : 0}ms`,
                    } : undefined}
                  />
                </svg>
                <span className="flex min-h-11 flex-col items-center justify-center gap-0.5 whitespace-nowrap tabular-nums">
                  <span className="text-[12px] font-bold" style={{ color: active ? T.blueDeep : T.ink }}>{p.valueLabel ?? p.rate}</span>
                  <span className="text-[13px] text-[var(--share-muted)]">{p.date}</span>
                </span>
              </ActionControl>
            )
          })}
        </div>
      </div>
      {!compact && <p className="mt-2 text-[13px] text-[var(--share-muted)]">{caption}</p>}
    </div>
  )
}
