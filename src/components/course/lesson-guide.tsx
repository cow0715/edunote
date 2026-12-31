'use client'
import { needsStaffReview } from './learning-status'
import { ActionControl } from '@/components/ui/interaction'

import {AdminTour} from '@/components/course/admin-tour'

import Link from 'next/link'
import {useEffect, useState} from 'react'
import {Button} from '@/components/ui/button'
import {allowed,type WeekPolicy} from '@/lib/week-policy'
import {Policy} from './weekly-controls'
import type {Student} from './week-overview'

type Props={
  base:string;classId:string;weekId:string;date:string|null;policy:WeekPolicy|null
  titles:(string|undefined)[];rows:Student[];legacyMock:boolean[];now:number;parent:string
  showRoster:(filter:number)=>void;waiting:number;qr:boolean;paused:boolean;refresh:(()=>void)|null
}
const steps=['시험 등록','학생·출결','입력 시작','제출 확인','마무리']

export function LessonGuide({showRoster,waiting,base,classId,weekId,date,policy,titles,rows,legacyMock,now,parent,qr,paused,refresh}:Props){
  const [expanded,setExpanded]=useState(false)
  const [clock,setClock]=useState(()=>Date.now())
  const time=Math.max(clock,now)
  const started=!!date&&Date.parse(date+'T00:00:00+09:00')<=time
  const active=rows.filter(r=>!r.historical)
  const present=active.filter(r=>r.attendance!=='absent')
  const missing=active.filter(r=>!r.attendance).length
  const exams=(['mock','vocab'] as const).flatMap((kind,i)=>{
    if(!titles[i])return []
    const mode=policy?.[kind]
    const open=allowed(policy,kind,true,time)
    const pending=present.filter(r=>kind==='mock'?r.mock.some(e=>e.assigned&&!e.score):r.vocab.some(e=>!e.score&&e.state!=='종료'))
    const unassigned=present.filter(r=>kind==='mock'?!r.mock.some(e=>e.assigned):!r.vocab.length)
    return [{kind,name:kind==='mock'?'모의고사':'단어 시험',open,ended:mode==='ended',
      scheduled:!open&&mode?.includes('T')?mode.slice(11,16):null,pending,unassigned}]
  })
  const current=exams.find(e=>e.open&&!e.pending.length&&!e.unassigned.length)??exams.find(e=>e.open)??exams.find(e=>!e.ended&&!e.scheduled)??exams.find(e=>!e.ended)
  const live=started&&!!exams.some(e=>e.open)
  useEffect(()=>{
    if(!date||started)return
    const delay=Date.parse(date+'T00:00:00+09:00')-Date.now()
    const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,Math.min(delay,2147483647)))
    return ()=>clearTimeout(timer)
  },[date,started,clock])
  useEffect(()=>{
    if(!live||paused||!refresh)return
    const update=()=>{
      if(document.visibilityState==='visible'&&!document.querySelector('[role="dialog"]'))refresh()
    }
    const timer=setInterval(update,15000)
    document.addEventListener('visibilitychange',update)
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',update)}
  },[live,paused,refresh])

  const roster='/dashboard/'+classId
  const join=qr?roster+'?qr=1':roster
  const attendance=base+'/records?tab=attendance'
  const settings={scope:{classId,weekId},value:policy,date,legacyMock,now:time}
  const link=(href:string,text:string)=><Button asChild variant="action" className="min-h-11"><Link href={href}>{text}</Link></Button>
  const rosterButton=(filter:number,text:string)=><Button type="button" variant="action" className="min-h-11" onClick={()=>showRoster(filter)}>{text}</Button>
  function next(){
    if(!date)return {step:0,title:'수업일을 지정해 주세요',hint:'수업일이 되어야 학생이 답안을 제출할 수 있어요.',action:link(base+'/settings','수업일 설정')}
    const past=Date.parse(date+'T00:00:00+09:00')+86400000<=time
    if(past&&!live&&!exams.some(e=>e.scheduled)){
      if(missing)return {step:1,title:'출결 미기록 '+missing+'명',hint:'지난 수업의 출결부터 확인해 주세요.',action:link(attendance,'출결 기록하기')}
      const review=active.filter(r=>needsStaffReview(r.homework)).length
      const pending=present.filter(r=>exams.some(e=>e.pending.includes(r))).length
      if(pending)return {step:3,title:'시험 미입력 '+pending+'명',hint:'학생별로 응시 여부와 입력 상태를 확인해 주세요.',action:rosterButton(1,'미입력 학생 보기')}
      if(review)return {step:4,title:'숙제 확인 필요 '+review+'명',hint:'지난 수업의 숙제 접수와 확인을 마쳐 주세요.',action:link(base+'/records?tab=work','숙제 확인하기')}
      return {step:4,title:waiting?'숙제 제출 전·보완 '+waiting+'명':'지난 수업 기록을 확인해 주세요',hint:waiting?'숙제를 제출하거나 보완할 학생을 확인해 주세요.':'출결과 숙제, 성적을 한곳에서 확인할 수 있어요.',action:waiting?rosterButton(6,'제출 전·보완 '+waiting+'명 보기'):rosterButton(0,'학생별 현황 보기')}
    }
    if(!exams.length)return {step:0,title:'이번 주에 볼 시험을 등록하세요',hint:'아래에서 이번 수업에 필요한 시험만 추가하세요.',action:null}
    if(!current)return {step:4,title:'등록한 시험의 입력을 마감했어요',hint:'학생은 성적과 오답을 다시 볼 수 있어요. 마감 후에도 오답을 복습할 수 있어요. 학부모 공개 범위를 확인하세요.',action:<Policy {...settings} caption="공개 범위 확인"/>}
    if(!active.length)return {step:1,title:'이번 주 학생 명단을 확인하세요',hint:'학생이 가입하면 주차 홈으로 돌아와 출석을 체크하세요.',action:link(roster,'학생 관리')}
    if(!started)return {step:1,title:date+' 수업을 준비하고 있어요',hint:'수업 당일 출결을 확인하세요. 미리 입력을 열어도 수업일 전에는 제출할 수 없어요.',action:<Policy {...settings} caption="입력 시간 설정"/>}
    if(missing)return {step:1,title:'출결 미기록 '+missing+'명',hint:'출결을 기록하면 결석자를 제외한 제출 인원을 확인할 수 있어요.'+(live?' 현재 답안 입력이 열려 있어요.':''),action:link(attendance,'출결 기록하기')}
    if(!present.length)return {step:1,title:'응시할 학생이 없어요',hint:'모두 결석으로 기록됐어요. 출결을 다시 확인하세요.',action:link(attendance,'출결 확인하기')}
    const {name,kind,pending,unassigned,scheduled,open}=current
    if(unassigned.length)return {step:1,title:name+' 미배정 '+unassigned.length+'명',hint:'학생별 현황에서 수강 시작일과 응시 대상을 확인하세요.',action:rosterButton(0,'명단 확인')}
    if(scheduled)return {step:2,title:name+' 입력 '+scheduled+' 시작 예정',hint:'예약 시각에 자동으로 열려요. 지금 열려면 아래 시험 카드에서 입력 열기를 누르세요.',action:<Policy {...settings} caption="예약 확인"/>}
    if(!open)return {step:2,title:name+' 입력을 열어 주세요',hint:'확인 후 학생에게 내 수업에서 '+(kind==='mock'?'답안을 제출':'결과를 입력')+'하도록 안내하세요.',action:<Policy {...settings} kind={kind} caption={name+' 시작'}/>}
    if(pending.length)return {step:3,title:name+' · 미입력 '+pending.length+'명',hint:'이번 주 모든 회차 기준입니다. 전원 제출 후 입력을 마감하세요.',names:pending.map(r=>r.name).join(', '),action:rosterButton(1,'미입력 학생 보기')}
    return {step:3,title:name+' · 대상 '+present.length+'명 전원 제출 완료',hint:'채점 결과를 확인한 뒤 입력을 마감하세요. 마감 후에는 새 답안을 제출할 수 없어요.',action:<Policy {...settings} kind={kind} caption={name+' 마감'}/>}
  }
  const guide=next()
  return <section aria-label="수업 진행 가이드" className="grid min-w-0 gap-3 rounded-panel bg-card p-4">
    <div data-admin-tour="progress" className="flex items-center justify-between gap-2">
      <span className="text-sm font-bold text-primary">{guide.step+1} / {steps.length} · {steps[guide.step]}</span>
      <AdminTour page="week"/>
    </div>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <div className="min-w-0 flex-auto sm:basis-64">
          <h2 aria-live="polite" className="text-xl font-bold">{guide.title}</h2>
          <p className="mt-1 break-keep text-sm leading-6 text-muted-foreground">{guide.hint}</p>
          {guide.names&&<details><summary className="min-h-11 cursor-pointer content-center text-sm">미입력 명단 보기</summary><p className="break-all">{guide.names}</p></details>}
        </div>
        {guide.action}
      </div>
      <nav aria-label="수업 바로가기" className="grid grid-cols-[repeat(auto-fit,minmax(88px,1fr))] gap-2 border-t py-3 text-sm font-semibold [&_a]:justify-center [&_a]:rounded-control [&_a]:bg-muted">
        {qr&&<Link className="inline-flex min-h-11 items-center" href={join}>반 QR 보기</Link>}
        <Link className="inline-flex min-h-11 items-center" data-admin-tour="attendance" href={attendance}>출석 체크</Link>
        <Link className="inline-flex min-h-11 items-center" href="/notifications">알림 관리</Link>
      </nav>
    <ActionControl type="button" className="min-h-12 w-full border-t px-2 text-sm font-semibold text-primary" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      전체 진행 단계와 공개 설정 {expanded?'접기':'보기'}
    </ActionControl>
    <p className="text-sm leading-5 text-muted-foreground">{titles[0]&&'모의고사는 제출 즉시 자동채점 · 학생 본인에게 공개 · '}학부모 성적 {parent}{live&&' · 15초마다 현황 갱신'}</p>
    {expanded&&<>
      <ol className="grid grid-cols-5 gap-1 text-center text-xs">
        {steps.map((step,i)=><li key={step} aria-current={i===guide.step?'step':undefined}
          className={'border-t-4 pt-2 '+(i===guide.step?'border-primary font-bold text-foreground':'border-muted text-muted-foreground')}>{step}</li>)}
      </ol>

      {exams.length>0&&<details className="text-sm"><summary className="min-h-11 cursor-pointer content-center font-medium">복습과 알림 안내</summary>
        <p className="break-keep leading-6">모의고사는 다시 풀어 맞힌 문항을 복습률에 반영해요. 단어시험만 재시험 대상과 기한을 관리합니다. 알림톡은 발송 설정과 수신 조건에 따라 처리되며 알림 관리에서 발송 이력을 확인할 수 있어요.</p>
        {policy?.parent==='after'&&exams.length===1&&<p>‘두 시험 마감 시’는 두 시험을 모두 마감해야 공개됩니다. 한 종류만 진행하면 공개 설정에서 직접 선택하세요.</p>}
      </details>}
    </>}
  </section>
}
