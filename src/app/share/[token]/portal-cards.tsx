'use client'
import { RecordEmpty } from '@/components/course/record-empty'
import { ActionControl } from '@/components/ui/interaction'

import {useState} from 'react'
import {ReportPicker} from '@/components/course/report-picker'
import {Card} from './share-components'
import {ATT_DOT} from './share-tokens'
import type {ShareData} from './share-types'

const status={present:'출석',late:'지각',absent:'결석'}
const monthName=(m:string)=>m.slice(0,4)+'년 '+Number(m.slice(5))+'월'

function attendanceRows(data:ShareData){
  return [
    ...data.attendance.map(r=>({...r,kind:'수업'})),
    ...(data.clinicAttendance??[]).map(r=>({...r,kind:'클리닉'})),
  ].sort((a,b)=>b.date.localeCompare(a.date))
}

function AttendanceRow({r}:{r:ReturnType<typeof attendanceRows>[number]}){
  return <div className="flex min-h-16 flex-wrap items-center gap-2 border-b border-[var(--share-line)] py-3 text-sm last:border-0">
        <time className="tabular-nums" dateTime={r.date}>{r.date}</time><span className="text-[var(--share-muted)]">{r.kind}{'clinic_slot' in r&&r.clinic_slot?' · '+r.clinic_slot.starts_at.slice(0,5):''}</span>
        {'scanned_at' in r&&r.scanned_at&&r.status!=='absent'&&<time dateTime={r.scanned_at} className="whitespace-nowrap text-[13px] tabular-nums text-[var(--share-body2)]">
          등원 {new Date(r.scanned_at).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})}
        </time>}
        <b className="ml-auto" style={{color:r.status==='absent'?'var(--share-red-deep)':undefined}}>{status[r.status]}</b>
      </div>
}

export function RecentAttendance({data,onOpen}:{data:ShareData;onOpen:()=>void}){
  const recent=attendanceRows(data).slice(0,3)
  if(!recent.length)return null
  return <section aria-label="최근 출결" className="learner-surface">
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h2 className="text-lg font-bold">최근 출결</h2>
      <ActionControl type="button" className="min-h-11 text-sm font-semibold text-[var(--share-blue-deep)]" onClick={onOpen}>출결 전체 보기</ActionControl>
    </div>
    {recent.map(r=><AttendanceRow key={r.kind+r.id} r={r}/>)}
  </section>
}

