'use client'
import { useState, useSyncExternalStore } from 'react'
import type { ComponentProps } from 'react'
import { ActionForm } from './action-form'
import { validCourseAnswers } from '@/lib/course-exam'

type OmrProps = {classId:string;weekId:string;exam:string;id:string;size:number;submitAction?:ComponentProps<typeof ActionForm>['submitAction']}
const subscribe = () => () => {}
const inBrowser = () => true
const onServer = () => false
export function StudentOmr(props:OmrProps){
  const mounted=useSyncExternalStore(subscribe,inBrowser,onServer)
  return mounted?<AnswerGrid key={props.id+props.exam} {...props}/>:<p>답안 준비 중…</p>
}
function AnswerGrid({classId,weekId,exam,id,size,submitAction}:OmrProps){
  const storageKey='course-omr:'+id+':'+exam
  const [answers,setAnswers]=useState<number[]>(()=> {
    try {const cached=JSON.parse(sessionStorage.getItem(storageKey)||'null');if(validCourseAnswers(cached,size))return cached}catch {}
    return Array(size).fill(0)
  })
  const [confirm,setConfirm]=useState(false)
  const [stored,setStored]=useState(true)
  const [submitted,setSubmitted]=useState('')
  if(submitted) return <p role="status" className="rounded-xl bg-secondary p-4 font-bold">답안 제출 완료 · {submitted}
    <a className="mt-3 block underline" href={'/course/task/omr/'+exam}>결과 및 재시험 확인</a></p>
  const missing=answers.flatMap((a,i)=>a?[]:[i+1])
  function select(i:number,n:number){
    const next=[...answers];next[i]=n;setAnswers(next)
    try{sessionStorage.setItem(storageKey,JSON.stringify(next));setStored(true)}catch{setStored(false)}
  }
  return <div className="grid gap-3">
    {!confirm&&<p className="text-sm">문제 번호 옆에서 고른 답을 눌러 주세요.</p>}
    <p role="status">{size-missing.length} / {size} 입력 · {stored?'이 탭에 임시 저장':'기기에 저장할 수 없습니다'}</p>
    {!confirm?<><div className="divide-y rounded-xl border border-[var(--share-line)] bg-[var(--share-canvas)]">
      {answers.map((answer,i)=><div key={i} className="grid grid-cols-6 items-center text-center"><b>{i+1}</b>{[1,2,3,4,5].map(n=><button key={n} type="button" className="min-h-11 text-lg aria-pressed:rounded-xl aria-pressed:bg-primary aria-pressed:text-primary-foreground" aria-label={(i+1)+'번 답 '+n} aria-pressed={answer===n} onClick={()=>select(i,n)}>{'①②③④⑤'[n-1]}</button>)}</div>)}</div>
      <button onClick={()=>setConfirm(true)} className="min-h-11 rounded-xl bg-[var(--share-box)] font-bold">제출 전 확인</button></>:<>
      <p>{missing.length?'미응답 '+missing.join(', ')+'번 · 제출하면 오답으로 기록됩니다.':'모두 마킹했습니다.'}</p>
      <ActionForm submitAction={submitAction} fields={{op:'attempt',classId,weekId,exam,answers:JSON.stringify(answers)}} label="최종 제출" onSaved={message=>{setSubmitted(message||"저장 완료");try{sessionStorage.removeItem(storageKey)}catch{}}}>
        <button type="button" className="min-h-11 disabled:opacity-50" onClick={()=>setConfirm(false)}>답안 수정</button>
      </ActionForm></>}
  </div>
}
