'use client'

import Link from 'next/link'
import { Fragment, useState } from 'react'
import { Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Bar, BarChart, CartesianGrid, LineChart, Line, XAxis, YAxis } from 'recharts'
import { ChartContainer, ChartTooltip, ChartTooltipContent } from '@/components/ui/chart'
import { sortByWeakness } from '@/lib/wrong-rate'
import { courseDomainScores, courseDomainForType } from '@/lib/course-domain-scores'
import { T } from '@/app/share/[token]/share-tokens'

export type TypePoint = { title:string; correct:number; total:number; available:boolean }
export type TypeSeries = { name:string; total:number; misses:number; points:TypePoint[]; practiceHref?:string }

export function CourseAnalysisCharts({series}:{series:TypeSeries[]}) {
  const [domain,setDomain] = useState<string|null>(null)
  const [domainsOpen,setDomainsOpen] = useState(false)
  const [choice,setChoice] = useState('')
  const [pointIndex,setPointIndex] = useState<number|null>(null)
  const selected = series.find(row=>row.name===choice) ?? series[0]
  if (!selected) return null
  const sorted = sortByWeakness(series.map(row=>({...row,id:row.name,wrong:row.misses})))
  const domains = domainsOpen ? courseDomainScores(series) : []
  const plotted = domains.filter(d=>d.total>0 && d.name!=='기타')
  function comparison(rows:TypeSeries[]) {
    const data=rows.map(row=>({...row,rate:Math.round(100*row.misses/row.total)}))
    return <ChartContainer config={{rate:{label:'오답률',color:T.muted}}} className="aspect-auto w-full" style={{height:data.length*38+12}}>
      <BarChart accessibilityLayer layout="vertical" data={data} margin={{left:0,right:4,top:4,bottom:4}}>
        <XAxis type="number" hide domain={[0,100]}/>
        <YAxis type="category" dataKey="name" width={92} tick={{fontSize:11}} interval={0} tickLine={false} axisLine={false}/>
        <ChartTooltip content={<ChartTooltipContent hideLabel formatter={(_,__,item)=>{const row=item.payload;return row.name+' · '+row.misses+'/'+row.total+' 오답 ('+row.rate+'%)'}}/>}/>
        <Bar dataKey="rate" fill="var(--color-rate)" radius={4} barSize={9} isAnimationActive={false}/>
      </BarChart>
    </ChartContainer>
  }
  const points=selected.points.map((p,i)=>({...p,index:i+1,rate:Math.round(100*p.correct/p.total)}))
  const last=points[pointIndex??points.length-1]??points[points.length-1]
  return <>
    <section className="rounded-[16px] bg-[var(--share-box-on-card)] p-4">
      <h3 className="font-extrabold">유형별 오답률 비교</h3>
      <p className="mt-1 text-xs text-[var(--share-muted)]">출제 수를 반영한 순서 · 막대는 실제 오답률</p>
      {comparison(sorted.slice(0,3))}
      <p className="text-xs text-[var(--share-muted)]">{sorted.slice(0,3).map(r=>r.name+' '+r.misses+'/'+r.total+' 오답').join(' · ')}</p>
      {sorted.length>3 && <details><summary className="min-h-11 cursor-pointer content-center text-sm">나머지 {sorted.length-3}개 유형</summary>{comparison(sorted.slice(3))}</details>}
    </section>
    <details className="min-w-0 rounded-[16px] bg-[var(--share-box-on-card)] px-4 open:pb-4">
      <summary className="min-h-12 cursor-pointer content-center text-sm font-extrabold">회차별 정답률 보기</summary>
      <select aria-label="정답률을 볼 유형" value={selected.name} onChange={e=>{setChoice(e.target.value);setPointIndex(null)}} className="min-h-11 w-full rounded-xl bg-[var(--share-box)] px-3 text-sm font-bold">
        {series.map(row=><option key={row.name}>{row.name}</option>)}
      </select>
      <p className="mt-4 text-xs text-[var(--share-muted)]">{last.title} · {selected.name} 정답률</p>
      <p className="text-xl font-extrabold">{last.correct}/{last.total} 정답 · {last.rate}%</p>
      {points.length===1 ? <p className="mt-2 text-sm text-[var(--share-muted)]">이 유형이 다시 출제되면 회차별 변화가 표시돼요.</p> : <>
        <div className="mt-3" role="img" aria-label={selected.name+' 정답률 '+points.map(p=>p.rate+'%').join(' → ')}>
          <ChartContainer config={{rate:{label:"정답률",color:T.blue}}} className="h-[164px] w-full aspect-auto">
            <LineChart accessibilityLayer data={points} onClick={state=>{const i=Number(state.activeTooltipIndex);if(state.activeTooltipIndex!=null && points[i]) setPointIndex(i)}} margin={{left:0,right:10,top:8,bottom:2}}>
              <CartesianGrid vertical={false} stroke={T.line} strokeDasharray="3 4"/>
              <XAxis dataKey="index" tickFormatter={v=>v+'차'} tick={{fontSize:10,fill:T.muted}} tickLine={false} axisLine={false}/>
              <YAxis domain={[0,100]} ticks={[0,50,100]} width={32} tickFormatter={v=>v+'%'} tick={{fontSize:10,fill:T.muted}} tickLine={false} axisLine={false}/>
              <ChartTooltip content={<ChartTooltipContent hideLabel formatter={(_,__,item)=>{const p=item.payload;return p.title+' · '+p.correct+'/'+p.total+' 정답 ('+p.rate+'%)'}}/>}/>
              <Line type="linear" dataKey="rate" stroke={T.blue} strokeWidth={2.5} dot={{r:3}} isAnimationActive={false}/>
            </LineChart>
          </ChartContainer>
        </div>
        <details><summary className="min-h-11 cursor-pointer content-center text-sm">출제 순서와 문항 수 · {points.length}회</summary>
          <ol>{points.map(p=><li key={p.index} className="flex justify-between gap-2 py-1 text-xs"><span>{p.index}차 · {p.title}</span><span>{p.correct}/{p.total} 정답</span></li>)}</ol>
        </details>
      </>}
    </details>
    <details className="rounded-[16px] bg-[var(--share-box-on-card)] px-4" onToggle={e=>setDomainsOpen(e.currentTarget.open)}>
      <summary className="min-h-12 cursor-pointer content-center text-sm font-extrabold">영역별 누적 성적 보기</summary>
      {domainsOpen && <div className="pb-4">
        {plotted.length>=3 && <ChartContainer config={{rate:{label:'누적 정답률',color:T.blue}}} className="h-[208px] w-full aspect-auto">
          <RadarChart data={plotted} outerRadius="66%" accessibilityLayer onClick={s=>{if(typeof s.activeLabel==='string' && plotted.some(d=>d.name===s.activeLabel))setDomain(s.activeLabel)}}>
            <PolarGrid stroke={T.lineStrong}/>
            <PolarAngleAxis dataKey="name" tick={{fontSize:11,fill:T.body2,cursor:"pointer"}} onClick={(_,i,e)=>{e.stopPropagation();setDomain(plotted[i].name)}}/>
            <PolarRadiusAxis domain={[0,100]} tick={false} axisLine={false}/>
            <ChartTooltip content={<ChartTooltipContent hideLabel formatter={(_,__,item)=>{const d=item.payload;return d.name+' · '+d.correct+'/'+d.total+' 정답 ('+d.rate+'%)'}}/>}/>
            <Radar dataKey="rate" stroke="var(--color-rate)" fill="var(--color-rate)" fillOpacity={0.15} dot={{r:3}} isAnimationActive={false}/>
          </RadarChart>
        </ChartContainer>}
        <p className="text-xs text-[var(--share-muted)]">{plotted.length>=3?'영역을 누르면 유형별 정답 수를 볼 수 있어요.':'세 영역 이상 출제되면 레이더가 표시돼요.'}</p>
        <table className="mt-2 w-full text-left text-sm tabular-nums"><thead className="text-xs text-[var(--share-muted)]"><tr><th>영역</th><th className="text-right">정답 / 출제</th><th className="text-right">정답률</th></tr></thead>
          <tbody>{domains.map(d=><Fragment key={d.name}><tr className="border-t border-[var(--share-line)]">
            <th scope="row" className="font-medium">{d.total?<button className="min-h-11 text-left text-[var(--share-blue-deep)]" aria-expanded={domain===d.name} onClick={()=>setDomain(domain===d.name?null:d.name)}>{d.name} {domain===d.name?'▴':'▾'}</button>:d.name}</th>
            <td className="text-right">{d.total ? d.correct+' / '+d.total : '미출제'}</td><td className="text-right">{d.rate===null?'—':d.rate+'%'}</td></tr>
            {domain===d.name && d.total>0 && <tr><td colSpan={3}><ul aria-label={d.name+' 세부 유형'} className="divide-y divide-[var(--share-line)] rounded-xl bg-[var(--share-box)] px-3">
              {series.filter(s=>courseDomainForType(s.name)===d.name).map(s=>{
                const count=s.points.reduce((sum,p)=>sum+(p.available?p.total-p.correct:0),0)
                const label=<span className="flex justify-between gap-2"><b>{s.name}</b><span>{s.total-s.misses}/{s.total} 정답</span></span>
                return <li key={s.name}>{count>0 && s.practiceHref ?
                  <Link prefetch={false} href={s.practiceHref} className="grid min-h-11 gap-1 py-2">{label}<span className="text-xs font-bold text-[var(--share-blue-deep)]">오답 {count}문항 이어 풀기 ›</span></Link>
                  : <div className="py-2">{label}</div>}</li>
              })}</ul></td></tr>}
          </Fragment>)}</tbody>
        </table>
      </div>}
    </details>
  </>
}
