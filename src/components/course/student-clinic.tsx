'use client'
import {usePortalPreview} from './portal-preview'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { toast } from '@/components/ui/feedback'

import { useEffect, useState } from 'react'
import { myClinic } from '@/app/course/clinic-actions'
import { CalendarDays, Check, ChevronRight } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetTrigger } from '@/components/ui/sheet'

type Schedule = NonNullable<Awaited<ReturnType<typeof myClinic>>['data']>
const days = ['월','화','수','목','금','토','일']
const retry = '연결을 확인하고 다시 시도해 주세요.'

export function StudentClinic() {
  const preview=usePortalPreview()
  const [schedule,setSchedule] = useState<Schedule|undefined>(preview?.clinic)
  const [draft,setDraft] = useState<string[] | null>(null)
  const [busy,setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const [attempt,setAttempt] = useState(0)

  const editing = draft !== null
  useEffect(()=>{
    if (editing) {
      const back = () => {
        if (!history.state?.clinicSheet) setDraft(null)
      }
      window.addEventListener('popstate',back)
      return ()=>window.removeEventListener('popstate',back)
    }
    if(preview)return
    let active = true
    let request=0
    async function load() {
      const current=++request
      try {
        const result = await myClinic()
        if (!active || current!==request) return
        if (result.data) setSchedule(result.data)
        else setMessage(result.error)
      } catch {
        if (active&&current===request) setMessage(retry)
      }
    }
    void load()
    window.addEventListener('focus',load)
    return ()=>{ active=false; window.removeEventListener('focus',load) }
  },[attempt,editing,preview])

  function closeSheet() {
    setDraft(null)
    if (history.state?.clinicSheet) history.back()
  }

  if(preview&&!schedule)return null
  if (!schedule) return message ? <ActionControl type="button" className="min-h-11 text-sm" onClick={()=>{
    setMessage('')
    setAttempt(n=>n+1)
  }}>클리닉 · {message} 다시 불러오기</ActionControl> : <p role="status" className="px-4 py-3 text-sm text-[var(--share-muted)]">클리닉 일정 확인 중…</p>

  const {slots,version} = schedule
  if (!slots.length) return message ? <p role="status">{message}</p> : null
  const enrolled = slots.filter(slot=>slot.enrolled)
  const changed = draft && slots.some(slot=>slot.enrolled!==draft.includes(slot.id))
  async function save() {
    if (preview || !draft || busy) return
    setBusy(true)
    setMessage('')
    try {
      const result = await myClinic({version,ids:draft})
      if (!result.data) return setMessage(result.error)
      setSchedule(result.data)
      if(result.data.conflict)setMessage('일정이 바뀌었어요. 최신 요일을 확인하고 다시 선택해 주세요.')
      else toast.success(draft.length?'매주 참석할 요일을 저장했어요':'클리닉 신청을 취소했어요')
      closeSheet()
    } catch {
      setMessage(retry)
    } finally {
      setBusy(false)
    }
  }


  const summary = (items:typeof slots) => items.length ? '매주 '+items.map(s=>s.className+' '+days[s.weekday]+'요일').join(' · ') : '미신청'
  const chosen = slots.filter(slot=>draft?.includes(slot.id))
  return <Sheet open={draft!==null} onOpenChange={open=>{
    if (busy) return
    setMessage('')
    if (!open) return closeSheet()
    if (!history.state?.clinicSheet) history.pushState({clinicSheet:true},'',location.href)
    setDraft(enrolled.map(slot=>slot.id))
  }}>
    <div className="rounded-panel bg-[var(--share-card)]">
      <SheetTrigger disabled={busy} className="grid min-h-20 w-full grid-cols-[1fr_auto_auto] items-center gap-x-2 gap-y-1 rounded-2xl px-4 py-4 text-left text-sm">
        <span className="inline-flex items-center gap-2 text-[17px] font-bold">
          <CalendarDays size={20} aria-hidden className="text-[var(--share-blue-deep)]"/>클리닉
        </span>
        <span className="text-sm font-semibold text-[var(--share-blue-deep)]">{preview?'일정 보기':enrolled.length?'요일 변경':'요일 신청'}</span>
        <ChevronRight size={16} aria-hidden/>
        {enrolled.map(slot=><span key={slot.id} className="col-span-full flex flex-wrap justify-between gap-x-2 text-sm text-[var(--share-body2)]">
          <span className="min-w-0 wrap-anywhere">{slot.className} 매주 {days[slot.weekday]}요일</span>
          <span className="whitespace-nowrap tabular-nums">{slot.start}–{slot.end}</span>
        </span>)}
      </SheetTrigger>
      {!draft && message && <p role="status" className="px-4 pb-3 text-sm">{message}</p>}
    </div>
    <SheetContent side="bottom" showCloseButton={false}
      className="mx-auto max-h-[90dvh] max-w-[480px] gap-3 overflow-y-auto rounded-t-[28px] border-0 bg-[var(--share-card)] px-5 pt-5 pb-[max(20px,env(safe-area-inset-bottom))] text-[var(--share-ink)] motion-reduce:animate-none">
      <SheetTitle className="text-[24px] font-bold text-[var(--share-ink)]">클리닉 요일 {preview?'확인':enrolled.length?'변경':'신청'}</SheetTitle>
      <SheetDescription className="text-sm text-[var(--share-muted)]">{preview?'신청한 요일을 확인할 수 있어요.':'매주 참석할 요일을 모두 선택하세요. 오늘부터 적용돼요.'}</SheetDescription>
      <p className="text-sm">현재 신청 · {summary(enrolled)}</p>
      <div className="grid gap-2">
        {slots.map(slot=>{
          const checked = draft?.includes(slot.id) ?? false
          return <label key={slot.id} className="flex min-h-14 cursor-pointer flex-wrap items-center gap-3 rounded-2xl bg-[var(--share-box)] px-4 py-3 text-sm has-checked:bg-[var(--share-blue-bg)] has-checked:text-[var(--share-blue-deep)] has-checked:ring-2 has-checked:ring-inset has-checked:ring-[var(--share-blue-deep)] has-disabled:cursor-default has-focus-visible:outline-2">
            <ChoiceInput type="checkbox" className="peer sr-only" checked={checked} disabled={!!preview||busy||slot.scheduled}
              onChange={event=>{if(draft)setDraft(event.target.checked?[...draft,slot.id]:draft.filter(id=>id!==slot.id))}}/>
            <span className="grid size-6 place-items-center rounded-full border border-[var(--share-muted)] peer-checked:border-transparent peer-checked:bg-[var(--share-blue-solid)]">
              {checked && <Check size={16} color="white" aria-hidden/>}
            </span>
            <span className="min-w-0 flex-1 wrap-anywhere font-bold">{slot.className} {days[slot.weekday]}요일</span>
            <span className="font-semibold tabular-nums">{slot.start}–{slot.end}</span>
            {slot.scheduled && <span className="w-full text-xs">변경 예정 · 선생님께 문의하세요</span>}
          </label>
        })}
      </div>
      <div className="sticky bottom-0 grid gap-3 bg-[var(--share-card)] pt-2">
        {changed && <p role="status" className="text-sm font-bold">{chosen.length?'저장 후 · '+summary(chosen):'모든 요일의 신청이 취소돼요.'}</p>}
        {message && <AlertMessage className="text-sm">{message}</AlertMessage>}
        <div className="flex gap-2 text-sm font-bold">
          <ActionControl treatment="surface" type="button" className="min-h-14 flex-1 rounded-xl bg-[var(--share-box)]" disabled={busy}
            onClick={()=>{setMessage('');closeSheet()}}>닫기</ActionControl>
          <ActionControl treatment="primary" type="button" className="min-h-14 flex-[2] rounded-xl bg-[var(--share-blue-solid)] text-white disabled:opacity-50"
            disabled={!!preview||busy||!changed} onClick={save}>
            {busy?'저장 중…':!chosen.length && enrolled.length?'신청 모두 취소':enrolled.length?'변경 저장':'신청하기'}
          </ActionControl>
        </div>
      </div>
    </SheetContent>
  </Sheet>
}
