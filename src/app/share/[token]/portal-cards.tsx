'use client'

import {useState} from 'react'
import {ReportPicker} from '@/components/course/report-picker'
import { AttendanceCalendar, Card } from './share-components'
import type { ShareData } from './share-types'

const status={present:'출석',late:'지각',absent:'결석'}
type RecordRow=ShareData['attendance'][number]|ShareData['clinicAttendance'][number]
const kind=(row:RecordRow)=>'clinic_slot_id' in row?'클리닉':'수업'

export function PortalAttendance({data,parent}:{data:ShareData;parent?:boolean}){
  const [combined,setCombined]=useState(false)
  const [jump,setJump]=useState<RecordRow>()
  const clinic=data.clinicAttendance??[]
  const both=!!data.attendance.length&&!!clinic.length
  const all=[...data.attendance,...clinic]
  const latest=parent&&all.filter(r=>r.status!=='present').sort((a,b)=>b.date.localeCompare(a.date))[0]
  return <>
    {both&&<button type="button" className="min-h-11 text-sm font-bold text-[var(--share-blue-deep)]" aria-pressed={combined}
      onClick={()=>{setCombined(!combined);setJump(undefined)}}>{combined?'수업·클리닉 따로 보기':'수업·클리닉 함께 보기'}</button>}
    {latest&&<button type="button" className="min-h-11 text-sm font-bold text-[var(--share-blue-deep)]"
      onClick={()=>{setCombined(both);setJump({...latest})}}>최근 {kind(latest)} {status[latest.status]} · {latest.date} 보기</button>}
    {combined&&both?<AttendanceCard rows={all} combined jump={jump}/>:<>
      {(data.attendance.length>0||!clinic.length)&&<AttendanceCard rows={data.attendance} jump={jump}/>}
      {!!clinic.length&&<AttendanceCard rows={clinic} clinic jump={jump}/>}
    </>}
  </>
}

function AttendanceCard({rows,clinic=false,combined=false,jump}:{rows:RecordRow[];clinic?:boolean;combined?:boolean;jump?:RecordRow}){
  const [selected,setSelected]=useState('')
  const [date,setDate]=useState('')
  const [issues,setIssues]=useState(false)
  const [applied,setApplied]=useState<RecordRow>()
  if(jump&&jump!==applied){
    setApplied(jump)
    setSelected(jump.date.slice(0,7))
    setDate('')
    setIssues(true)
  }
  const records=[...rows].sort((a,b)=>b.date.localeCompare(a.date))
  const months = new Map<string,typeof records>()
  for (const row of records) {
    const key = row.date.slice(0,7)
    const rows = months.get(key) ?? []
    rows.push(row)
    months.set(key,rows)
  }
  const list = (rows: typeof records) => rows.map(r=><div key={kind(r)+r.id} className="flex justify-between border-t border-[var(--share-line)] py-3 text-sm">
    <time className="tabular-nums text-[var(--share-body2)]" dateTime={r.date}>{r.date}</time>
    {combined&&<span>{kind(r)}</span>}
    {'clinic_slot' in r&&r.clinic_slot&&<span>{r.clinic_slot.starts_at.slice(0,5)}</span>}
    <b className={r.status==='absent'?'text-[var(--share-red-deep)]':''}>{status[r.status]}</b>
  </div>)
  const monthView = (items: typeof records) => <>
    <p className="mb-2 text-sm font-semibold text-[var(--share-body2)]">{Number(items[0].date.slice(5,7))}월 · {(['present','late','absent'] as const).filter(key=>!clinic||key!=='late').map(key=>status[key]+' '+items.filter(r=>r.status===key).length+'회').join(' · ')}</p>
    <AttendanceCalendar attendance={items} variant={combined?'both':clinic?'clinic':'regular'} externalMonth={months.size>1}
      selectedDate={date} onDate={value=>{setDate(value===date?'':value);setIssues(false)}}/>
    {combined&&<p className="mt-1 text-xs text-[var(--share-muted)]">● 수업　■ 클리닉</p>}
    {date?<button type="button" className="min-h-11 text-sm font-bold text-[var(--share-blue-deep)]" onClick={()=>setDate('')}>한 달 전체 보기</button>
      :items.some(r=>r.status!=='present')&&<button type="button" className="min-h-11 text-sm font-bold text-[var(--share-blue-deep)]"
        aria-pressed={issues} onClick={()=>setIssues(!issues)}>{issues?'전체 보기':clinic?'결석만 보기':'지각·결석만 보기'}</button>}
    <div className="mt-3">{list(items.filter(r=>date?r.date===date:!issues||r.status!=='present'))}</div>
  </>
  const current=months.has(selected)?selected:records[0]?.date.slice(0,7)
  const label=clinic?'클리닉 월별 출결':'월별 출결'
  return <Card title={combined?'수업·클리닉 출결':clinic?'클리닉 출결':'수업 출결'} aside={'누적 '+records.length+'회 기록'}>
    <div className="mb-4 flex divide-x divide-[var(--share-line)] rounded-[14px] bg-[var(--share-box-on-card)] py-3">{(['present','late','absent'] as const).filter(key=>!clinic||key!=='late').map(key=>
      <span key={key} className="flex flex-1 flex-col items-center gap-1 text-xs font-medium text-[var(--share-muted)]">{status[key]} <b className={'text-xl tabular-nums '+(key==='absent'&&records.some(r=>r.status==='absent')?'text-[var(--share-red-deep)]':key==='present'?'text-[var(--share-blue-deep)]':'text-[var(--share-ink)]')}>{records.filter(r=>r.status===key).length}</b></span>)}</div>
    {months.size>1&&<div className="flex min-h-11 items-center justify-between gap-2">
      <h2 className="text-[15px] font-extrabold">{label}</h2>
      <ReportPicker title={label+' 선택'} compact className="max-w-[53%]" value={current}
        options={Array.from(months,([value,items])=>({value,label:value.slice(0,4)+'년 '+Number(value.slice(5))+'월 · '+items.length+'회'}))}
        onPick={value=>{setSelected(value);setDate('');setIssues(false)}}/>
    </div>}
    {current&&monthView(months.get(current)!)}
    {!records.length&&<p className="text-sm text-[var(--share-muted)]">이 기간에 출결 기록이 없어요.</p>}
  </Card>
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
    <Card title="기간별 학습 현황" aside={<button className="-my-3 -mr-2 min-h-11 px-2 font-bold text-[var(--share-blue)]" onClick={onOpen}>출결 보기 ›</button>}>
      <dl className="grid grid-cols-3 divide-x divide-[var(--share-line)] text-center">
        {[['출석률',attendance.length?Math.round(100*attended/attendance.length):null],['숙제 완료율',completion],['단어 통과율',rates?.vocab]].map(([label,value])=>
          <div key={label}><dt className="text-xs text-[var(--share-muted)]">{label}</dt><dd className="mt-1 text-[20px] font-bold tabular-nums">{value==null?'—':value+'%'}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs text-[var(--share-muted)]">출석은 지각 포함{rates?.homework != null && ' · 숙제는 모두 마친 주의 비율'}</p>
    </Card>
  )
}
