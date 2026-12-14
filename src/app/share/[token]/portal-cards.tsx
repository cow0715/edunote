import { Card } from './share-components'
import type { ShareData } from './share-types'

const status={present:'출석',late:'지각',absent:'결석'}
export function PortalAttendance({data}:{data:ShareData}){
  const records=[...data.attendance].sort((a,b)=>b.date.localeCompare(a.date))
  return <Card title="수업 출결" aside={records.length+'회 기록'}>
    <div className="mb-3 flex gap-4 text-sm">{(['present','late','absent'] as const).map(key=>
      <span key={key}>{status[key]} <b>{records.filter(r=>r.status===key).length}</b></span>)}</div>
    {records.map(r=><div key={r.id} className="flex justify-between border-t border-[var(--share-line)] py-3 text-sm">
      <span>{r.date}</span><b className={r.status==='absent'?'text-[var(--share-red)]':''}>{status[r.status]}</b>
    </div>)}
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
  const memo=legacy.find(r=>r.score.memo?.trim())
  return <>
    <Card title="학습 요약" aside={<button className="font-bold text-[var(--share-blue)]" onClick={onOpen}>출결 보기 ›</button>}>
      <dl className="grid grid-cols-3 divide-x divide-[var(--share-line)] text-center">
        {[['출석률',attendance.length?Math.round(100*attended/attendance.length):null],['숙제 완료율',completion],['단어 통과율',rates?.vocab]].map(([label,value])=>
          <div key={label}><dt className="text-xs text-[var(--share-muted)]">{label}</dt><dd className="mt-1 text-[22px] font-extrabold tabular-nums">{value==null?'—':value+'%'}</dd></div>)}
      </dl>
      <p className="mt-3 text-xs text-[var(--share-muted)]">기록된 수업 기준 · 지각 포함 · 미기록은 — 표시</p>
    </Card>
    {memo&&<Card title="선생님 코멘트" aside={memo.w.week_number+'주차'}><p className="whitespace-pre-wrap text-sm">{memo.score.memo}</p></Card>}
  </>
}