export function PortalAttendance({data,parent,onPeriod}:{onPeriod?:()=>void;data:ShareData;parent?:boolean}){
  const [scope,setScope]=useState('전체')
  const [selected,setSelected]=useState('')
  const [dayFilter,setDayFilter]=useState('')
  const [onlyIssues,setOnlyIssues]=useState(false)
  const all=attendanceRows(data)
  const records=all.filter(r=>scope==='전체'||scope===r.kind)
  const months=[...new Set(records.map(r=>r.date.slice(0,7)))]
  const month=months.includes(selected)?selected:months[0]
  const rows=records.filter(r=>r.date.startsWith(month))
  const filteredDay=rows.filter(r=>r.date===dayFilter)
  const issues=rows.filter(r=>r.status!=='present')
  const latestIssue=records.find(r=>r.status!=='present')
  const [year,num]=month?.split('-').map(Number)??[0,0]
  const first=new Date(year,num-1,1).getDay()
  const length=new Date(year,num,0).getDate()
  const title=scope==='전체'?(data.attendance.length?'수업 출결':'클리닉 출결'):scope+' 출결'
  const combined=scope==='전체'&&!!data.attendance.length&&!!data.clinicAttendance?.length
  if(!all.length)return <RecordEmpty title="아직 출결 기록이 없어요" action={onPeriod&&
    <ActionControl treatment="row" className="mt-2 min-h-11 text-sm font-semibold text-primary" onClick={onPeriod}>다른 기간 확인하기</ActionControl>}>
    선생님이 출결을 기록하면 수업 날짜별로 출석, 지각, 결석을 확인할 수 있어요.
  </RecordEmpty>
  return <section className="grid min-w-0 gap-4">
    {data.attendance.length>0&&!!data.clinicAttendance?.length&&<div className="flex gap-2">
      {['전체','수업','클리닉'].map(k=><ActionControl key={k} type="button" aria-pressed={scope===k}
        onClick={()=>{setScope(k);setOnlyIssues(false);setDayFilter('')}} className="min-h-11 flex-1 rounded-full bg-[var(--share-card)] text-sm font-bold aria-pressed:bg-[var(--share-ink)] aria-pressed:text-[var(--share-card)]">{k}</ActionControl>)}
    </div>}
    <div className="learner-surface">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="font-extrabold">{combined?'수업·클리닉 출결':title}</h2>
        <span className="text-xs text-[var(--share-muted)]">누적 {records.length}회 기록</span>
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-[var(--share-line-strong)] text-center">
        {(['present','late','absent'] as const).map(key=><div key={key}>
          <dt className="text-xs font-semibold text-[var(--share-muted)]">{status[key]}</dt>
          <dd className="mt-1 text-[26px] font-bold tabular-nums">{records.filter(r=>r.status===key).length}회</dd>
        </div>)}
      </dl>
    </div>
    {parent&&latestIssue&&<ActionControl treatment="row" type="button" className="grid min-h-14 gap-1 rounded-2xl bg-[var(--share-blue-bg)] p-4 text-left text-sm"
      onClick={()=>{setSelected(latestIssue.date.slice(0,7));setOnlyIssues(true);setDayFilter('');document.getElementById('attendance-list')?.scrollIntoView?.({block:'nearest'})}}>
      <strong>최근 {latestIssue.kind} {status[latestIssue.status]} · {latestIssue.date}</strong>
      <span className="font-semibold text-[var(--share-blue-deep)]">해당 월 지각·결석 확인하기 →</span>
    </ActionControl>}
    <div className="attendance-month rounded-panel bg-[var(--share-card)] px-3 py-5" role="group" aria-label={title+' 달력 · '+monthName(month)}>
      <div className="flex min-h-11 flex-wrap items-center justify-between gap-1">
        {months.length>1?<ReportPicker title="월별 출결 선택" value={month} options={months.map(m=>({value:m,label:monthName(m)}))} className="bg-[var(--share-box)]" onPick={m=>{setSelected(m);setOnlyIssues(false);setDayFilter('')}}/>:<h3 className="font-bold">{monthName(month)}</h3>}
        <span className="text-[13px] font-semibold text-[var(--share-body2)]">출석 {rows.length-issues.length} · 지각 {rows.filter(r=>r.status==='late').length} · 결석 {rows.filter(r=>r.status==='absent').length}</span>
      </div>
      <div className="attendance-days mt-2 grid grid-cols-7 gap-x-0.5 text-center text-[13px] tabular-nums">
        {Array.from('일월화수목금토',d=><span className="py-2 text-xs font-bold text-[var(--share-muted)]" key={d}>{d}</span>)}
        {Array.from({length},(_,i)=>{
          const day=rows.filter(r=>Number(r.date.slice(8))===i+1)
          const date=day[0]?.date
          return <div key={i} data-record={date} style={i===0?{gridColumnStart:first+1}:undefined} className="grid min-h-11 place-items-center py-0.5">
            {date?<ActionControl type="button" aria-label={date+' · '+day.map(r=>r.kind+' '+status[r.status]).join(', ')}
              aria-pressed={dayFilter===date} aria-controls="attendance-list"
              onClick={()=>{
                setDayFilter(dayFilter===date?'':date)
                setOnlyIssues(false)
                document.getElementById('attendance-list')?.scrollIntoView?.({block:'nearest'})
              }}
              className="grid min-h-11 w-full content-center gap-1 rounded-2xl bg-[var(--share-blue-bg)] font-bold aria-pressed:ring-2 aria-pressed:ring-inset aria-pressed:ring-[var(--share-blue-deep)]">
              <span>{i+1}<span className="attendance-weekday">일 ({'일월화수목금토'[(first+i)%7]})</span></span>
              <span aria-hidden className="flex flex-wrap justify-center gap-1">{day.map(r=><span key={r.kind+r.id} className={'size-1.5 '+(r.kind==='수업'?'rounded-full':'rounded-[1px]')} style={{background:ATT_DOT[r.status]}}/>)}</span>
            </ActionControl>:<span className="text-[var(--share-muted)]">{i+1}</span>}
          </div>
        })}
      </div>
      <div className="flex flex-wrap justify-center gap-3 pt-2 text-xs text-[var(--share-body2)]">
        {combined&&<span>● 수업　■ 클리닉</span>}
        {(['present','late','absent'] as const).map(k=><span key={k} className="flex items-center gap-1"><span className="size-2 rounded-full" style={{background:ATT_DOT[k]}}/>{status[k]}</span>)}
      </div>
    </div>
    <div id="attendance-list" className="learner-surface mb-5 scroll-mb-24">
      <div className="flex min-h-11 items-center justify-between border-b border-[var(--share-line-strong)]">
        <h3 className="text-[15px] font-bold">날짜별 기록</h3>
        {filteredDay.length>0?<ActionControl type="button" className="min-h-11 text-sm font-semibold text-[var(--share-blue-deep)]" onClick={()=>setDayFilter('')}>한 달 전체 보기</ActionControl>:!!issues.length&&<ActionControl type="button" className="min-h-11 text-[13px] font-bold text-[var(--share-blue-deep)]" aria-pressed={onlyIssues} onClick={()=>setOnlyIssues(!onlyIssues)}>{onlyIssues?'전체 보기':'지각·결석만 보기'}</ActionControl>}
      </div>
      {(filteredDay.length?filteredDay:onlyIssues&&issues.length?issues:rows).map(r=><AttendanceRow key={r.kind+r.id} r={r}/>)}
    </div>
  </section>
}

