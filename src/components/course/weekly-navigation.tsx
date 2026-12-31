'use client'
import { ActionControl } from '@/components/ui/interaction'

import {CalendarDays,ChevronRight} from 'lucide-react'
import type {CourseReportWeek} from './course-report-metrics'
import {LearningLink} from './learning-link'
import type {ChecklistStatus} from './checklist-status'
import {ReportPicker} from './report-picker'

type Week = {examStates?:string[];checklist?:ChecklistStatus;value:string;label:string;status?:string;resources:boolean;date?:string;upcoming?:boolean}

export function WeeklyNavigation({weeks,week,pick,attendance,parent,exam,metrics}:{
  weeks:Week[];week:Week;pick:(id:string)=>void;attendance:()=>void;parent:boolean;exam:boolean;metrics?:CourseReportWeek
}){
  const ordered=[...weeks].sort((a,b)=>(a.date??a.label.split(" · ")[1]??"").localeCompare(b.date??b.label.split(" · ")[1]??""))
  const usePicker=weeks.length>4||new Set(weeks.map(w=>w.label.split(' · ')[0])).size!==weeks.length
  const status=week.status==='present'?'출석':week.status==='absent'?'결석':week.status==='late'?'지각':'기록 없음'
  return <section aria-label="주차별 탐색" className="learner-surface">
    <div className="flex items-center justify-between gap-2">
      <span className="flex shrink-0 items-center gap-1.5 pl-1 text-xs font-semibold text-[var(--share-body2)]"><CalendarDays size={16} aria-hidden/>{parent?'수업 주차':exam?'시험 주차':'수업 주차'}</span>
      {weeks.length===1&&<span className="text-sm font-semibold">{week.label.replace(/\d{4}-/,"").replace("-","/")}</span>}
      {usePicker&&<ReportPicker title="조회 주차 선택" value={week.value} options={weeks} displayLabel={week.label.replace(/(\d{4})-(\d{2})-(\d{2})$/,(_,year,m,d)=>Number(m)+'/'+Number(d))} className="min-w-0 max-w-[65%]" onPick={pick}/>}
    </div>
    {weeks.length>1 && !usePicker && <div className="mt-4 grid grid-flow-col auto-cols-fr gap-1.5">
      {ordered.map(w=>{
        const date=w.date??w.label.match(/\d{4}-\d{2}-\d{2}/)?.[0]
        return <ActionControl key={w.value} type="button"
          onClick={()=>pick(w.value)}
          aria-pressed={w.value===week.value} aria-label={w.label}
          className="min-h-16 min-w-0 rounded-[15px] bg-[var(--share-box)] px-0.5 text-[15px] font-semibold tabular-nums aria-pressed:bg-[var(--share-blue-solid)] aria-pressed:text-[var(--share-on-solid)]">
          <span className="block truncate">{w.label.split(' · ')[0]}</span>
          {date&&<span className="block text-xs font-medium">{Number(date.slice(5,7))}/{Number(date.slice(8,10))}</span>}
        </ActionControl>
      })}
    </div>}
    {(parent||exam)&&week.examStates?.map((state,index)=><p key={state+index} className="mt-3 text-sm font-semibold text-[var(--share-body2)]">{state}</p>)}
    {!exam&&week.checklist&&!week.upcoming&&<div className="mt-4 border-t border-[var(--share-line)] pt-3">
      {!parent && (week.checklist.state==='pending'||week.checklist.state==='partial')
        ? <LearningLink href={'/course/task/homework/'+week.value} className="flex min-h-13 items-center justify-between gap-2 rounded-2xl bg-[var(--share-blue-solid)] px-4 font-bold text-[var(--share-on-solid)]">
            숙제 체크하기<span className="text-sm">{week.checklist.label}</span>
          </LearningLink>
        : <p className="flex min-h-11 items-center justify-between gap-2 font-semibold">숙제<span>{week.checklist.label}</span></p>}
    </div>}
    {parent&&metrics&&(metrics.mock||metrics.vocab||(!week.checklist&&metrics.homework))&&<div className="mt-6 px-1">
      <h2 className="text-sm font-bold">{week.label.split(' · ')[0]} 학습 요약</h2>
      <ol className="mt-2 grid gap-1">
        {(['homework','mock','vocab'] as const).map(key=>{
          const entry=metrics[key]
          if(!entry||!entry.total||(key==='homework'&&week.checklist))return null
          if(key==='vocab'&&metrics.vocabResult)return <li key={key} className="grid gap-1 py-2">
            <b className="text-[16px] text-[var(--share-blue-deep)]">단어시험 · {metrics.vocabResult}</b>
            <span className="text-sm text-[var(--share-body2)]">첫 시험 {entry.correct} / {entry.total} 정답</span>
          </li>
          const remaining=entry.total-entry.correct
          return <li key={key} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-[15px]">
            <span aria-hidden className="size-2 rounded-full" style={{background:key==="homework"?"#00b493":key==="mock"?"var(--share-blue)":"#9672ed"}}/>
            <span>{{homework:'숙제',mock:'모의고사',vocab:'단어시험'}[key]}</span>
            <b className="ml-auto tabular-nums">{key==='homework'?remaining?remaining+'개 미완료':'모두 완료':entry.correct+' / '+entry.total+' 정답'}</b>
          </li>
        })}
      </ol>
    </div>}
    {!exam&&<ActionControl treatment="row" type="button" onClick={attendance} className="mt-4 flex min-h-12 w-full items-center justify-between gap-2 border-t border-[var(--share-line-strong)] px-1 pt-2 text-[15px] font-semibold">
      수업 출결<span className="flex items-center gap-1 text-[var(--share-blue-deep)]">{week.upcoming?'수업 예정':status}<ChevronRight size={16} aria-hidden/></span>
    </ActionControl>}
  </section>
}
