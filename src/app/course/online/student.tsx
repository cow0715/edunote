'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'

import Link from 'next/link'
import {usePortalPreview} from '@/components/course/portal-preview'
import {useCallback,useEffect,useRef,useState} from 'react'
import {useRouter} from 'next/navigation'
import {ChevronLeft,ChevronRight,Check,LayoutGrid} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {WriteStatus} from '@/components/course/write-status'
import {Input} from '@/components/ui/input'
import {checkOnline,saveOnline} from './student-actions'
import type {Attempt,Question} from './model'

export function Waiting({id,failed}:{id:string;failed:boolean}){
  const preview=usePortalPreview()
  const router=useRouter()
  const [late,setLate]=useState(false)
  useEffect(()=>{
    if(preview||failed)return
    let stop=false,timer:ReturnType<typeof setTimeout>
    const poll=async()=>{
      if(stop)return
      try{
        const state=await checkOnline(id)
        if(stop)return
        if(state==='graded'||state==='failed'){router.refresh();return}
      }catch{setLate(true)}
      if(!stop)timer=setTimeout(poll,4000)
    }
    timer=setTimeout(poll,2500)
    const warn=setTimeout(()=>setLate(true),20000)
    return ()=>{stop=true;clearTimeout(timer);clearTimeout(warn)}
  },[id,failed,router,preview])
  return <main className="learner-app mx-auto grid max-w-md gap-4 px-5 py-16 text-center">
    <Check className="mx-auto size-12 rounded-full bg-primary/10 p-2 text-primary" aria-hidden/>
    <h1 className="text-xl font-bold">답안 제출 완료</h1>
    <p role="status" className="break-keep text-sm leading-6 text-muted-foreground">{failed?'답안은 안전하게 저장됐어요. 채점에 문제가 있어 선생님 확인이 필요해요.':late?'채점이 길어지고 있어요. 내 수업에서 나중에 결과를 확인할 수 있어요.':'채점하고 있어요. 화면을 닫아도 채점은 계속됩니다.'}</p>
    <Button variant="action" className="min-h-12" asChild><Link href="/course">내 수업으로</Link></Button>
    <Button variant="outline" className="min-h-12" onClick={()=>router.refresh()}>결과 새로고침</Button>
  </main>
}

