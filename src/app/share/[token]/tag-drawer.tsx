'use client'
import { ActionControl, NativePanel } from '@/components/ui/interaction'

// 분석 탭에서 유형(개념 태그)을 탭했을 때 열리는 오답 드로어.
// 카드는 오답 탭과 같은 WrongAnswerPassageList 를 쓴다 — 예전처럼 따로 그리지 않는다.
// 시트 규격(오버레이 rgba(25,31,40,.5) · 20px 라운드 · 핸들 36×4)은 기간 선택 시트와 같다.

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { PRESS } from './share-tokens'
import { StudentAnswer } from './share-types'
import { WrongAnswerPassageList } from './wrong-answer-card'

export type DrawerTag = { id: string; name: string; weekId?: string | null }

export function TagDrawer({
  tag,
  answers,
  token,
  weekLabelByWeekId,
  onClose,
}: {
  tag: DrawerTag | null
  answers: StudentAnswer[]
  token: string
  weekLabelByWeekId: Map<string, string>
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    if (!element || !tag) return
    const trigger = document.activeElement
    const previous = document.body.style.overflow
    element.showModal()
    document.body.style.overflow = 'hidden'
    return () => {
      element.close()
      document.body.style.overflow = previous
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [tag])

  if (!tag) return null
  return (
    <NativePanel ref={dialog} aria-label={tag.name+' 오답노트'} onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => { if (event.target === event.currentTarget) onClose() }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none items-end justify-center border-0 bg-transparent p-0 backdrop:bg-[rgba(25,31,40,0.5)] open:flex">
      <div className="flex max-h-[82dvh] w-full max-w-[430px] flex-col rounded-t-[24px] bg-[var(--share-card)] text-[var(--share-ink)]">
        <div className="flex justify-center pt-3 pb-1">
          <div className="h-1 w-9 rounded-full bg-[var(--share-line-strong)]" />
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-[var(--share-line-strong)] px-5 py-3">
          <div className="min-w-0">
            <h3 className="text-[18px] font-bold">{tag.name} 오답노트</h3>
            <p className="text-[12px] text-[var(--share-muted)]">
              {tag.weekId ? '선택 회차' : '선택 기간 누적'} · 총 {answers.length}회 틀림
            </p>
          </div>
          <ActionControl treatment="icon"
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className={`${PRESS} flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--share-box)] text-[var(--share-muted)]`}
          >
            <X className="h-4 w-4" />
          </ActionControl>
        </div>

        <div className="min-h-0 overflow-y-auto overscroll-contain pb-[max(24px,env(safe-area-inset-bottom))]">
          {answers.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-[var(--share-muted)]">오답 기록이 없어요</p>
          ) : (
            <div className="divide-y divide-[var(--share-line)]">
              <WrongAnswerPassageList answers={answers} token={token} weekLabelByWeekId={weekLabelByWeekId} />
            </div>
          )}
        </div>
      </div>
    </NativePanel>
  )
}
