'use client'
import { ActionControl } from '@/components/ui/interaction'

// share 리포트 공용 UI 프리미티브.
// 색·간격·모션은 share-tokens.ts 의 토큰만 쓴다. 탭 파일은 여기 있는 것만 조합한다.

import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { PRESS, PRESS_STRONG, T } from './share-tokens'

// ── 세그먼트 컨트롤 ────────────────────────────────────────────────────────
export function Segmented<V extends string>({ value, options, onChange, size = 'md', equalWidth = false }: {
  value: V
  options: { value: V; label: ReactNode }[]
  onChange: (v: V) => void
  size?: 'sm' | 'md'
  equalWidth?: boolean
}) {
  const index = options.findIndex(o => o.value === value)
  return (
    <div className="relative inline-flex max-w-full rounded-[18px] bg-[var(--share-box)] p-1">
      {equalWidth && index >= 0 && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-1">
          <span className="block h-full rounded-[14px] bg-[var(--control-selected)] motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-[cubic-bezier(.2,.8,.2,1)]"
            style={{width: 100 / options.length + '%', transform: `translateX(${index * 100}%)`}}/>
        </span>
      )}
      {options.map((o) => {
        const active = o.value === value
        return (
          <ActionControl
            key={o.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(o.value)}
            className={`${PRESS_STRONG} relative min-h-11 rounded-[14px] font-bold motion-reduce:transition-none motion-reduce:active:scale-100 ${equalWidth ? 'min-w-0 flex-1' : 'transition-colors'} ${
              size === 'sm' ? 'px-3 py-1.5 text-[13px]' : 'px-3.5 py-2 text-[14px]'
            } ${active && !equalWidth ? 'bg-[var(--control-selected)]' : ''} ${active ? 'text-[var(--control-on-selected)]' : 'text-[var(--share-body2)]'}`}
          >
            {o.label}
          </ActionControl>
        )
      })}
    </div>
  )
}

// ── 칩 ────────────────────────────────────────────────────────────────────
export function Chip({ children, tone = 'gray', onClick }: {
  children: ReactNode
  tone?: 'gray' | 'blue' | 'red'
  onClick?: () => void
}) {
  const style: CSSProperties =
    tone === 'blue' ? { background: T.blueBg, color: T.blue }
      : tone === 'red' ? { background: T.redBg, color: T.red }
        : { background: T.box, color: T.body2 }
  const cls = 'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-bold'
  return onClick
    ? <ActionControl type="button" onClick={onClick} className={`${cls} min-h-11 ${PRESS}`} style={style}>{children}</ActionControl>
    : <span className={cls} style={style}>{children}</span>
}

// ── 아코디언 chevron ───────────────────────────────────────────────────────
export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12" height="12" viewBox="0 0 12 12" aria-hidden
      className="shrink-0 transition-transform duration-200"
      style={{ transform: open ? 'rotate(180deg)' : undefined, color: T.disabled }}
    >
      <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

// ── countUp ───────────────────────────────────────────────────────────────
/** 숨은 탭·모션 최소화 설정에서는 세지 않고 최종값만 그린다 */
function shouldAnimateCount() {
  if (typeof window === 'undefined') return false
  if (document.visibilityState === 'hidden') return false
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** 0 → value 로 700ms 세는 숫자 (ease-out cubic) */
export function CountUp({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(value)

  // 서버와 첫 렌더는 같은 점수를 표시하고 애니메이션은 첫 프레임부터 시작한다.
  const [syncedValue, setSyncedValue] = useState(value)
  if (syncedValue !== value) {
    setSyncedValue(value)
    setShown(value)
  }

  useEffect(() => {
    if (!shouldAnimateCount()) return
    let raf = 0
    const startedAt = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - startedAt) / 700)
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    // rAF 가 안 도는 상황(백그라운드 탭 전환 등)에도 0 에 멈추지 않게 하는 폴백
    const fallback = window.setTimeout(() => setShown(value), 800)
    return () => { cancelAnimationFrame(raf); window.clearTimeout(fallback) }
  }, [value])

  return <>{shown}{suffix}</>
}

// ── 아코디언 행 ────────────────────────────────────────────────────────────
export function AccordionRow({ id, header, open, onToggle, children }: {
  id?: string
  header: ReactNode
  open: boolean
  onToggle: () => void
  children?: ReactNode
}) {
  return (
    <div id={id} className="scroll-mt-4">
      <ActionControl
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        className={`${PRESS} flex w-full items-start gap-3 px-4 py-3.5 text-left`}
      >
        <span className="min-w-0 flex-1">{header}</span>
        <span className="pt-1"><Chevron open={open} /></span>
      </ActionControl>
      {open && children && (
        <div className="px-4 pb-4" style={{ animation: 'share-rise .25s cubic-bezier(.2,.8,.2,1) both' }}>
          {children}
        </div>
      )}
    </div>
  )
}
