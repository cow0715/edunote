'use client'
import { ActionControl, NativePanel } from '@/components/ui/interaction'

import { useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'

type Choice = { value: string; label: string; disabled?: boolean }

export function QuestionWeekPicker({options,initial}:{options:Choice[];initial?:string}){
  const [picked,setPicked]=useState(initial)
  const value=options.find(item=>item.value===picked)?.value ?? options[0]?.value ?? ''
  return <div className="grid gap-1 text-sm font-semibold">
    수업 주차
    <input type="hidden" name="weekId" value={value}/>
    <ReportPicker title="수업 주차 선택" options={options} value={value} onPick={setPicked}/>
  </div>
}

export function ReportPicker({ title, options, value, onPick, compact, displayLabel, className = 'w-full' }: {
  title: string
  options: Choice[]
  value: string
  onPick: (value: string) => void
  displayLabel?: string
  compact?: boolean
  className?: string
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const current = options.find(item => item.value === value)?.label ?? title
  function open() {
    const sheet = dialog.current
    if (!sheet) return
    sheet.showModal()
    sheet.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus()
  }
  return <>
    <ActionControl treatment="row" type="button" aria-haspopup="dialog" aria-label={title + ' · ' + current} onClick={open}
      className={className + ' flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-[14px] bg-[var(--share-box-on-card)] px-3 text-left text-[14px] font-semibold text-[var(--share-ink)] active:opacity-70'}>
      <span className="min-w-0 truncate">{displayLabel ?? (compact ? current.split(' · ')[0] : current)}</span>
      <ChevronDown aria-hidden size={16} className="shrink-0 text-[var(--share-body2)]" />
    </ActionControl>
    <NativePanel ref={dialog} aria-label={title} onClick={event => {
      if (event.target === event.currentTarget) event.currentTarget.close()
    }} className="fixed inset-0 mx-auto mt-auto mb-0 max-h-[78dvh] w-full max-w-[430px] overflow-hidden rounded-t-[26px] bg-[var(--share-card)] p-0 text-[var(--share-ink)] backdrop:bg-black/35 sm:my-auto sm:rounded-[24px]">
      <div className="flex max-h-[78dvh] flex-col px-4 pt-2 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="flex shrink-0 items-center justify-between pb-1 pl-2">
          <h3 className="text-[20px] font-bold">{title}</h3>
          <ActionControl treatment="icon" type="button" aria-label="닫기" className="grid size-11 place-items-center" onClick={() => dialog.current?.close()}><X size={19}/></ActionControl>
        </div>
        <div className="min-h-0 space-y-1 overflow-y-auto overscroll-contain">
          {options.map(item => <ActionControl key={item.value} type="button" disabled={item.disabled} aria-pressed={item.value === value}
            onClick={() => { dialog.current?.close(); onPick(item.value) }}
            className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[14px] px-3 py-3 text-left text-[16px] font-medium break-words hover:bg-[var(--share-box)] focus-visible:-outline-offset-2 disabled:opacity-40 aria-pressed:bg-[var(--share-blue-bg)] aria-pressed:font-bold aria-pressed:text-[var(--share-blue-deep)]">
            <span className="min-w-0">{item.label}</span>
            {item.value === value && <Check aria-hidden size={18} className="shrink-0" />}
          </ActionControl>)}
        </div>
      </div>
    </NativePanel>
  </>
}