export function ParentMetrics({data,rates,onOpen}:{data:ShareData;rates?:{homework:number|null;vocab:number|null};onOpen:()=>void}){
  const attendance=data.attendance
  const attended=attendance.filter(a=>a.status!=='absent').length
  const legacy=data.weeks.flatMap(w=>{
    const score=data.weekScores.find(s=>s.week_id===w.id)
    return score?[{w,score}]:[]
  }).sort((a,b)=>(b.w.start_date??'').localeCompare(a.w.start_date??''))
  const hw=legacy.filter(r=>r.score.homework_done!=null&&r.w.homework_total>0)
  const total=hw.reduce((n,r)=>n+r.w.homework_total,0)
  const completion=rates?.homework??(total?Math.round(hw.reduce((n,r)=>n+(r.score.homework_done??0),0)/total*100):null)
  return (
    <Card title="기간별 학습 현황" aside={<ActionControl className="-my-3 -mr-2 min-h-11 px-2 font-bold text-[var(--share-blue)]" onClick={onOpen}>출결 보기 ›</ActionControl>}>
      <dl className="grid grid-cols-3 divide-x divide-[var(--share-line)] text-center">
        {[['출석률',attendance.length?Math.round(100*attended/attendance.length):null],['숙제 완료율',completion],['단어 통과율',rates?.vocab]].map(([label,value])=>
          <div key={label}><dt className="text-xs text-[var(--share-muted)]">{label}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums">{value==null?'—':value+'%'}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs text-[var(--share-muted)]">출석은 지각 포함{rates?.homework != null && ' · 숙제는 모두 마친 주의 비율'}</p>
    </Card>
  )
}
