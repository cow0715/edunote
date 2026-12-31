'use client'
import { ActionControl, AlertMessage, DataTable } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { confirmAction } from '@/components/ui/confirm-action'

import { RosterSearch, searchRoster } from '../attendance/roster-search'
import {NoticeChoice,ManualNotice,todayInKorea,validArrival} from '@/components/attendance/manual-notice'
import {QrArrival,noticeKind,type Arrival} from '@/components/attendance/qr-arrival'
import {Policy,WeekDialogHeader} from './weekly-controls'
import {learningProgress} from '@/lib/learning-progress'
import {allowed,inputMode,recommendedAt,type WeekPolicy} from '@/lib/week-policy'
import Link from 'next/link'
import type { mockRetryProgress } from '@/lib/mock-retries'
import { useSearchParams } from 'next/navigation'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Check, X, ChevronRight, RefreshCw, SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { AttendanceStatus } from '@/components/grade/attendance-status'
import { useSaveAttendance } from '@/hooks/use-attendance'
import { usePanelRefresh } from './course-panel'
import {directPortalEnabled} from '@/lib/direct-portal'
import {needsStaffReview} from './learning-status'
import {LessonGuide} from './lesson-guide'

export type Student = {
  id:string; assignedTasks?:boolean; historical?:boolean; token?:string; checklist?:import('./checklist-status').ChecklistStatus; homework:string; name:string; arrival?:Arrival; attendance:string; note:string|null
  mock:{title:string;assigned:boolean;score:string|null;retry:ReturnType<typeof mockRetryProgress>;answers:{answer:number;selected:number;type:string}[]}[]
  vocab:{active?:boolean;title:string;outcome?:string;score:string|null;state:string;retry:boolean;missed:number[]
    rounds:{paper:boolean;total:number;correct:number;wrong:string[];pending:number}[]}[]
}
type Part='mock'|'vocab'|'attendance'
const names={mock:'모의고사',vocab:'단어 시험',attendance:'출결 수정'}

const desktopQuery = '(min-width: 1200px)'
function subscribeDesktop(refresh: () => void) {
  const media = window.matchMedia?.(desktopQuery)
  media?.addEventListener?.('change', refresh)
  return () => media?.removeEventListener?.('change', refresh)
}
const isDesktop = () => window.matchMedia?.(desktopQuery).matches ?? false

function AnswerComparison({answers}: {answers: Student['mock'][number]['answers']}) {
  const [number, select] = useState<number | null>(null)
  const comparison = useRef<HTMLDivElement>(null)
  const firstWrong = answers.findIndex(a => a.selected !== a.answer)
  const index = number !== null && answers[number] ? number : Math.max(0, firstWrong)
  const current = answers[index]
  if (!current) return null
  const correct = current.selected === current.answer
  const mark = (n:number) => ['빈칸','①','②','③','④','⑤'][n] ?? n
  return <div className="grid min-w-0 gap-3">
    <div ref={comparison} aria-live="polite" aria-atomic="true" className="scroll-mt-20">
      <div className="mb-3 flex items-center justify-between gap-2 font-semibold">
        <span>{index+1}번 문항 · {current.type}</span>
        <span className={correct?'text-[var(--share-blue-deep)]':'text-[var(--share-red-deep)]'}>{correct?'정답':'오답'}</span>
      </div>
      <dl className="grid grid-cols-2 rounded-2xl bg-muted p-4 text-sm text-muted-foreground">
        <div><dt>학생 답안</dt><dd className={`mt-1 text-2xl font-bold ${correct?'text-foreground':'text-[var(--share-red-deep)]'}`}>{mark(current.selected)}</dd></div>
        <div><dt>정답</dt><dd className="mt-1 text-2xl font-bold text-foreground">{mark(current.answer)}</dd></div>
      </dl>
    </div>
    <DataTable className="w-full table-fixed text-center text-sm tabular-nums">
      <caption className="sr-only">문항별 채점 결과</caption>
      <thead className="text-xs text-muted-foreground"><tr>{['번호','유형','학생 답','정답'].map(label=><th key={label} scope="col" className="py-2">{label}</th>)}</tr></thead>
      <tbody>{answers.map((a,k)=><tr key={k} className={`relative border-t border-[var(--share-line)] hover:bg-muted ${index===k?'bg-[var(--share-blue-bg)]':''}`}>
        <th scope="row"><ActionControl type="button" aria-pressed={index===k} aria-label={`${k+1}번 답안 비교`} onClick={()=>{
          select(k)
          comparison.current?.scrollIntoView?.({block:'nearest'})
        }}
          className="min-h-11 min-w-11 text-[var(--share-blue-deep)] after:absolute after:inset-0 focus-visible:after:outline-2">{k+1}</ActionControl></th>
        <td className="break-words">{a.type}</td>
        <td className={a.answer!==a.selected?'font-bold text-[var(--share-red-deep)]':''}>{a.selected||'빈칸'}{a.answer!==a.selected&&<span className="sr-only"> 오답</span>}</td>
        <td>{a.answer}</td>
      </tr>)}</tbody>
    </DataTable>
  </div>
}

