'use client'

import Link from 'next/link'
import type { mockRetryProgress } from '@/lib/mock-retries'
import { useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { ChevronRight, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { AttendanceStatus } from '@/components/grade/attendance-status'
import { useSaveAttendance } from '@/hooks/use-attendance'
import { usePanelRefresh } from './course-panel'

type Student = {
  id:string; name:string; attendance:string; note:string|null
  mock:{title:string;assigned:boolean;score:string|null;retry:ReturnType<typeof mockRetryProgress>;answers:{answer:number;selected:number;type:string}[]}[]
  vocab:{title:string;score:string|null;state:string;retry:boolean;missed:number[]
    rounds:{paper:boolean;total:number;correct:number;wrong:string[];pending:number}[]}[]
}
type Part='mock'|'vocab'|'attendance'
const names={mock:'모의고사',vocab:'단어 시험',attendance:'출결 수정'}

function Scores({row,part}:{row:Student;part:'mock'|'vocab'}){
  if(!row[part].length) return <p>등록된 시험이 없습니다.</p>
  if(part==='vocab') return <>{row.vocab.map((test,i)=><article className="grid gap-2 rounded-xl border p-4" key={i}>
    <h3 className="font-semibold">{test.title}</h3>
    <p>{test.score && '자가채점 '+test.score+' · '}{test.state}</p>
    {!!test.missed.length&&<p>틀린 문항 · {test.missed.join(', ')}번</p>}
    {test.rounds.map((round,j)=><div key={j} className="border-t pt-2">
      <p>{round.paper?'첫 시험':j?'재시험 '+j+'회':'온라인 시험'} · {round.correct} / {round.total}{round.pending>0&&' · 확인 중 '+round.pending+'개'}</p>
      {!!round.wrong.length&&<p className="text-muted-foreground">오답 · {round.wrong.join(', ')}</p>}
    </div>)}
  </article>)}</>
  return <>{row.mock.map((exam,i)=><article key={i} className="grid gap-2 rounded-xl border p-4">
    <h3 className="font-semibold">{exam.title}</h3>
    <p>{exam.score??(exam.assigned?'미제출':'미배정')}</p>
    {exam.score&&<>
      <p className="text-muted-foreground">최초 오답 {exam.answers.filter(a=>a.selected!==a.answer).length}문항</p>
      {exam.retry && <p className="font-semibold">{exam.retry.label}{exam.retry.remaining.length>0 && ' · 남은 오답 '+exam.retry.remaining.join(', ')+'번'}</p>}
      <table className="w-full text-center text-sm">
        <thead className="bg-muted"><tr>{['번호','유형','학생 답','정답'].map(label=><th key={label} className="py-2">{label}</th>)}</tr></thead>
        <tbody>{exam.answers.map((a,k)=><tr key={k} className={a.answer!==a.selected?'bg-destructive/5 font-bold text-destructive':'border-t'}>
          <td className="py-2">{k+1}</td><td>{a.type}</td><td>{a.selected||'빈칸'}</td><td>{a.answer}</td>
        </tr>)}</tbody>
      </table>
    </>}
  </article>)}</>
}

export function WeekOverview({rows,classId,weekId,date}:{rows:Student[];classId:string;weekId:string;date:string|null}){
  const search=useSearchParams()
  const selected=search.get('student')
  const [detail,setDetail]=useState<{row:Student;part:Part}|null>(null)
  const save=useSaveAttendance(classId)
  const refresh=usePanelRefresh()
  const base='/dashboard/'+classId+'/weeks/'+weekId
  const student=rows.find(r=>r.id===selected)
  if(selected) return <div className="grid gap-4">
    <Link href={base} className="text-muted-foreground hover:underline">← 학생 전체 보기</Link>
    {student?<><h2 className="text-xl font-bold">{student.name} · <AttendanceStatus studentName={student.name} status={student.attendance}/></h2>
      <div className="grid items-start gap-4 lg:grid-cols-2">{(['mock','vocab'] as const).map(part=>
        <section key={part} className="grid gap-3 rounded-xl border bg-card p-4"><h2 className="font-bold">{names[part]}</h2><Scores part={part} row={student}/></section>)}</div>
    </>:<p>이번 주 명단에 없는 학생입니다.</p>}
  </div>
  const present=rows.filter(r=>['present','late'].includes(r.attendance)).length
  const assigned=rows.filter(r=>r.mock[0]?.assigned)
  const retry=rows.filter(r=>r.vocab.some(test=>test.retry)).length
  const multiple=rows.some(r=>r.mock.length>1||r.vocab.length>1)
  const stats=[['출석 (지각 포함)',present+' / '+rows.length],['모의고사 제출',assigned.length?assigned.filter(r=>r.mock[0].score).length+' / '+assigned.length:'—'],['단어 재시험',retry+'명']]
  return <div className="grid min-w-0 gap-4">
    <dl className="grid grid-cols-3 divide-x rounded-xl border bg-card py-4">
      {stats.map(([label,value])=><div key={label} className="px-2 text-center sm:px-5 sm:text-left">
        <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd></div>)}
    </dl>
    <section className="min-w-0 overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center gap-2 px-4 py-2">
        <h2 className="mr-auto shrink-0 font-semibold">학생별 현황 · {rows.length}명</h2>
        <span className="text-xs text-muted-foreground">{multiple?'최근 시험 기준 · ':''}점수를 눌러 상세 보기</span>
        <Button variant="ghost" size="icon" aria-label="현황 새로고침" onClick={refresh??undefined}><RefreshCw className="size-4"/></Button>
      </div>
      <div className="overflow-x-auto"><table className="w-full table-fixed text-center text-sm tabular-nums">
        <thead className="bg-muted/60 text-xs text-muted-foreground"><tr>
          <th className="w-[27%] py-3 pl-3 text-left">학생</th><th>모의고사</th><th className="w-[30%]">단어 시험</th><th className="w-[18%]">출결</th>
        </tr></thead>
        <tbody>{rows.map(row=>{
          const exam=row.mock[0], word=row.vocab[0]
          const open=(part:Part)=>{save.reset();setDetail({row,part})}
          return <tr key={row.id} className="border-t hover:bg-muted/30 [&_button]:min-h-12 [&_button]:w-full [&_button]:hover:underline">
            <th scope="row" className="pl-3 text-left font-medium"><Link className="flex min-h-12 items-center hover:underline" href={base+'?student='+row.id}>{row.name}<ChevronRight className="size-3 shrink-0 text-muted-foreground"/></Link></th>
            <td>{exam?<button aria-label={row.name+' 모의고사 상세'} onClick={()=>open('mock')}>
              {exam.score??(exam.assigned?'미제출':'미배정')}
              {exam.retry&&<span className={'block text-xs '+(exam.retry.remaining.length?'font-semibold text-destructive':'text-muted-foreground')}>{exam.retry.label}</span>}
            </button>:'—'}</td>
            <td>{word?<button aria-label={row.name+' 단어 시험 상세'} onClick={()=>open('vocab')}>{word.score} <span className={row.vocab.some(t=>t.retry)?'text-xs font-semibold text-destructive':'text-xs text-muted-foreground'}>{row.vocab.some(t=>t.retry)?'재시험':word.state}</span></button>:'—'}</td>
            <td><button disabled={!date} aria-label={row.name+' 출결 수정'} onClick={()=>open('attendance')}><AttendanceStatus studentName={row.name} status={row.attendance}/></button></td>
          </tr>
        })}</tbody>
      </table></div>
      {!rows.length&&<p className="py-8 text-center text-muted-foreground">이 수업일에 등록된 학생이 없습니다.</p>}
    </section>
    <Dialog open={!!detail} onOpenChange={open=>{if(!open&&!save.isPending)setDetail(null)}}>
      {detail&&<DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>{detail.row.name} · {names[detail.part]}</DialogTitle></DialogHeader>
        {detail.part==='attendance'?<>
          <p>{date} · 현재 <AttendanceStatus studentName={detail.row.name} status={detail.row.attendance}/></p>
          <div className="grid grid-cols-3 gap-2">{(['present','late','absent'] as const).map((status,i)=>
            <Button key={status} disabled={save.isPending||detail.row.attendance===status} variant="outline" onClick={()=>{
              if(date)save.mutate({date,records:[{student_id:detail.row.id,status,note:detail.row.note}]},{onSuccess:()=>{setDetail(null);refresh?.()}})
            }}>{['출석','지각','결석'][i]}</Button>)}</div>
          <p className="text-xs text-muted-foreground">선택하면 바로 저장됩니다.</p>
          {save.isError&&<p role="alert">출결을 저장하지 못했습니다. 다시 시도해 주세요.</p>}
        </>:<Scores row={detail.row} part={detail.part}/>}
      </DialogContent>}
    </Dialog>
  </div>
}
