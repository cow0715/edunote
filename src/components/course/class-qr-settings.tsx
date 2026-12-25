'use client'

import { useActionState, useState } from 'react'
import { QrCode } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { manageClassQr, type ClassQrState } from './class-qr-actions'

export function ClassQrSettings({ classId, name, weeks }: { classId: string; name: string; weeks: { id: string; week_number: number; start_date: string | null }[] }) {
  const [state, submit, pending] = useActionState<ClassQrState, FormData>(manageClassQr.bind(null, classId), {})
  const query = typeof window==='undefined' ? null : new URLSearchParams(window.location.search)
  const [weekId, setWeekId] = useState(query?.get('qrWeek') ?? '')
  return <Dialog defaultOpen={!!weekId} onOpenChange={open=>{
    if(!open && query?.has('qrWeek')){
      const url=new URL(window.location.href)
      url.searchParams.delete('qrWeek')
      window.history.replaceState(window.history.state,'',url)
    }
  }}>
    <DialogTrigger asChild><Button data-admin-tour="qr" size="sm"><QrCode aria-hidden/>학생 가입 QR</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[90dvh] overflow-y-auto">
    <DialogHeader><DialogTitle className="break-words pr-6">{name} · 학생 가입 QR</DialogTitle></DialogHeader>
    {!weeks.length ? <p>수업 날짜를 먼저 등록해 주세요.</p> :
    <form action={submit} className="grid gap-3 pb-3 text-sm">
      {!state.url && <label className="grid gap-1.5">수강 시작 주차
        <select name="week" className="min-h-11 rounded-lg border bg-background px-2" value={weeks.some(w=>w.id===weekId)?weekId:weeks[0].id} onChange={e=>setWeekId(e.target.value)} required>
          {weeks.map(week => <option key={week.id} value={week.id}>{week.week_number}주차 · {week.start_date}</option>)}
        </select>
      </label>}
      {!state.url && <p className="text-muted-foreground">QR은 4시간 동안 유효해요. 새로 열면 이전 QR은 만료됩니다.</p>}
      <div className="flex flex-wrap gap-2">
        {!state.url && <Button type="submit" name="mode" value="open" className="min-h-11" disabled={pending}>가입 QR 열기</Button>}
        <Button type="submit" name="mode" value="close" variant="outline" className="min-h-11" disabled={pending}>가입 닫기</Button>
      </div>
      {state.message && <p role="status">{state.message}</p>}
      {state.url && state.image && <div className="grid justify-items-center gap-2">
        <Image src={state.image} width={256} height={256} unoptimized className="h-auto w-full max-w-96" alt="이 반의 학생 가입 QR"/>
        <a href={state.url} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer">학생 가입 화면 열기</a>
        <p className="text-xs text-muted-foreground">{new Date(state.expiresAt!).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}까지 가입할 수 있어요.</p>
      </div>}
    </form>}
    </DialogContent>
  </Dialog>
}
