'use client'
import { ActionControl } from '@/components/ui/interaction'

import type { ReactNode } from 'react'
import {
  BookOpen, BookOpenCheck, CalendarCheck, ChartColumn, ChevronRight, ClipboardList,
  FolderOpen, Languages, MessageCircle, CircleUserRound, type LucideIcon,
} from 'lucide-react'
import { LearningLink } from './learning-link'

type Destination = 'lessons'|'score'|'wrongnote'|'vocab'|'attendance'|'analysis'|'resources'|'questions'
const items:Record<Destination,[string,LucideIcon]> = {
  lessons:['수업·숙제',BookOpen], score:['시험',ClipboardList], wrongnote:['오답노트',BookOpenCheck],
  vocab:['단어장',Languages], attendance:['출결',CalendarCheck], analysis:['성적 분석',ChartColumn],
  resources:['자료실',FolderOpen], questions:['질문',MessageCircle],
}
type View = 'home'|'menu'|'lessons'|'analysis'
export function StudentMenu({view,open,questions,clinic,resources,homeworkId}:{
  homeworkId?:string
  view:View
  open:(target:Exclude<Destination,'questions'>)=>void
  questions:string
  clinic?:ReactNode
  resources:boolean
}) {
  const tone:Record<Destination,string>={score:'study',lessons:'work',wrongnote:'review',vocab:'words',attendance:'time',analysis:'trend',questions:'talk',resources:'files'}
  const full = view==='menu'
  function item(key:Destination) {
    const row=full||view==="home"&&["attendance","analysis","resources","questions"].includes(key)
    if (key==='resources' && !resources) return null
    const [name,Icon]=items[key]
    const label=view==='analysis' && key==='score'?'시험 결과':view==='home' && key==='lessons'?'숙제':name
    const className=row||view!=='home'
      ? 'flex min-h-16 min-w-0 items-center gap-3 rounded-xl px-1 text-[16px] font-semibold hover:bg-[var(--share-box)]'
      : 'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl text-[13px] font-semibold motion-safe:active:scale-95'
    const content=<>
      <span className="learner-icon" data-tone={tone[key]}>
        <Icon size={23} aria-hidden/>
      </span>
      {label}
      {row && <ChevronRight className="ml-auto shrink-0 text-[var(--share-muted)]" size={15} aria-hidden/>}
    </>
    if(view==='home'&&key==='lessons'&&homeworkId){
      return <LearningLink key={key} className={className} href={'/course/task/homework/'+homeworkId}>{content}</LearningLink>
    }
    return key==='questions'
      ? <LearningLink key={key} className={className} href={view==="menu"?questions:questions+"?from="+view}>{content}</LearningLink>
      : <ActionControl key={key} type="button" className={className} onClick={()=>open(key)}>{content}</ActionControl>
  }
  function group(title:string,keys:Destination[]) {
    return <section className="learner-surface">
      <h2 className="pb-2 text-[18px] font-bold">{title}</h2>
      <div className="grid grid-cols-1 divide-y divide-[var(--share-line)] md:grid-cols-2 md:gap-x-4">{keys.map(item)}</div>
    </section>
  }
  if(full) return <div className="grid gap-4">
    {group('학습',['lessons','score','vocab','wrongnote'])}
    {group('기록',['analysis','attendance'])}
    {group('자료와 질문',['resources','questions'])}
    <LearningLink href={questions==='/questions'?'/account':'/course/account'}
      className="flex min-h-14 items-center gap-2 border-t border-[var(--share-line)] px-2 text-sm font-semibold">
      <CircleUserRound size={20} aria-hidden/>내 계정
      <ChevronRight className="ml-auto text-[var(--share-muted)]" size={15} aria-hidden/>
    </LearningLink>
    {clinic}
  </div>
  if(view==='home'){
    const keys:Destination[]=['score','lessons','vocab','wrongnote']
    return <>
      <div role="group" aria-label="학습 바로가기" className="learner-surface grid grid-cols-4 gap-x-1 gap-y-5">
        {keys.map(item)}
      </div>
      {group('더 찾아보기',['questions','resources','analysis','attendance'])}
      {clinic}
    </>
  }
  const links:Destination[]=view==='lessons'?['score','vocab','questions']:['score','wrongnote','attendance']
  return <div role="group" aria-label="학습 바로가기" className="grid grid-flow-col auto-cols-fr auto-rows-[minmax(6rem,auto)] gap-2 [&>*]:flex-col [&>*]:justify-center [&>*]:gap-2 [&>*]:rounded-[20px] [&>*]:bg-[var(--share-card)] [&>*]:text-[14px]">
    {links.map(item)}
  </div>
}
