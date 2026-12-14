'use client'
import { LoaderCircle } from 'lucide-react'
import { usePanelRefresh } from './course-panel'
import { useActionState, useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { courseAction } from '@/app/course/actions'

export function SubmissionStatus() {
  return <span role="status" className="inline-flex items-center justify-center gap-2 align-middle">
    <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin"/>답안 제출 중…
  </span>
}

export function ActionForm({fields,children,label,disabled=false,onSaved,submitAction=courseAction}:{fields:Record<string,string>;children?:ReactNode;label:string;disabled?:boolean;onSaved?:(message:string)=>void;submitAction?:typeof courseAction}){
  const refresh=usePanelRefresh()
  const [result,action,pending]=useActionState(submitAction,{ok:false,message:''})
  const handled=useRef(result)
  useEffect(()=>{
    if(handled.current===result)return
    handled.current=result
    if(result.ok){onSaved?.(result.message); refresh?.()}
  },[result,onSaved,refresh])
  return <form action={action} className="grid gap-2 rounded-xl py-2">
    {Object.entries(fields).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
    {fields.op==='attempt'?<fieldset disabled={pending} className="grid">{children}</fieldset>:children}
    <button className="min-h-11 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50" disabled={pending||disabled}>{pending?(fields.op==='attempt'?<SubmissionStatus/>:'처리 중…'):label}</button>
    {!pending&&result.message&&<p role="status" className="break-all text-sm">{result.message}</p>}
  </form>
}
