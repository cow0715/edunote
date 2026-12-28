'use client'
import { Input as FieldInput } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import { startTransition, useActionState, useEffect, useState } from 'react'
import { ChevronDown, CircleCheck, Download, LoaderCircle, QrCode, RefreshCw, Settings2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogClose, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { manageClassQr, type ClassQrState } from './class-qr-actions'

export function ClassQrSettings({ classId, name, weeks }: { classId: string; name: string; weeks: { id: string; week_number: number; start_date: string | null }[] }) {
  const [state, submit, pending] = useActionState<ClassQrState, FormData>(manageClassQr.bind(null, classId), {})
  const query = typeof window==='undefined' ? null : new URLSearchParams(window.location.search)
  const [weekId] = useState(query?.get('qrWeek') ?? '')
  const [opened,setOpened]=useState(!!weekId)
  useEffect(()=>{
    if(!opened)return
    const form=new FormData()
    form.set('mode','load')
    startTransition(()=>submit(form))
  },[opened,submit])
  return <Dialog open={opened} onOpenChange={open=>{
    if(pending)return
    setOpened(open)
    if(!open && query?.has('qrWeek')){
      const url=new URL(window.location.href)
      url.searchParams.delete('qrWeek')
      window.history.replaceState(window.history.state,'',url)
    }
  }}>
    <DialogTrigger asChild><Button data-admin-tour="qr" size="sm" className="min-h-12 sm:min-h-10"><QrCode aria-hidden/>출석·등록 QR</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} showCloseButton={false}
      className="grid max-h-[94dvh] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden border-0 p-0 max-sm:top-auto max-sm:bottom-0 max-sm:max-w-full max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-[24px] sm:max-w-[460px]">
      <div className="flex items-start justify-between gap-2 px-5 pt-5">
        <DialogTitle className="min-w-0 text-left">
          <span className="block text-sm font-medium text-muted-foreground [overflow-wrap:anywhere]">{name}<span className="sr-only"> · </span></span>
          <span className="mt-1 block text-2xl leading-8 font-bold tracking-tight">출석·등록 QR</span>
        </DialogTitle>
        <DialogClose className="-mt-1 -mr-2 flex size-12 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring" aria-label="닫기"><X aria-hidden className="size-6"/></DialogClose>
      </div>
      <div aria-busy={pending} className="min-w-0 overflow-y-auto overscroll-contain px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        {pending&&<p role="status" className="flex min-h-32 items-center justify-center gap-2 text-sm text-muted-foreground"><LoaderCircle aria-hidden className="size-5 motion-safe:animate-spin"/>QR을 확인하고 있어요…</p>}
        {!pending&&state.message&&<p role="status" className="pb-3 text-sm font-medium">{state.message}</p>}
        {!pending&&state.url&&state.image&&<>
          <p className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-[var(--share-blue-deep)]">
            <CircleCheck aria-hidden className="size-4"/>{state.week?'출석 및 신규 등록 가능':'출석 전용 · 신규 등록 닫힘'}
          </p>
          <div className="[&:has(~details[open])]:hidden">
            <Image src={state.image} width={260} height={260} unoptimized className="mx-auto my-3 h-auto w-full max-w-[min(260px,34dvh)] rounded-xl" alt={name+' 출석·등록 QR'}/>
            <Button asChild variant="action" className="min-h-14 w-full rounded-2xl text-base font-semibold"><a href={state.image} download={name+'-QR.png'}><Download aria-hidden className="size-5"/>인쇄용 QR 저장</a></Button>
            <p className="mt-3 mb-5 text-center text-[13px] leading-5 text-muted-foreground">주차나 시간을 바꿔도 같은 QR을 사용해요.</p>
          </div>
        </>}
        {state.ready&&!pending&&<>
          <details open={!state.url} key={JSON.stringify([state.url,state.week,state.starts,state.ends])} className="group min-w-0 border-t">
            <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 py-3 [&::-webkit-details-marker]:hidden">
              <Settings2 aria-hidden className="size-5 shrink-0 text-muted-foreground"/>
              <span className="flex-1 text-[15px] font-semibold">신규 등록 및 출석 시간 설정
                {state.url&&<span className="mt-1 block text-sm font-normal text-muted-foreground">
                  {state.starts&&state.ends?'수업 '+state.starts+' – '+state.ends:'수업일 하루 종일'}
                </span>}
              </span>
              <ChevronDown aria-hidden className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"/>
            </summary>
            <form action={submit} className="grid min-w-0 gap-4 pt-1 pb-5 text-sm" onChange={e=>{
              const form=e.currentTarget
              const start=form.elements.namedItem('starts') as HTMLInputElement
              const end=form.elements.namedItem('ends') as HTMLInputElement
              end.setCustomValidity((start.value||end.value)&&(!start.value||!end.value||start.value>=end.value)?'시작과 종료를 순서대로 입력하거나 모두 비워 주세요.':'')
            }}>
              <label className="grid min-w-0 gap-2 font-medium">신규 등록 · 수강 시작 주차
                <NativeSelect name="week" className="min-h-12 w-full min-w-0 rounded-xl bg-muted px-3 text-base" defaultValue={state.url?state.week??'':weeks.find(w=>w.id===weekId)?.id??weeks[0]?.id}>
                  <option value="">신규 등록 닫기 · 출석만 허용</option>
                  {weeks.map(w=><option key={w.id} value={w.id}>{w.week_number}주차 · {w.start_date}</option>)}
                </NativeSelect>
              </label>
              <div className="grid grid-cols-2 gap-3 max-[359px]:grid-cols-1">
                {(['starts','ends'] as const).map(key=><label key={key} className="grid min-w-0 gap-2 font-medium">{key==='starts'?'수업 시작':'수업 종료'}
                  <FieldInput type="time" name={key} defaultValue={state[key]} className="min-h-12 w-full min-w-0 rounded-xl bg-muted px-2 text-base dark:[color-scheme:dark]"/>
                </label>)}
              </div>
              <p className="break-keep text-[13px] leading-5 text-muted-foreground">시작 60분 전부터 종료 30분 후까지 출석할 수 있어요. 시작 시각이 지나면 지각으로 기록해요. 두 칸을 비우면 수업일 하루 종일 출석할 수 있어요.</p>
              <Button variant="action" name="mode" value="save" className="min-h-12 text-base font-semibold">{state.url?'같은 QR로 설정 저장':'고정 QR 발급'}</Button>
            </form>
          </details>
          {state.url&&<details className="group border-t">
            <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
              <RefreshCw aria-hidden className="size-5 text-muted-foreground"/>QR 재발급 및 폐기
              <ChevronDown aria-hidden className="ml-auto size-5 text-muted-foreground transition-transform group-open:rotate-180"/>
            </summary>
            <p className="mb-3 text-sm leading-5 text-destructive">기존 인쇄물과 진행 중인 등록이 무효화돼요.</p>
            <form action={submit} className="grid grid-cols-2 gap-3" onSubmit={async e=>{
              e.preventDefault()
              const form=new FormData(e.currentTarget,(e.nativeEvent as SubmitEvent).submitter)
              if(await confirmAction('기존 인쇄물과 진행 중인 등록이 무효화됩니다. 계속할까요?'))startTransition(()=>submit(form))
            }}>
              <input type="hidden" name="week" value={state.week??''}/>
              <input type="hidden" name="starts" value={state.starts??''}/>
              <input type="hidden" name="ends" value={state.ends??''}/>
              <Button name="mode" value="rotate" className="min-h-12" variant="outline">재발급</Button>
              <Button name="mode" value="close" className="min-h-12 text-destructive" variant="outline">QR 폐기</Button>
            </form>
          </details>}
        </>}
      </div>
    </DialogContent>
  </Dialog>
}
