'use client'
import { useEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { ActionForm, useAnswerReady } from './action-form'
import { validCourseAnswers } from '@/lib/course-exam'

type OmrProps = {classId:string;weekId:string;exam:string;id:string;size:number;submitAction?:ComponentProps<typeof ActionForm>['submitAction']}
export function StudentOmr(props:OmrProps){
  const mounted=useAnswerReady()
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
  const [target,setTarget]=useState<{number:number}|null>(null)
  function jump(number:number) {
    setConfirm(false)
    setTarget({number})
  }
  useEffect(()=>{
    if(target===null)return
    const row=document.getElementById('omr-'+exam+'-'+target.number)
    row?.querySelector('button')?.focus({preventScroll:true})
    row?.scrollIntoView?.({block:'center'})
  },[target,exam])
  if(submitted) return <p role="status" className="rounded-xl bg-secondary p-4 font-bold">답안 제출 완료 · {submitted}
    <a className="mt-3 flex min-h-11 items-center underline" href={'/course/task/omr/'+exam}>결과 및 재시험 확인</a></p>
  const missing=answers.flatMap((a,i)=>a?[]:[i+1])
  function select(i:number,n:number){
    const next=[...answers];next[i]=n;setAnswers(next)
    try{sessionStorage.setItem(storageKey,JSON.stringify(next));setStored(true)}catch{setStored(false)}
  }
  // CSS changes only the column breaks. Keep one set of controls in paper order for focus and submission.
  const tabletRows=size===45
    ? 'md:grid-rows-[repeat(23,auto)] min-[56rem]:grid-cols-3 min-[56rem]:grid-rows-[repeat(15,auto)]'
    : 'md:grid-rows-6'
  return <div className="grid gap-3">
    {!confirm&&<p className="text-sm">문제 번호 옆에서 고른 답을 눌러 주세요.</p>}
    <p role="status" className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center justify-between gap-1 border-b bg-background py-1 text-sm">
      <b>{size-missing.length} / {size} 입력</b>
      <span className="text-xs text-muted-foreground">{stored?'이 탭에 임시 저장':'임시 저장 불가'}</span>
      {!confirm&&missing.length>0&&<button type="button" className="min-h-11 px-1 font-bold text-primary" onClick={()=>jump(missing[0])}>빈칸 {missing.length}개</button>}
    </p>
    {!confirm?<><div className={`max-md:divide-y max-md:rounded-xl max-md:border border-[var(--share-line)] bg-[var(--share-canvas)] md:grid md:grid-flow-col md:grid-cols-2 md:gap-x-4 ${tabletRows}`}>
      {answers.map((answer,i)=><div key={i} id={'omr-'+exam+'-'+(i+1)} className="grid grid-cols-6 items-center text-center focus-within:bg-[var(--share-blue-bg)] md:border-b md:tabular-nums"><b className="md:grid md:h-full md:place-items-center md:bg-card">{i+1}</b>{[1,2,3,4,5].map(n=><button key={n} type="button" className="min-h-11 text-lg aria-pressed:rounded-xl aria-pressed:bg-primary aria-pressed:text-primary-foreground" aria-label={(i+1)+'번 답 '+n} aria-pressed={answer===n} onClick={()=>select(i,n)}>{'①②③④⑤'[n-1]}</button>)}</div>)}</div>
      <button onClick={()=>setConfirm(true)} className="min-h-12 rounded-xl bg-primary font-bold text-primary-foreground">제출 전 확인</button></>:<>
      {missing.length?<section className="grid gap-3">
        <h2 className="font-bold">미응답 {missing.length}개</h2>
        <p className="text-sm">번호를 누르면 해당 문항으로 돌아가요. 빈칸은 오답으로 처리돼요.</p>
        <div className="grid grid-cols-5 gap-2 md:grid-cols-9">{missing.map(number=><button type="button" key={number} onClick={()=>jump(number)}
          className="min-h-11 rounded-xl bg-[var(--share-blue-bg)] font-bold text-[var(--share-blue-deep)]">{number}번</button>)}</div>
      </section>:<p>모두 마킹했습니다.</p>}
      <p className="text-sm text-muted-foreground">제출한 답안은 수정할 수 없어요.</p>
      <ActionForm submitAction={submitAction} fields={{op:'attempt',classId,weekId,exam,answers:JSON.stringify(answers)}} label="최종 제출" onSaved={message=>{setSubmitted(message||"저장 완료");try{sessionStorage.removeItem(storageKey)}catch{}}}>
        <button type="button" className="min-h-11 disabled:opacity-50" onClick={()=>jump(1)}>답안 수정</button>
      </ActionForm></>}
  </div>
}
