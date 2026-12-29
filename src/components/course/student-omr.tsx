'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, ComponentProps } from 'react'
import { StudentTaskTour } from './student-task-tour'
import { Camera, LoaderCircle } from 'lucide-react'
import { ActionForm, useAnswerReady } from './action-form'
import { validCourseAnswers } from '@/lib/course-exam'
import { choices, courseOmrLayout, mergeOmrScan, type ReviewFlags } from '@/lib/course-omr'

type OmrProps = {classId:string;weekId:string;exam:string;id:string;size:number;submitAction?:ComponentProps<typeof ActionForm>['submitAction']}
type Draft = { answers: number[]; flags: ReviewFlags }
const numbers = '①②③④⑤'
const flagLabels = { multiple: '복수 마킹', uncertain: '마킹 불확실', conflict: '입력한 답과 다름' }

function loadDraft(key: string, size: number): Draft {
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (validCourseAnswers(cached, size)) return { answers: cached, flags: {} }
    if (cached && validCourseAnswers(cached.answers, size)) {
      const flags: ReviewFlags = {}
      for (const [number, flag] of Object.entries(cached.flags ?? {})) {
        if (/^\d+$/.test(number) && Number(number) >= 1 && Number(number) <= size &&
            (flag === 'multiple' || flag === 'uncertain' || flag === 'conflict')) flags[Number(number)] = flag
      }
      return { answers: cached.answers, flags }
    }
  } catch {}
  return { answers: Array<number>(size).fill(0), flags: {} }
}

export function StudentOmr(props:OmrProps){
  const mounted=useAnswerReady()
  return mounted?<AnswerGrid key={props.id+props.exam+':'+props.size} {...props}/>:<p>답안 준비 중…</p>
}

