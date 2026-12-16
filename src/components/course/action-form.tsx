'use client'
import { LoaderCircle } from 'lucide-react'
import { usePanelRefresh } from './course-panel'
import { useActionState, useEffect, useRef, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { courseAction } from '@/app/course/actions'

// A server-rendered checkbox or radio can look selected before its handler is attached.
const subscribe = () => () => {}
const inBrowser = () => true
const onServer = () => false
export function useAnswerReady() {
  return useSyncExternalStore(subscribe,inBrowser,onServer)
}

export function SubmissionStatus() {
  return <span role="status" className="inline-flex items-center justify-center gap-2 align-middle">
    <LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin"/>답안 제출 중…
  </span>
}

export function ActionForm({fields,children,label,disabled=false,hideSubmit=false,onSaved,submitAction=courseAction}:{fields:Record<string,string>;children?:ReactNode;label:string;disabled?:boolean;hideSubmit?:boolean;onSaved?:(message:string)=>void;submitAction?:typeof courseAction}){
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
    {fields.op==='attempt'||fields.op==='vocabCheck'?<fieldset disabled={pending} className="grid min-w-0 gap-2">{children}</fieldset>:children}
    {!hideSubmit&&<button className="min-h-12 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50" disabled={pending||disabled}>{pending?(fields.op==='attempt'?<SubmissionStatus/>:'처리 중…'):label}</button>}
    {!pending&&result.message&&<p role="status" className="break-all text-sm">{result.message}</p>}
  </form>
}
