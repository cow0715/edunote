'use client'

import {useQuery} from '@tanstack/react-query'
import {createContext,useContext,useEffect,type ReactNode} from 'react'
import Link from 'next/link'
import {ChevronRight,MessageCircleQuestion} from 'lucide-react'
import {questionSummary} from './queries'

type Summary=Awaited<ReturnType<typeof questionSummary>>
const SummaryContext=createContext<{
  data:Summary|undefined
  isError:boolean
  refetch:()=>Promise<unknown>
}|null>(null)

// Keep one timer and listener even when the sidebar, sheet and dashboard are mounted together.
export function QuestionSummaryProvider({owner,children}:{owner:string;children:ReactNode}){
  const {data,isError,refetch}=useQuery({
    queryKey:['question-summary',owner],queryFn:()=>questionSummary(),
    refetchInterval:60000,refetchOnWindowFocus:'always',gcTime:0,retry:1,
  })
  useEffect(()=>{
    const refresh=()=>void refetch()
    window.addEventListener('question-count-change',refresh)
    return ()=>window.removeEventListener('question-count-change',refresh)
  },[refetch])
  return <SummaryContext.Provider value={{data,isError,refetch}}>{children}</SummaryContext.Provider>
}

export function useSummary(){
  const summary=useContext(SummaryContext)
  if(!summary)throw Error('질문 집계가 연결되지 않았습니다.')
  return summary
}

function usePending(){
  const {data}=useSummary()
  return {count:(data?.course??0)+(data?.site??0),oldest:data?.oldestMinutes}
}

export function QuestionBadge(){
  const {count}=usePending()
  return count?<span aria-label={'미답변 '+count+'건'} className="ml-auto rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{count}</span>:null
}

export function MobileQuestions(){
  const {count}=usePending()
  if(!count)return null
  return <Link href="/question-center" aria-label={'미답변 질문 '+count+'건 보기'}
    className="inline-flex min-h-11 items-center rounded-control px-1 text-sm font-semibold text-[var(--share-blue-deep)] hover:bg-muted">
    <span className="whitespace-nowrap rounded-full bg-[var(--share-blue-bg)] px-3 py-1.5">미답변 {count>99?'99+':count}</span>
  </Link>
}

function elapsed(minutes:number){
  if(minutes<1)return '방금 전'
  if(minutes<60)return minutes+'분 전'
  if(minutes<1440)return Math.floor(minutes/60)+'시간 전'
  return Math.floor(minutes/1440)+'일 전'
}

export function PendingQuestions(){
  const {count,oldest}=usePending()
  if(!count)return null
  return <Link href="/question-center" className="mt-4 flex min-h-14 items-center gap-3 rounded-panel bg-card p-5 hover:bg-accent print:hidden">
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]">
      <MessageCircleQuestion aria-hidden className="size-5"/>
    </span>
    <span className="grid min-w-0 flex-1 gap-1 break-keep [overflow-wrap:anywhere]">
      <span className="font-semibold text-foreground">답변을 기다리는 질문 <strong className="text-[var(--share-blue-deep)]">{count}건</strong></span>
      {oldest!=null&&<span className="text-sm text-muted-foreground">가장 오래된 질문 · {elapsed(oldest)}</span>}
    </span>
    <ChevronRight aria-hidden className="size-5 shrink-0 text-muted-foreground"/>
  </Link>
}