function AnswerGrid({classId,weekId,exam,id,size,submitAction}:OmrProps){
  const storageKey='course-omr:'+id+':'+exam
  const [{ answers, flags },setDraft]=useState(()=>loadDraft(storageKey,size))
  const [confirm,setConfirm]=useState(false)
  const [editing,setEditing]=useState<number|null>(null)
  const [stored,setStored]=useState(true)
  const [submitted,setSubmitted]=useState('')
  const [target,setTarget]=useState<{number:number}|null>(null)
  const [reading,setReading]=useState(false)
  const [photoError,setPhotoError]=useState('')
  const heading=useRef<HTMLHeadingElement>(null)
  const editor=useRef<HTMLDivElement>(null)
  const lastReviewTile=useRef<HTMLButtonElement>(null)
  const photo=useRef<HTMLInputElement>(null)
  const layout=courseOmrLayout(size)
  const flagged=Object.keys(flags).map(Number)
  const missing=answers.flatMap((answer,i)=>answer?[]:[i+1])

  function persist(draft: Draft) {
    setDraft(draft)
    try { sessionStorage.setItem(storageKey,JSON.stringify(draft)); setStored(true) } catch { setStored(false) }
  }
  function select(i:number,n:number){
    const next=[...answers]
    next[i]=n
    const nextFlags={...flags}
    delete nextFlags[i+1]
    persist({answers:next,flags:nextFlags})
  }
  function jump(number:number) {
    setEditing(null)
    setConfirm(false)
    setTarget({number})
  }

  useEffect(()=>{
    if(confirm){heading.current?.focus();return}
    if(target===null)return
    const row=document.getElementById('omr-'+exam+'-'+target.number)
    row?.querySelector('button')?.focus({preventScroll:true})
    row?.scrollIntoView?.({block:'center'})
  },[confirm,target,exam])

  useEffect(()=>{
    if(editing!==null)editor.current?.querySelector('button')?.focus()
    else lastReviewTile.current?.focus({preventScroll:true})
  },[editing])

  function updateReview(number:number, answer:number) {
    select(number-1,answer)
    setEditing(null)
  }

  async function loadPhoto(event:ChangeEvent<HTMLInputElement>) {
    const file=event.currentTarget.files?.[0]
    event.currentTarget.value=''
    if(!file||!layout||reading)return
    setReading(true)
    setPhotoError('')
    try {
      const {readCourseOmrPhoto}=await import('@/lib/course-omr-reader')
      const result=await readCourseOmrPhoto(file,layout)
      if (!result.ok) {
        setPhotoError(result.reason==='layout'?'시험에 맞는 '+layout.range+' 답안지를 찍어 주세요.':'답안지를 읽지 못했어요. 네 모서리가 보이게 다시 찍거나 직접 입력해 주세요.')
        return
      }
      persist(mergeOmrScan(answers,flags,result.scan))
      setConfirm(true)
    } catch(error) {
      setPhotoError(error instanceof Error && error.name==='Error'
        ? error.message
        : '사진을 열 수 없어요. 다시 찍거나 직접 입력해 주세요.')
    } finally { setReading(false) }
  }

  if(submitted) return <p role="status" className="rounded-xl bg-secondary p-4 font-bold">답안 제출 완료
    <span className="mt-2 block">{submitted}</span>
    <span className="mt-2 block text-sm font-normal">해설이 있는 문제는 분석의 오답노트에서 확인하세요.</span>
    <a className="mt-3 flex min-h-11 items-center underline" href={'/course/task/omr/'+exam}>결과 및 오답 복습</a></p>

  const tabletRows=size===45
    ? 'md:grid-rows-[repeat(23,auto)] min-[56rem]:grid-cols-3 min-[56rem]:grid-rows-[repeat(15,auto)]'
    : 'md:grid-rows-6'
  return <div className="grid gap-3">
    <StudentTaskTour key={confirm?"confirm":"answers"} reader={id} lesson={confirm?"confirm":"answers"} paused={reading || editing!==null}/>
    {!confirm&&layout&&<section className="grid gap-2 rounded-xl border bg-card p-3">
      <input ref={photo} type="file" accept="image/*" capture="environment" hidden onChange={loadPhoto} disabled={reading}/>
      <ActionControl treatment="surface" type="button" onClick={()=>photo.current?.click()} disabled={reading}
        className="flex min-h-11 items-center justify-center gap-2 rounded-xl border bg-background px-3 text-sm font-bold disabled:opacity-50">
        {reading?<><LoaderCircle aria-hidden className="size-4 motion-safe:animate-spin"/>사진 읽는 중…</>:<><Camera aria-hidden size={18}/>답안지 촬영</>}
      </ActionControl>
      <p className="text-sm text-muted-foreground">
        {layout.range} 마킹과 네 모서리가 모두 보이게 찍어 주세요.{size===45?' 듣기 1~17번은 직접 입력해 주세요.':''}
      </p>
      {reading&&<p role="status" className="sr-only">답안지 사진을 읽고 있어요.</p>}
      {photoError&&<AlertMessage className="text-sm text-destructive">{photoError}</AlertMessage>}
    </section>}
    {!confirm&&<p className="text-sm"><strong>직접 입력</strong> · 문제 번호 옆에서 고른 답을 눌러 주세요.</p>}
    <p data-study-guide="count" role="status" className="sticky top-0 z-10 flex min-h-12 flex-wrap items-center justify-between gap-1 border-b bg-background py-1 text-sm">
      <b>{size-missing.length} / {size} 입력</b>
      <span className="text-xs text-muted-foreground">{stored?'이 탭에 임시 저장':'임시 저장 불가'}</span>
      {!confirm&&missing.length>0&&<ActionControl type="button" disabled={reading} className="min-h-11 px-1 font-bold text-primary" onClick={()=>jump(missing[0])}>빈칸 {missing.length}개</ActionControl>}
      <span aria-hidden className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-primary" style={{width:100*(size-missing.length)/size+'%'}}/></span>
    </p>
    {!confirm&&size>12&&<nav aria-label="문항 구간 이동" className="grid grid-cols-3 gap-2">
      {Array.from({length:Math.ceil(size/15)},(_,i)=>{
        const start=i*15+1,end=Math.min(size,start+14)
        const blank=missing.filter(n=>n>=start&&n<=end)
        return <ActionControl treatment="surface" key={start} type="button" disabled={reading} onClick={()=>jump(blank[0]??start)} className="min-h-14 rounded-xl bg-muted text-sm font-bold">
          {start}–{end}번<span className="block text-xs font-medium text-muted-foreground">{blank.length?'미입력 '+blank.length:'입력 완료'}</span>
        </ActionControl>
      })}
    </nav>}
    {!confirm?<fieldset disabled={reading} className="grid min-w-0 gap-3">
      <div className={`max-md:divide-y max-md:rounded-xl max-md:border border-[var(--share-line)] bg-[var(--share-canvas)] md:grid md:grid-flow-col md:grid-cols-2 md:gap-x-4 ${tabletRows}`}>
        {answers.map((answer,i)=>{
          const number=i+1
          const flag=flags[number]
          return <div data-study-guide={i===0?"choice":undefined} key={number} id={'omr-'+exam+'-'+number} className="grid grid-cols-6 items-center text-center focus-within:bg-[var(--share-blue-bg)] md:border-b md:tabular-nums">
            <b className="md:grid md:h-full md:place-items-center md:bg-card">{number}</b>
            <ChoiceButtons number={number} answer={answer} onChoose={n=>select(i,answer===n&&!flag?0:n)}/>
            {flag&&<div className="col-span-6 flex items-center justify-between gap-2 px-3 text-sm">
              <span className="text-destructive">{flagLabels[flag]}</span>
              <ActionControl type="button" className="min-h-11 underline" aria-label={number+'번 빈칸으로 두기'} onClick={()=>select(i,0)}>빈칸으로 두기</ActionControl>
            </div>}
          </div>
        })}
      </div>
      <ActionControl treatment="primary" data-study-guide="check" type="button" onClick={()=>setConfirm(true)} className="min-h-[52px] rounded-[15px] bg-primary font-bold text-primary-foreground disabled:opacity-50">제출 전 확인</ActionControl>
    </fieldset>:<>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-bold">답안 확인</h2>
      <ActionForm submitAction={submitAction} disabled={flagged.length>0||editing!==null||missing.length===size}
        fields={{op:'attempt',classId,weekId,exam,answers:JSON.stringify(answers)}} label="최종 제출"
        onSaved={message=>{setSubmitted(message||'저장 완료');try{sessionStorage.removeItem(storageKey)}catch{}}}>
        {flagged.length>0&&<AlertMessage className="text-sm font-bold text-destructive">
          확인할 답안 {flagged.length}개가 있어요. 번호를 눌러 답을 고르거나 빈칸으로 두세요.
        </AlertMessage>}
        {missing.length>0
          ? <p className="text-sm"><strong>미응답 {missing.length}개</strong> · {missing.length===size?'답을 한 개 이상 입력해 주세요.':'빈칸은 오답으로 처리돼요.'}</p>
          : !flagged.length&&<p>모두 마킹했습니다.</p>}
        {editing!==null&&<div ref={editor} className="grid gap-2 rounded-xl border bg-card p-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold">{editing}번 답안 수정</h3>
            <ActionControl type="button" className="min-h-11 px-2 text-sm" onClick={()=>setEditing(null)}>닫기</ActionControl>
          </div>
          {flags[editing]&&<p className="text-sm text-destructive">{flagLabels[flags[editing]]}</p>}
          <ChoiceButtons number={editing} answer={answers[editing-1]} onChoose={answer=>updateReview(editing,answer)}/>
          <ActionControl type="button" aria-label={editing+'번 빈칸으로 두기'} className="min-h-11 text-sm underline" onClick={()=>updateReview(editing,0)}>
            빈칸으로 두기
          </ActionControl>
        </div>}
        <div className="grid grid-cols-4 gap-2 min-[360px]:grid-cols-5 md:grid-cols-9">
          {answers.map((answer,i)=>{
            const number=i+1
            const label=flags[number]?flagLabels[flags[number]]:answer?numbers[answer-1]:'빈칸'
            return <ActionControl data-study-guide="edit" key={number} type="button" aria-expanded={editing===number} onClick={event=>{
              lastReviewTile.current=event.currentTarget
              setEditing(number)
            }} aria-label={number+'번 '+label}
              className={`grid min-h-12 min-w-0 content-center rounded-xl border px-1 text-center text-xs ${flags[number]?'border-destructive text-destructive':'bg-secondary'}`}>
              <span className="font-bold">{number}번</span>
              <span className="break-keep">{label}</span>
            </ActionControl>
          })}
        </div>
        <p className="text-sm text-muted-foreground">제출한 답안은 수정할 수 없어요.</p>
        <ActionControl type="button" className="min-h-11 disabled:opacity-50" onClick={()=>jump(flagged[0]??1)}>답안 수정</ActionControl>
      </ActionForm>
    </>}
  </div>
}

function ChoiceButtons({ number, answer, onChoose }: {number:number;answer:number;onChoose:(value:number)=>void}) {
  return <div className="col-span-5 grid grid-cols-5">
    {choices.map(value=><ActionControl key={value} type="button"
      className="min-h-11 text-lg aria-pressed:rounded-xl aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      aria-label={number+'번 답 '+value} aria-pressed={answer===value} onClick={()=>onChoose(value)}>{numbers[value-1]}</ActionControl>)}
  </div>
}
