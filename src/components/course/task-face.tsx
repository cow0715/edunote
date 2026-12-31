'use client'

import { useLinkStatus } from 'next/link'
import { BookOpen, ChevronRight, ClipboardCheck, FilePenLine, LoaderCircle } from 'lucide-react'

export type TaskInfo = {name:string; detail?:string; note:string}

export function TaskFace({task,label,busy=false}:{task:TaskInfo;label:string;busy?:boolean}){
  const Icon=(task.name==='과제'||task.name==='숙제')?ClipboardCheck:task.name.includes('단어')?BookOpen:FilePenLine
  return <>
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]"><Icon size={21} aria-hidden/></span>
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block text-[17px] font-bold">{task.name}</span>
      {task.detail&&<span className="block text-[13px] font-normal text-[var(--share-muted)]">{task.detail}</span>}
      <span className="block text-xs font-medium text-[var(--share-body2)]">{task.note}</span>
    </span>
    <span className="flex min-h-13 w-full items-center justify-center gap-2 rounded-[15px] bg-[var(--share-blue-solid)] px-3 py-2 text-center text-[16px] font-bold text-[var(--share-on-solid)]" aria-live="polite">
    <span>{label}</span>
    {busy?<LoaderCircle aria-hidden className="size-5 shrink-0 motion-safe:animate-spin"/>:<ChevronRight aria-hidden className="size-5 shrink-0"/>}
    </span>
  </>
}

export function TaskDestination({task,label}:{task:TaskInfo;label:string}){
  const {pending}=useLinkStatus()
  return <TaskFace task={task} busy={pending} label={pending?'화면 여는 중…':label}/>
}
