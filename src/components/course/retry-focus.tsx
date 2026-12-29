'use client'
import { ActionControl, NativePanel } from '@/components/ui/interaction'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export function RetryFocus({active, title, children}: {active:boolean; title:string; children:ReactNode}) {
  const [requested,setRequested] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const element = dialog.current
    if (!active || !requested || !element) return
    element.showModal()
    return () => element.close()
  },[active,requested])
  if (!active) return <div onSubmitCapture={()=>setRequested(true)}>{children}</div>
  return <>
    <ActionControl treatment="primary" className="min-h-12 rounded-xl bg-primary px-4 font-bold text-primary-foreground" onClick={()=>setRequested(true)}>재시험 이어 풀기</ActionControl>
    <NativePanel ref={dialog} aria-label={title} onCancel={()=>setRequested(false)}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none overflow-y-auto overscroll-contain border-0 bg-[#191F28] text-white backdrop:bg-black">
      <div className="mx-auto flex min-h-full max-w-[430px] flex-col gap-6 px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(12px,env(safe-area-inset-top))]">
        <header className="flex items-center justify-between"><strong>{title}</strong>
          <ActionControl treatment="icon" type="button" aria-label="시험 화면 닫기" className="grid size-11 place-items-center" onClick={()=>setRequested(false)}><X/></ActionControl></header>
        <div className="flex flex-1 flex-col rounded-[20px] bg-background p-4 text-foreground [&>form]:flex [&>form]:flex-1 [&>form]:flex-col [&>form>small]:mt-auto">{children}</div>
      </div>
    </NativePanel>
  </>
}