type Props={id:string;title:string;due?:string;items:Question[];initial:Pick<Attempt,'answers'|'revision'>|null}
export function OnlineTest({id,title,due,items,initial}:Props){
  const preview=usePortalPreview()
  const router=useRouter()
  const [answers,setAnswers]=useState<string[]>(()=>initial?.answers??items.map(()=>''))
  const [index,move]=useState(()=>Math.max(0,answers.findIndex(a=>!a.trim())))
  const [review,setReview]=useState(false)
  const [saving,status]=useState<'saved'|'dirty'|'saving'|'error'|'conflict'>('saved')
  const [sending,setSending]=useState(false)
  const [sent,done]=useState(false)
  const [hasSaved,setHasSaved]=useState(Boolean(initial))
  const field=useRef<HTMLInputElement>(null)
  const seq=useRef(initial?.revision??0)
  const queue=useRef(Promise.resolve())
  const closed=useRef(false)
  const latest=useRef(answers)
  const last=useRef(answers)
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  const submitLock=useRef(false)
  const persist=useCallback((final=false)=>{
    if(timer.current)clearTimeout(timer.current)
    const job=async()=>{
      if(closed.current){setSending(false);return}
      if(!final&&last.current===latest.current){status('saved');return}
      const copy=latest.current
      if(!final)status('saving')
      try{
        const result=await saveOnline(id,seq.current,copy,final)
        if('conflict' in result){
          closed.current=true
          status('conflict')
          return
        }
        seq.current=result.revision
        last.current=copy
        setHasSaved(true)
        if(result.done){closed.current=true;done(true);router.refresh()}
        else if(latest.current===copy)status('saved')
      }catch{status('error')}
      finally{if(final){submitLock.current=false;setSending(false)}}
    }
    queue.current=queue.current.then(job,job)
  },[id,router])
  useEffect(()=>{
    if(preview)return
    const hide=()=>{if(document.hidden&&!submitLock.current)persist()}
    const leave=(event:BeforeUnloadEvent)=>{if(!closed.current&&last.current!==latest.current){event.preventDefault();event.returnValue=''}}
    document.addEventListener('visibilitychange',hide)
    window.addEventListener('beforeunload',leave)
    return ()=>{document.removeEventListener('visibilitychange',hide);window.removeEventListener('beforeunload',leave);if(timer.current)clearTimeout(timer.current)}
  },[persist,preview])
  const q=items[index]
  const remaining=answers.flatMap((a,i)=>a.trim()?[]:[i])
  const count=items.length-remaining.length
  const locked=!!preview||sending||saving==='conflict'
  function write(value:string){
    if(locked||submitLock.current)return
    const next=latest.current.map((a,i)=>i===index?value:a)
    latest.current=next
    setAnswers(next)
    status('dirty')
    if(timer.current)clearTimeout(timer.current)
    timer.current=setTimeout(()=>persist(),650)
  }
  function go(n:number){
    if(sending)return
    if(saving!=='conflict')persist()
    if(n>=items.length){field.current?.blur();setReview(true)}
    else{
      move(n);setReview(false)
      if(!items[n].options.length){
        if(field.current)field.current.focus({preventScroll:true})
        else requestAnimationFrame(()=>field.current?.focus({preventScroll:true}))
      }
    }
    window.scrollTo(0,0)
  }
  if(sent)return <Waiting id={id} failed={false}/>
  const blank=q.source==='example'
  return <main className="learner-app mx-auto min-h-dvh w-full max-w-xl px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pt-8">
    <header className="mb-5 rounded-panel bg-card px-4 pb-4 pt-2">
      <div className="flex items-center justify-between gap-3">
        <h1 className="min-w-0 text-lg font-bold [overflow-wrap:anywhere]">{title}</h1>
        <Button variant="ghost" className="min-h-12 shrink-0" onClick={()=>go(review?index:items.length)} disabled={sending}><LayoutGrid/>{review?'문제로':'전체'}</Button>
      </div>
      {due&&<p className="text-sm text-muted-foreground">{due}</p>}
      <div className="my-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width:count/items.length*100+'%'}}/></div>
      <div className="flex items-center justify-between gap-2 text-[13px] tabular-nums text-muted-foreground">
        {!review&&remaining.length>0?<ActionControl type="button" className="min-h-11 font-semibold text-primary" disabled={sending} onClick={()=>go(remaining[0])}>입력 {count} / {items.length} · 첫 빈칸으로</ActionControl>:<span>입력 {count} / {items.length}</span>}
        {sending?<span>제출 확인 전까지 기다려 주세요</span>:saving==='saving'?<WriteStatus>답안 저장 중…</WriteStatus>:
          <span role="status">{saving==='dirty'?'저장 대기 중':saving==='error'?'저장 확인 필요':saving==='conflict'?'답안 변경 감지':hasSaved?'저장 완료':'자동 저장'}</span>}
      </div>
    </header>
    {!sending&&(saving==='error'||saving==='conflict')&&<AlertMessage as="div" className="mb-4 rounded-xl bg-muted p-3 text-sm">
      {saving==='conflict'?'다른 화면에 저장된 답안이 있어요. 새로 불러오면 이 화면의 미저장 입력은 사라집니다.':'저장 또는 제출 여부를 확인할 수 없어요. 연결과 응시 기간을 확인하세요.'}
      <Button variant="outline" className="mt-2 min-h-12 w-full" onClick={()=>saving==='conflict'?window.location.reload():persist()}>{saving==='conflict'?'저장된 답안 불러오기':'저장 다시 시도'}</Button>
    </AlertMessage>}
    {review?<section className="grid gap-4">
      <h2 className="text-xl font-bold">{remaining.length?'미입력 '+remaining.length+'문제':'모든 답을 입력했어요'}</h2>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-8">{answers.map((a,i)=><ActionControl treatment="surface" key={i} disabled={sending}
        className={'min-h-12 rounded-xl border font-semibold tabular-nums '+(a.trim()?'border-transparent bg-primary/10 text-primary':'bg-card')}
        aria-label={(i+1)+'번 '+(a.trim()?'입력 완료':'미입력')} onClick={()=>go(i)}>{i+1}</ActionControl>)}</div>
      <p className="text-sm leading-6 text-muted-foreground">번호를 누르면 답을 바꿀 수 있어요. 빈 답은 오답으로 처리되고 제출 후에는 수정할 수 없어요.</p>
      <div className="sticky bottom-0 grid gap-2 bg-background py-3">
        {!!remaining.length&&<Button variant="outline" className="min-h-12" disabled={sending} onClick={()=>go(remaining[0])}>첫 미입력 문제로</Button>}
        <Button variant="action" disabled={locked||!count} className="min-h-[52px] rounded-[15px] text-base" onClick={()=>{
          if(submitLock.current)return
          submitLock.current=true;setSending(true);persist(true)
        }}>{sending?<WriteStatus>답안 제출 중…</WriteStatus>:remaining.length?'미입력 '+remaining.length+'개 포함해 제출':'최종 제출'}</Button>
      </div>
    </section>:<section>
      <div className="mb-4 rounded-panel bg-card p-5">
        <p className="text-sm text-muted-foreground">{index+1}번 · {blank?'빈칸에 맞는 영어 표현':q.source==='example_choice'?'문맥에 맞는 영어 표현':q.source==='example_meaning'?'괄호 안 표현의 뜻':'단어의 뜻'}{q.options.length?'을 고르세요':'을 쓰세요'}</p>
        <h2 lang="en" className={'mt-3 break-words font-semibold '+(q.source.startsWith('example')?'text-xl leading-[1.7]':'text-3xl leading-tight')}>
          {q.prompt.split(/(\([^)]+\))/).map((t,i)=>i%2?<span key={i} className="text-primary">{t}</span>:t)}
        </h2>
      </div>
      {q.options.length?<div className="grid gap-2" role="group" aria-label="보기">{q.options.map((v,k)=>{
        const selected=answers[index]===String(k+1)
        return <ActionControl disabled={locked} key={k} aria-pressed={selected} className="flex min-h-12 items-center gap-3 rounded-2xl border border-transparent bg-card px-4 py-3 text-left text-base leading-[1.7] aria-pressed:border-primary aria-pressed:bg-[var(--share-blue-bg)] aria-pressed:text-[var(--share-blue-deep)]" onClick={()=>write(String(k+1))}>
          <span className="tabular-nums">{k+1}</span>{v}{selected&&<Check className="ml-auto size-4"/>}
        </ActionControl>
      })}</div>:<Input ref={field} aria-label={(index+1)+'번 답안'} lang={blank?'en':'ko'} disabled={locked} value={answers[index]} maxLength={120}
        placeholder={blank?'영어 표현 입력':'한글 뜻 입력'} autoCapitalize="off" autoComplete="off" autoCorrect="off" spellCheck={false}
        enterKeyHint={index===items.length-1?'done':'next'} className="h-14 rounded-xl px-4 text-lg md:text-lg"
        onChange={e=>write(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing&&e.keyCode!==229&&!e.repeat){e.preventDefault();go(index+1)}}}/>}
      <div className="mt-4 flex gap-2">
        <Button variant="outline" className="min-h-12" disabled={!index||sending} onMouseDown={e=>e.preventDefault()} onClick={()=>go(index-1)}><ChevronLeft/>이전</Button>
        <Button variant="action" className="min-h-[52px] flex-1 rounded-[15px] text-base" disabled={sending} onMouseDown={e=>e.preventDefault()} onClick={()=>go(index+1)}>{index===items.length-1?'제출 전 확인':answers[index].trim()?'다음':'건너뛰기'}<ChevronRight/></Button>
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-1 text-sm">
        {saving==='saved'?<Link href="/course" className="inline-flex min-h-12 items-center text-muted-foreground">내 수업</Link>:
          <Button variant="ghost" className="min-h-12" disabled={locked||saving==='saving'} onClick={()=>persist()}>{saving==='saving'?'저장 중…':'답안 저장'}</Button>}
        <Button variant="ghost" className="min-h-12" onClick={()=>go(items.length)}>미입력 {remaining.length}개 · 답안 확인</Button>
      </div>
    </section>}
  </main>
}
