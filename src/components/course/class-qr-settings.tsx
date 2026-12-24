'use client'

import { useActionState } from 'react'
import Image from 'next/image'
import { Button } from '@/components/ui/button'
import { manageClassQr, type ClassQrState } from './class-qr-actions'

export function ClassQrSettings({ classId, weeks }: { classId: string; weeks: { id: string; week_number: number; start_date: string }[] }) {
  const [state, submit, pending] = useActionState<ClassQrState, FormData>(manageClassQr.bind(null, classId), {})
  if (!weeks.length) return null
  return <details className="rounded-xl border px-4 py-1">
    <summary className="min-h-11 cursor-pointer content-center font-semibold">첫 수업 가입 QR</summary>
    <form action={submit} className="grid gap-3 pb-3 text-sm">
      <label className="grid gap-1.5">수강 시작 주차
        <select name="week" className="min-h-11 rounded-lg border bg-background px-2" defaultValue={weeks.at(-1)?.id} required>
          {weeks.map(week => <option key={week.id} value={week.id}>{week.week_number}주차 · {week.start_date}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="mode" value="open" className="min-h-11" disabled={pending}>가입 QR 열기</Button>
        <Button type="submit" name="mode" value="close" variant="outline" className="min-h-11" disabled={pending}>가입 닫기</Button>
      </div>
      {state.message && <p role="status">{state.message}</p>}
      {state.url && state.image && <div className="grid justify-items-start gap-2">
        <Image src={state.image} width={256} height={256} unoptimized className="max-w-full" alt="이 반의 학생 가입 QR"/>
        <a href={state.url} className="inline-flex min-h-11 items-center underline" target="_blank" rel="noreferrer">학생 가입 화면 열기</a>
        <p className="text-xs text-muted-foreground">{new Date(state.expiresAt!).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}까지 가입할 수 있어요.</p>
      </div>}
    </form>
  </details>
}