function ScoreValue({score}:{score:string}){
  const [earned,total]=score.split(' / ')
  if(!total)return <span>{score}</span>
  return <span className="whitespace-nowrap tabular-nums text-[var(--share-blue-deep)]">
    <strong className="text-[15px]">{earned}</strong>
    <span className="text-sm font-medium"> / {total}</span>
  </span>
}

function Scores({row,part}:{row:Student;part:'mock'|'vocab'}){
  if(!row[part].length) return <p className="text-sm text-muted-foreground">등록된 시험이 없습니다.</p>
  if(part==='vocab') return <>{row.vocab.map((test,i)=><article className="grid min-w-0 gap-3 border-b border-[var(--share-line)] py-4 first:pt-0 last:border-0 [overflow-wrap:anywhere]" key={i}>
    <h3 className="font-semibold">{test.title}</h3>
    <p>{test.outcome??(test.state==='미입력'?'결과 입력 전':test.state)}{test.score && ' · 첫 시험 '+test.score}</p>
    {!!test.missed.length&&<p>틀린 문항 · {test.missed.join(', ')}번</p>}
    {test.rounds.map((round,j)=><div key={j} className="border-t pt-2">
      <p>{round.paper?'첫 시험':j?'재시험 '+j+'회':'확인시험'} · {round.correct} / {round.total}{round.pending>0&&' · 확인 중 '+round.pending+'개'}</p>
      {!!round.wrong.length&&<p className="text-muted-foreground">오답 · {round.wrong.join(', ')}</p>}
    </div>)}
  </article>)}</>
  return <>{row.mock.map((exam,i)=><article key={i} className="grid min-w-0 gap-3 border-b border-[var(--share-line)] py-4 first:pt-0 last:border-0 [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{exam.title}</h3>
      <p>{exam.score?<ScoreValue score={exam.score}/>:(exam.assigned?'미응시':'미배정')}</p>
    </div>
    {exam.score&&<>
      <p className="text-muted-foreground">최초 오답 {exam.answers.filter(a=>a.selected!==a.answer).length}문항</p>
      {exam.retry && <p className="font-semibold">{exam.retry.label}{exam.retry.remaining.length>0 && ' · 남은 오답 '+exam.retry.remaining.join(', ')+'번'}</p>}
      <AnswerComparison answers={exam.answers}/>
    </>}
  </article>)}</>
}

