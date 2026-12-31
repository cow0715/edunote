'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { TaskFace,type TaskInfo } from './task-face'
import { WriteStatus } from './write-status'
import { usePanelRefresh } from './course-panel'
import { startTransition, useActionState, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { useSettingsEditState } from '@/components/grade/settings-edit-state'
import { courseAction } from '@/app/course/actions'

// A server-rendered checkbox or radio can look selected before its handler is attached.
const subscribe = () => () => {}
const inBrowser = () => true
const onServer = () => false
export function useAnswerReady() {
  return useSyncExternalStore(subscribe,inBrowser,onServer)
}

export function SubmissionStatus() {
  return <WriteStatus>답안 제출 중…</WriteStatus>
}

const progress: Record<string,string> = {
  correctHomework:'과제 수정 중…',
  ask:'질문 등록 중…', studentHomework:'과제 제출 중…', attempt:'답안 제출 중…',
  mockRetry:'복습 저장 중…', vocabCheck:'답안 채점 중…',
  vocabStart:'시험 결과 확인 중…', vocabRetry:'재시험 준비 중…', logout:'로그아웃 중…',
}

export function ActionForm({fields,children,label,task,disabled=false,hideSubmit=false,onSaved,onPendingChange,submitAction=courseAction}:{fields:Record<string,string>;children?:ReactNode;label:string;task?:TaskInfo;disabled?:boolean;hideSubmit?:boolean;onSaved?:(message:string)=>void;onPendingChange?:(pending:boolean)=>void;submitAction?:typeof courseAction}){
  const refresh=usePanelRefresh()
  const id=useId()
  const form=useRef<HTMLFormElement>(null)
  const record=['ask','activity','review','attendance','studentHomework','correctHomework'].includes(fields.op)
  const retry=fields.op==='mockRetry'
  const lockFields=record||retry||['attempt','vocabCheck','weekPolicy','weekTasks','exam','examTypes','correctKey'].includes(fields.op)
  const [dirty,setDirty]=useState(false)
  const [result,action,pending]=useActionState(async (previous: {ok:boolean;message:string},data:FormData)=>{
    try {
      const response=await submitAction(previous,data)
      if(response.ok&&fields.op==='review')window.dispatchEvent(new Event('question-count-change'))
      if(record&&response.ok){form.current?.reset();setDirty(false)}
      return response
    }
    catch (error) {
      if(!lockFields)throw error
      return {ok:false,message:'저장 결과를 확인하지 못했습니다. 입력은 유지됩니다. 연결 상태를 확인해 주세요.'}
    }
  },{ok:false,message:''})
  const panel = fields.op==='activity'&&['material','question'].includes(fields.kind)?fields.kind:fields.op
  useSettingsEditState(record?panel+'-'+id:fields.op==='weekTasks'?'weekTasks':null,dirty,pending)
  // React resets uncontrolled inputs even on a resolved {ok:false}. Reset only after success.
  function submitRecord(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(pending||disabled)return
    const data=new FormData(event.currentTarget)
    startTransition(()=>action(data))
  }
  const handled=useRef(result)
  useEffect(()=>{onPendingChange?.(pending)},[onPendingChange,pending])
  useEffect(()=>{
    if(handled.current===result)return
    handled.current=result
    if(result.ok){onSaved?.(result.message); refresh?.()}
  },[result,onSaved,refresh])
  return <form ref={form} action={action} onSubmit={record||retry?submitRecord:undefined} onChange={record?()=>setDirty(true):undefined} aria-busy={pending} className={fields.op==='attendance'?'flex flex-wrap items-center gap-2':'grid gap-2 rounded-xl py-2'}>
    {Object.entries(fields).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
    {lockFields?<fieldset disabled={pending} className={fields.op==='attendance'?'flex min-w-0 flex-wrap items-center gap-2':'grid min-w-0 gap-2'}>{children}</fieldset>:children}
    {record&&dirty&&!pending&&<span className="text-xs text-muted-foreground">미저장</span>}
    {!hideSubmit&&<ActionControl treatment={task?"row":"primary"} data-study-guide={fields.op==='attempt'?'send':undefined} className={task?'student-task-card':'min-h-12 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50'} disabled={pending||disabled}>{task?<TaskFace task={task} busy={pending} label={pending?progress[fields.op]||'처리 중…':label}/>:pending?(progress[fields.op]?<WriteStatus>{progress[fields.op]}</WriteStatus>:'처리 중…'):label}</ActionControl>}
    {!pending&&result.message&&!(record&&dirty&&result.ok)&&<AlertMessage tone={result.ok?'info':'error'}>{result.message}</AlertMessage>}
  </form>
}