export function WeekOverview({unmatchedAttendance=0,questions,rows,classId,weekId,date,policy,titles,legacyMock=[]}:{unmatchedAttendance?:number;questions?:number|null;legacyMock?:boolean[];policy:WeekPolicy|null;titles:(string|undefined)[];rows:Student[];classId:string;weekId:string;date:string|null}){
  const desktop = useSyncExternalStore(subscribeDesktop, isDesktop, () => false)
  const examInfoId=useId()
  const criteriaId=examInfoId+'-criteria'
  const [showCriteria,setShowCriteria]=useState(false)
  const allFilter=useRef<HTMLButtonElement>(null)
  const [now,tick]=useState(()=>Date.now())
  // Revisit timed releases only at the next boundary, not every 15 seconds for every row.
  useEffect(()=>{
    const releases=[...Object.values(policy??{}),date?date+'T00:00:00+09:00':''].map(value=>Date.parse(value)).filter(time=>time>now)
    if(!releases.length)return
    const delay=Math.min(...releases)-Date.now()
    const timer=setTimeout(()=>tick(Date.now()),Math.max(0,Math.min(delay,2147483647)))
    return ()=>clearTimeout(timer)
  },[date,policy,now])
  const parent=policy?allowed(policy,'parent',false,now)?'공개':policy.parent?.includes('T')?policy.parent.slice(11,16)+' 공개 예정':'비공개':legacyMock.includes(false)?'모의고사 '+(legacyMock.includes(true)?'일부 공개':'비공개')+' · 단어 공개':'공개'
  const search=useSearchParams()
  const selected=search.get('student')
  const opener=useRef<HTMLButtonElement|null>(null)
  const [selection,setDetail]=useState<{row:Student;part:Part}|null>(null)
  // Attendance edits keep their original version. Score views follow refreshed roster data.
  const selectedRow = selection?.part === 'attendance' ? selection.row : rows.find(r => r.id === selection?.row.id)
  const detail = selection && selectedRow ? {part:selection.part,row:selectedRow} : null
  const [choice,setChoice]=useState<'present'|'absent'|'late'>()
  const [notify,setNotify]=useState(false)
  const kind=noticeKind(detail?.row.arrival)
  const [manualTime,setManualTime]=useState<string>()
  const save=useSaveAttendance(classId)
  const refresh=usePanelRefresh()
  useEffect(()=>{
    if(!refresh||selectedRow||!date||date!==new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'}))return
    const timer=setInterval(()=>{if(!document.hidden)refresh()},15000)
    return ()=>clearInterval(timer)
  },[date,selectedRow,refresh])
  const base='/dashboard/'+classId+'/weeks/'+weekId
  const present=rows.filter(r=>['present','late'].includes(r.attendance)).length
  const pending=(r:Student)=>!r.historical&&r.attendance!=='absent'&&((policy?.mock!=='off'&&r.mock.some(m=>m.assigned&&!m.score))||(policy?.vocab!=='off'&&r.vocab.some(v=>!v.score&&['미입력','응시 중'].includes(v.state))))
  const retries=(r:Student)=>r.vocab.filter(t=>t.retry).length
  const multiple=rows.some(r=>r.mock.length>1||r.vocab.length>1)
  const progress=new Map(rows.map(row=>[row,learningProgress(row,policy,date,now)]))
  const stages=['미제출','확인 중','보완 필요','학습 완료']
  const active=rows.filter(r=>!r.historical&&r.attendance!=='absent')
  const groups=[rows,rows.filter(pending),active.filter(r=>retries(r)),active.filter(r=>needsStaffReview(r.homework)),rows.filter(r=>r.attendance==='absent'),rows.filter(r=>!r.historical&&!r.attendance),
    active.filter(r=>r.checklist?.state==='pending'||r.checklist?.state==='partial'||r.homework==='미제출'),
    ...stages.map(stage=>rows.filter(r=>progress.get(r)?.state===stage))]
  const labels=['전체','미입력','재시험','숙제 확인 필요','결석','출결 미기록','숙제 제출 전·보완',...stages]
  const openTasks=new Set([...groups[3],...groups[5],...groups.slice(7,10).flat()]).size
  const requested=Number(search.get('filter'))
  const initial=Number.isInteger(requested)&&groups[requested]?requested:0
  const [filter,setFilter]=useState(initial)
  const [previous,remember]=useState(initial)
  if(previous!==initial){remember(initial);setFilter(initial)}
  const listUrl=base+(filter?'?filter='+filter:'')
  const studentUrl=(id:string)=>listUrl+(filter?'&':'?')+'student='+encodeURIComponent(id)
  function choose(i:number){
    setDetail(null)
    setFilter(i)
    const url=new URL(window.location.href)
    if(i)url.searchParams.set('filter',String(i))
    else url.searchParams.delete('filter')
    url.searchParams.delete('returnTo')
    window.history.replaceState(null,'',url)
  }
  const student=rows.find(r=>r.id===selected)
  const [query,setQuery]=useState('')
  const [priority,setPriority]=useState(false)
  const queue=searchRoster(groups[filter],query,r=>r.name,priority?r=>!r.historical&&!r.attendance:undefined)
  const pane = desktop && detail && detail.part !== 'attendance' ? {row:detail.row,part:detail.part} : null
  function closePane() {
    setDetail(null)
    opener.current?.focus({preventScroll:true})
  }
  const index=queue.findIndex(r=>r.id===selected)
  const studentHeading=useRef<HTMLHeadingElement>(null)
  const anchor=search.get('returnTo')
  useEffect(()=>{
    if(selected){
      studentHeading.current?.focus({preventScroll:true})
      return
    }
    if(!anchor)return
    const row=document.getElementById('week-row-'+anchor)??document.getElementById('week-roster')
    row?.scrollIntoView?.({block:'center'})
    row?.querySelector('a')?.focus({preventScroll:true})
  },[anchor,selected])

  const detailProgress=student&&progress.get(student)
  if(selected) return <div className="grid min-w-0 gap-4">
    <nav aria-label="학생 이동" className="flex flex-wrap items-center gap-2">
      <Link href={listUrl+(filter?'&':'?')+'returnTo='+encodeURIComponent(selected)} className="mr-auto inline-flex min-h-11 items-center text-muted-foreground hover:underline">← {labels[filter]} 목록</Link>
      {index>=0&&<><span className="text-sm tabular-nums">{index+1} / {queue.length}명</span>
        {index>0&&<Button asChild className="min-h-11" variant="outline"><Link replace href={studentUrl(queue[index-1].id)}>이전 학생</Link></Button>}
        {index+1<queue.length&&<Button asChild className="min-h-11"><Link replace href={studentUrl(queue[index+1].id)}>다음 학생</Link></Button>}
      </>}
    </nav>
    {student?<><h2 ref={studentHeading} tabIndex={-1} className="text-xl font-bold [overflow-wrap:anywhere]">{student.name} · <AttendanceStatus studentName={student.name} status={student.attendance}/></h2>
      {detailProgress?.active&&<section className="grid gap-3 rounded-panel bg-card p-5">
        <h3 className="font-semibold">학습 현황 · {detailProgress.state}{detailProgress.overdue&&' · 기한 경과'}</h3>
        {([['최초 제출',detailProgress.first,recommendedAt(policy)],['보완',detailProgress.follow,recommendedAt(policy)],['강사 확인',detailProgress.review,null]] as const).map(([title,items,deadline])=>items.length>0&&
          <div key={title} className="grid gap-1 border-t pt-3 text-sm">
            <div className="flex flex-wrap justify-between gap-1 text-muted-foreground"><span>{title}</span>{deadline&&<span>{deadline.slice(0,16).replace('T',' ')}까지</span>}</div>
            <p className="font-medium">{[...new Set(items)].join(' · ')}</p>
          </div>)}

      </section>}
      {student.historical?<p className="text-sm text-muted-foreground">이전 수강생 · 숙제 {student.homework} · 숙제 기록 조회 전용</p>:<div className="flex flex-wrap gap-2"><Button asChild className="min-h-11 max-sm:grow" variant="outline"><Link href={base+'/records?tab=work&sheet='+student.id}>숙제 · {student.homework}</Link></Button>
    <Button asChild className="min-h-11 max-sm:grow" variant="outline"><Link href={base+'/records?tab=add&makeup='+encodeURIComponent(student.id)}>보강 안내</Link></Button>{student.token&&<Button asChild className="min-h-11 max-sm:grow" variant="outline"><a href={'/share/'+student.token} target="_blank" rel="noreferrer">학부모 화면</a></Button>}</div>}
    {!student.mock.length&&!student.vocab.length
      ? <p className="text-sm text-muted-foreground">등록된 시험이 없습니다.</p>
      : <div className="grid items-start gap-4 lg:grid-cols-2">{(['mock','vocab'] as const).map(part=>
        <section key={part} className="grid min-w-0 gap-3 rounded-panel bg-card p-5"><h2 className="font-bold">{names[part]}</h2><Scores part={part} row={student}/></section>)}</div>}
    </>:<p>이번 주 명단에 없는 학생입니다.</p>}
  </div>
  const detailHint=queue.some(row=>row.mock[0]?.score||row.vocab[0]?.score)
    ? '점수를 눌러 상세 보기'
    : queue.some(row=>row.mock.length||row.vocab.length) ? '시험 상태를 눌러 상세 보기' : null
  return <div className="grid min-w-0 gap-4">
    <LessonGuide waiting={groups[6].length} showRoster={i=>{
      setQuery('')
      setPriority(false)
      choose(i)
      const roster=document.getElementById('week-roster')
      roster?.focus({preventScroll:true})
      roster?.scrollIntoView?.({block:'start'})
    }} {...{base,classId,weekId,date,policy,titles,rows,legacyMock,now,parent,refresh}}
      qr={directPortalEnabled} paused={!!detail||save.isPending}/>
    <div className={'grid min-w-0 gap-3 '+(titles.filter(Boolean).length===1?'':'sm:grid-cols-2')}>{(['mock','vocab'] as const).map((kind,i)=>{
        if(!titles[i]&&date&&Date.parse(date+'T00:00:00+09:00')+86400000<=now)return null
        if(!titles[i])return <Link key={kind} href={base+'/settings?tab='+kind}
          aria-label={names[kind]+' 등록하기'} aria-describedby={examInfoId+'-empty-'+kind}
          className="inline-flex min-h-12 items-center justify-between gap-2 rounded-control bg-card px-4 text-sm font-semibold text-primary">
          <span>＋ {names[kind]} 추가</span><span id={examInfoId+'-empty-'+kind} className="sr-only">등록된 시험이 없습니다.</span>
          <span className="text-xs text-muted-foreground">선택 사항</span></Link>
        const assigned=rows.filter(r=>!r.historical&&(kind==='mock'?r.mock[0]?.assigned:r.vocab[0]&&!['종료','미배정'].includes(r.vocab[0].state)))
        const pool=assigned.filter(r=>r.attendance!=='absent')
        const n=pool.filter(r=>r[kind][0]?.score||kind==='vocab'&&r.vocab[0]?.state.startsWith('채점')).length
        const mode=inputMode(policy,kind,now)
        const state=!date?'수업일 미정':mode==='off'?'미실시':mode==='ended'?'입력 마감':mode==='closed'?'입력 전':
          Date.parse(date+'T00:00:00+09:00')>now?date+'부터 입력 가능':
          mode?.includes('T')&&Date.parse(mode)>now?mode.slice(11,16)+' 예약':'입력 가능'
        const infoId=examInfoId+'-'+kind
        const metric=(multiple?'최근 회차 · ':'')+(i?'결과 입력':'답안 제출')
      return <article key={kind} className="grid min-w-0 content-start gap-2 rounded-panel bg-card p-4">
        <Link data-admin-tour={kind==='mock'?'prepare':undefined} href={base+'/settings?tab='+kind} className="grid min-w-0 gap-1 hover:text-primary"
            aria-label={titles[i]?(kind==='mock'?'모의고사 시험 관리':'단어 시험 관리'):names[kind]+' 등록하기'}
            aria-describedby={titles[i]?infoId+'-title '+infoId+'-state':infoId+'-title'}
            >
        <div className="flex items-center justify-between"><h2 className="font-semibold">{names[kind]}</h2><span className="text-xs text-muted-foreground"><span id={infoId+'-state'}>{titles[i]?state:'등록하기'}</span> ›</span></div>
        <p id={infoId+'-title'} title={titles[i]} className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{titles[i]??'등록된 시험이 없습니다.'}</p></Link>
        <div className="flex justify-between text-sm"><span>{metric}</span><b>{pool.length ? n+' / '+pool.length+'명' : assigned.length ? '대상 전원 결석' : '대상 없음'}</b></div>
        {pool.length>0&&<progress aria-label={names[kind]+' 제출'} className="h-1.5 w-full accent-primary" max={pool.length} value={n}/>}
        {titles[i]&&<div className="mt-1 flex justify-between gap-2">
          <Button asChild size="sm" variant="secondary" className="min-h-11"><Link href={base+'/settings?tab='+kind}>시험 관리</Link></Button>
            <Policy now={now} kind={kind} legacyMock={legacyMock} value={policy} date={date} scope={{classId,weekId}}/>
        </div>}
      </article>
    })}</div>
    {recommendedAt(policy)&&<p className="text-sm text-muted-foreground">제출 권장 · {recommendedAt(policy)?.slice(0,16).replace('T',' ')} (한국 시간)</p>}
    {titles.some(Boolean)&&<div role="group" aria-label="학부모 성적 공개" className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">출석 {present}명 · 결석자는 제출률에서 제외</p><Policy now={now} legacyMock={legacyMock} value={policy} date={date} scope={{classId,weekId}}/></div>}
    <div onKeyDown={event=>{if(pane && event.key==='Escape' && !event.defaultPrevented && !(event.target instanceof HTMLInputElement))closePane()}} className={pane?'grid min-w-0 grid-cols-[minmax(0,1.75fr)_minmax(340px,1fr)] items-start gap-4':'min-w-0'}>
    <section id="week-roster" tabIndex={-1} className="@container/roster scroll-mt-20 min-w-0 overflow-hidden rounded-panel bg-card py-3 md:px-2">
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <h2 data-admin-tour="roster" aria-live="polite" className="min-w-0 flex-1 text-lg font-bold tracking-tight tabular-nums break-keep">{filter?labels[filter]:'학생별 현황'} · {queue.length}명</h2>
        {!filter&&openTasks>0&&<span className="text-[13px] font-medium text-muted-foreground max-md:hidden">확인 필요 {openTasks}명</span>}
        {questions!==0&&<Link className="inline-flex min-h-11 items-center text-sm font-medium hover:underline" href={base+'/records?tab=questions'}><span className="max-sm:sr-only">반 전체 </span>미답변 질문{questions==null?' 확인':' '+questions+'건'} ›</Link>}
        {detailHint&&<span className="text-xs text-muted-foreground max-lg:sr-only">{multiple?'최근 시험 기준 · ':''}{detailHint}</span>}
        {filter===5&&<Button asChild className="min-h-11" variant="outline"><Link href={base+'/records'}>출결 입력</Link></Button>}
        <div className="ml-auto flex shrink-0 items-center"><Button variant="ghost" size="sm" className="min-h-11 text-[13px] aria-expanded:bg-muted" aria-label="필터 기준"
          aria-expanded={showCriteria} aria-controls={criteriaId} onClick={()=>setShowCriteria(open=>!open)}
          onKeyDown={event=>{if(event.key==='Escape')setShowCriteria(false)}}>
          <SlidersHorizontal aria-hidden/>필터
        </Button>
        <Button variant="ghost" size="icon" className="size-11" aria-label="현황 새로고침" onClick={refresh??undefined}><RefreshCw className="size-4"/></Button></div>
      </div>
      <p id={criteriaId} hidden={!showCriteria} className="pb-2 text-xs text-muted-foreground">
        학습 상태는 학생별 대표 상태입니다. 출석 {present}명 · 미입력은 전체 시험 기준이며 결석자는 제외합니다. 미제출, 보완 필요, 확인 중 순으로 표시합니다. 재시험은 단어시험 전체 회차 기준입니다.
      </p>
      {unmatchedAttendance>0&&<p role="status" className="mx-3 rounded-xl bg-muted p-3 text-sm">이 반의 수강 이력과 연결되지 않은 출결 {unmatchedAttendance}건은 집계에서 제외했습니다. 학생 관리에서 반 배정 이력을 확인하세요.</p>}
      {(rows.length>=12||query)&&<div className="px-3 pb-3"><RosterSearch query={query} onChange={value=>{setDetail(null);setQuery(value)}} count={queue.length}
        priority={priority} onPriority={filter===5?undefined:setPriority}/></div>}
      <div role="group" aria-label="학생 현황 필터" className="flex flex-wrap gap-1 px-3 pb-3 [&_button]:min-h-11">
        {[0,7,8,9,10,1,2,3,6,4,5].map(i=>(
          <Button className={i>0&&i<=6?(!showCriteria&&filter!==i?"@max-3xl/roster:hidden text-[13px] text-muted-foreground":"text-[13px] text-muted-foreground"):"font-semibold"} key={labels[i]} ref={i===0?allFilter:undefined} size="sm" aria-label={labels[i]+' '+groups[i].length}
          variant={filter===i?'secondary':'ghost'} aria-pressed={filter===i} onClick={()=>choose(i)}>
            <span className={filter===i?'underline decoration-2 underline-offset-4':undefined}>{i===3?<>숙제 확인<span className="max-sm:sr-only"> 필요</span></>:labels[i]}</span> <span className={filter===i?'font-semibold tabular-nums':'tabular-nums text-muted-foreground'}>{groups[i].length}</span>
          </Button>
        ))}
      </div>
      {!!queue.length&&<div className="overflow-x-auto md:px-3"><DataTable className="w-full text-center @min-[564px]/roster:min-w-[540px] text-sm tabular-nums @max-[564px]/roster:block @max-[564px]/roster:[&_thead]:sr-only @max-[564px]/roster:[&_tbody]:block @max-[564px]/roster:[&_tr]:grid @max-[564px]/roster:[&_tr]:grid-cols-2 @max-[564px]/roster:[&_tr]:gap-1 @max-[564px]/roster:[&_tr]:p-3 @max-[564px]/roster:[&_th]:col-span-2 @max-[564px]/roster:[&_td]:grid @max-[564px]/roster:[&_td]:content-center @max-[564px]/roster:[&_td]:rounded-xl @max-[564px]/roster:[&_td]:bg-muted/50 @max-[564px]/roster:[&_td]:pt-2 @max-[564px]/roster:[&_td]:before:text-xs @max-[564px]/roster:[&_td]:before:text-muted-foreground @max-[564px]/roster:[&_td]:before:content-[attr(data-label)] @max-[564px]/roster:[&_td_a]:grid @max-[564px]/roster:[&_td_a]:min-h-12 @max-[564px]/roster:[&_td_a]:place-items-center">
        <thead className="text-[13px] text-muted-foreground"><tr>
          <th className="w-[18%] py-3 pl-3 text-left">학생</th><th>모의고사</th><th className="w-[20%]">단어 시험</th><th className="w-[13%]">출결</th><th>숙제</th><th>재시험</th>
        </tr></thead>
        <tbody>{queue.map(row=>{
          const learning=progress.get(row)!
          const exam=row.mock[0], word=row.vocab[0]
          const rowInfo=examInfoId+'-row-'+row.id
          const open=(part:Part,button:HTMLButtonElement)=>{opener.current=button;save.reset();setManualTime(undefined);setNotify(false);setChoice(undefined);setDetail({row,part})}
          const highlighted = pane?.row.id === row.id
          return <tr data-current={highlighted} id={'week-row-'+row.id} key={row.id} className="border-t border-[var(--share-line)] hover:bg-muted/40 data-[current=true]:bg-[var(--share-blue-bg)] @min-[564px]/roster:h-14 md:[&>*:first-child]:rounded-l-2xl md:[&>*:last-child]:rounded-r-2xl [&_button]:min-h-12 [&_button]:w-full [&_button]:hover:underline">
            <th scope="row" className={highlighted?"text-left font-bold text-[var(--share-blue-deep)] md:pl-3":"text-left font-semibold md:pl-3"}><Link className="flex min-h-12 items-center [overflow-wrap:anywhere] hover:underline" href={studentUrl(row.id)}>{row.name}{highlighted&&<Check aria-hidden className="ml-1 size-4 shrink-0"/>}{row.historical&&<span className="ml-1 text-xs text-muted-foreground">이전 수강생</span>}<ChevronRight className="size-3 shrink-0 text-muted-foreground"/></Link>
              {learning.active&&<span className={'block pb-2 text-[13px] font-medium '+(learning.state==='학습 완료'?'text-primary':'text-muted-foreground')}>{learning.state}{learning.overdue&&<span className="text-destructive"> · 기한 경과</span>}
                {!!learning.actions.length&&<span className="block font-normal">{learning.actions.join(' · ')}</span>}
              </span>}</th>
            <td data-label="모의고사">{exam?<ActionControl aria-label={row.name+' 모의고사 상세'} aria-describedby={rowInfo+'-mock'} onClick={event=>open('mock',event.currentTarget)}>
              <span id={rowInfo+'-mock'}>
                {exam.score?<ScoreValue score={exam.score}/>:(exam.assigned?'미응시':'미배정')}
                {exam.retry&&<span className="block text-xs text-muted-foreground">{exam.retry.label}</span>}
              </span>
            </ActionControl>:'—'}</td>
            <td data-label="단어 시험">{word?<ActionControl aria-label={row.name+' 단어 시험 상세'} aria-describedby={rowInfo+'-vocab'} onClick={event=>open('vocab',event.currentTarget)}>
              <span id={rowInfo+'-vocab'}>
                <span className={word.retry?'text-sm font-semibold text-destructive':'text-sm font-semibold'}>{word.outcome??(word.state==='미입력'?'결과 입력 전':word.state)}</span>
                {word.score&&<span className="block text-xs text-muted-foreground">첫 시험 {word.score}</span>}
                {row.vocab.slice(1).some(t=>t.retry)&&<span className="block text-xs font-semibold text-destructive">이전 시험 재시험</span>}
              </span>
            </ActionControl>:'—'}</td>
            <td data-label="출결"><ActionControl disabled={!date} aria-label={row.name+' 출결 수정'} aria-describedby={rowInfo+'-attendance'} onClick={event=>open('attendance',event.currentTarget)}>
              <AttendanceStatus studentName={row.name} status={row.attendance} labelId={rowInfo+'-attendance'}/><QrArrival row={row.arrival}/>
            </ActionControl></td>
            <td data-label="숙제">{row.historical?row.homework:<Link className="inline-flex min-h-11 min-w-11 items-center justify-center hover:underline" href={base+'/records?tab=work&sheet='+row.id}>{row.homework}</Link>}</td>
            <td data-label="재시험" className={retries(row)?"max-md:col-span-2 max-md:pb-2":"max-md:!hidden"}>{retries(row)?retries(row)+'건':'—'}</td>
          </tr>
        })}</tbody>
      </DataTable></div>}
      {!!rows.length&&!queue.length&&<div className="flex flex-wrap items-center justify-center gap-x-3 px-4 py-3"><p role="status" className="text-sm text-muted-foreground">해당하는 학생이 없습니다.</p><Button className="min-h-11" variant="outline" onClick={()=>{setQuery('');choose(0);setShowCriteria(true);allFilter.current?.focus()}}>전체 보기</Button></div>}
      {!rows.length&&<ViewStatus className="py-8 text-center text-muted-foreground">이 수업일에 등록된 학생이 없습니다.</ViewStatus>}
    </section>
      {pane && <aside key={pane.row.id+':'+pane.part} aria-label={pane.row.name+' '+names[pane.part]+' 채점 결과'}
        className="sticky top-4 grid max-h-[calc(100dvh-2rem)] min-w-0 grid-rows-[auto_minmax(0,1fr)_auto] rounded-panel bg-card px-5 py-4">
        <header className="mb-3 flex items-center justify-between gap-2">
          <h2 aria-live="polite" className="min-w-0 [overflow-wrap:anywhere] text-xl font-bold tracking-tight">{pane.row.name} · {names[pane.part]}</h2>
          <Button type="button" variant="ghost" size="icon" aria-label="채점 결과 닫기" onClick={closePane}><X/></Button>
        </header>
        <div className="min-w-0 overflow-y-auto overscroll-contain">
          <Scores row={pane.row} part={pane.part}/>
        </div>
        <Button type="button" variant="action" className="mt-4 h-12 w-full rounded-2xl" onClick={closePane}>확인</Button>
      </aside>}
    </div>
    <Dialog open={!!detail&&!pane} onOpenChange={async open=>{if(!open&&!save.isPending&&(((!choice||choice===detail?.row.attendance)&&manualTime===undefined&&!notify)||await confirmAction('저장하지 않은 출결 변경을 닫을까요?')))setDetail(null)}}>
      {detail&&!pane&&<DialogContent showCloseButton={false} onCloseAutoFocus={event=>{
        event.preventDefault()
        if(opener.current?.isConnected)opener.current.focus({preventScroll:true})
        else document.getElementById('week-roster')?.querySelector('button')?.focus()
      }} aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto pt-0 max-sm:px-4 sm:max-w-xl">
        <WeekDialogHeader disabled={save.isPending}>{detail.row.name} · {names[detail.part]}</WeekDialogHeader>
        {detail.part==='attendance'?<>
          <p>{date} · 현재 <AttendanceStatus studentName={detail.row.name} status={detail.row.attendance}/></p>
          <QrArrival row={detail.row.arrival}/>
          <div role="group" aria-label="출결 상태" className="grid grid-cols-3 gap-1 rounded-2xl bg-muted p-1">
            {(['present','late','absent'] as const).map((status,i)=>
              <ActionControl key={status} type="button" aria-pressed={(choice??detail.row.attendance)===status}
                className="min-h-12 rounded-xl text-sm text-muted-foreground aria-pressed:bg-background aria-pressed:font-bold aria-pressed:text-foreground"
                disabled={save.isPending} onClick={()=>{
                  setChoice(status)
                  if(status==='absent')setManualTime(undefined)
                  setNotify(status!==detail.row.attendance&&kind==='출결 정정')
                }}>{['출석','지각','결석'][i]}</ActionControl>)}
          </div>
          {choice&&choice!=='absent'&&date===todayInKorea()&&!detail.row.historical&&!detail.row.arrival?.scanned_at&&
            <ManualNotice name={detail.row.name} time={manualTime} onChange={setManualTime} disabled={save.isPending}/>}
          {kind&&choice&&choice!==detail.row.attendance&&
            <NoticeChoice name={detail.row.name} kind={kind} checked={notify} onChange={setNotify} disabled={save.isPending}/>}
          <Button className="min-h-12" variant="action"
            disabled={save.isPending||!choice||!validArrival(manualTime)||(choice===detail.row.attendance&&manualTime===undefined)}
            onClick={()=>{
              if(date&&choice)save.mutate({date,records:[{student_id:detail.row.id,status:choice,note:detail.row.note,expected:detail.row.attendance,notify:notify||manualTime!==undefined,arrivalTime:manualTime}]},{onSuccess:()=>{setDetail(null);refresh?.()}})
            }}>{save.isPending?'저장 중…':notify||manualTime!==undefined?'저장 및 알림 요청':'출결 저장'}</Button>
          {!choice&&date&&date===new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})&&['failed','no_phone'].includes(detail.row.arrival?.qr_notice??'')&&
            <Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={async ()=>{
              if(!await confirmAction('미발송 번호에만 알림톡을 다시 요청할까요?'))return
              save.mutate({date,records:[{student_id:detail.row.id,status:detail.row.attendance as 'present'|'late'|'absent',expected:detail.row.attendance,retry:true}]},{onSuccess:()=>{setDetail(null);refresh?.()}})
            }}>알림톡 재시도</Button>}
          {detail.row.arrival?.scanned_at&&choice==='absent'&&<p className="text-xs text-muted-foreground">등원을 취소해도 최초 등원 시각은 내부 기록에 남아요.</p>}
          {save.isError&&<AlertMessage>출결을 저장하지 못했습니다. 다시 시도해 주세요.</AlertMessage>}
        </>:<Scores row={detail.row} part={detail.part}/>}
      </DialogContent>}
    </Dialog>
  </div>
}
