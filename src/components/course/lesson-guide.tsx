'use client'

import {AdminTour} from '@/components/course/admin-tour'

import Link from 'next/link'
import {useEffect, useState} from 'react'
import {Button} from '@/components/ui/button'
import {allowed,finalized,type WeekPolicy} from '@/lib/week-policy'
import {Policy} from './weekly-controls'
import type {Student} from './week-overview'

type Props={
  base:string;classId:string;weekId:string;date:string|null;policy:WeekPolicy|null
  titles:(string|undefined)[];rows:Student[];legacyMock:boolean[];now:number;parent:string
  qr:boolean;paused:boolean;refresh:(()=>void)|null
}
const steps=['시험 등록','학생·출결','입력 시작','제출 확인','마무리']

export function LessonGuide({base,classId,weekId,date,policy,titles,rows,legacyMock,now,parent,qr,paused,refresh}:Props){
  const [expanded,setExpanded]=useState(true)
  const [clock,setClock]=useState(()=>Date.now())
  const time=Math.max(clock,now)
  const started=!!date&&Date.parse(date+'T00:00:00+09:00')<=time
  const active=rows.filter(r=>!r.historical)
  const present=active.filter(r=>r.attendance!=='absent')
  const missing=active.filter(r=>!r.attendance).length
  const exams=(['mock','vocab'] as const).flatMap((kind,i)=>{
    if(!titles[i]||policy?.[kind]==='off')return []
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
  const join=qr?roster+'?qrWeek='+weekId:roster
  const attendance=base+'/records?tab=attendance'
  const settings={scope:{classId,weekId},value:policy,date,legacyMock,now:time}
  const link=(href:string,text:string)=><Button asChild variant="action" className="min-h-11"><Link href={href}>{text}</Link></Button>
  function next(){
    if(finalized(policy,time))return {step:4,title:'이번 주차 학생 제출이 종료됐어요',hint:'기한을 변경하면 제출을 다시 열 수 있어요.',action:<Policy {...settings}/>}

    if(!date)return {step:0,title:'수업일을 지정해 주세요',hint:'수업일이 되어야 학생이 답안을 제출할 수 있어요.',action:link(base+'/settings','수업일 설정')}
    if(policy?.mock==='off'&&policy.vocab==='off')return {step:4,title:'시험 미실시 주차예요',hint:'과제와 출결을 확인하세요.',action:link(attendance,'출결 확인')}
    if(!exams.length)return {step:0,title:'이번 주에 볼 시험을 등록하세요',hint:'모의고사만 진행하면 단어 시험은 비워 두세요. 등록 후 주차 홈으로 돌아오세요.',action:link(base+'/settings?tab=mock','모의고사 준비')}
    if(!current)return {step:4,title:'등록한 시험의 입력을 마감했어요',hint:'학생은 성적과 오답을 다시 볼 수 있어요. 마감 후에도 오답을 복습할 수 있어요. 학부모 공개 범위를 확인하세요.',action:<Policy {...settings} caption="공개 범위 확인"/>}
    if(!active.length)return {step:1,title:'이번 주 학생 명단을 확인하세요',hint:'학생이 가입하면 주차 홈으로 돌아와 출석을 체크하세요.',action:link(join,qr?'출석·등록 QR 열기':'학생 관리')}
    if(!started)return {step:1,title:date+' 수업을 준비하고 있어요',hint:'수업 당일 출결을 확인하세요. 미리 입력을 열어도 수업일 전에는 제출할 수 없어요.',action:<Policy {...settings} caption="입력 시간 설정"/>}
    if(missing)return {step:1,title:'출결 미기록 '+missing+'명',hint:'출결을 기록하면 결석자를 제외한 제출 인원을 확인할 수 있어요.'+(live?' 현재 답안 입력이 열려 있어요.':''),action:link(attendance,'출결 기록하기')}
    if(!present.length)return {step:1,title:'응시할 학생이 없어요',hint:'모두 결석으로 기록됐어요. 출결을 다시 확인하세요.',action:link(attendance,'출결 확인하기')}
    const {name,kind,pending,unassigned,scheduled,open}=current
    if(unassigned.length)return {step:1,title:name+' 미배정 '+unassigned.length+'명',hint:'학생별 현황에서 수강 시작일과 응시 대상을 확인하세요.',action:link('#week-roster','명단 확인')}
    if(scheduled)return {step:2,title:name+' 입력 '+scheduled+' 시작 예정',hint:'예약 시각에 자동으로 열려요. 지금 열려면 아래 시험 카드에서 입력 열기를 누르세요.',action:<Policy {...settings} caption="예약 확인"/>}
    if(!open)return {step:2,title:name+' 입력을 열어 주세요',hint:'확인 후 학생에게 내 수업에서 '+(kind==='mock'?'답안을 제출':'결과를 입력')+'하도록 안내하세요.',action:<Policy {...settings} kind={kind} caption={name+' 시작'}/>}
    if(pending.length)return {step:3,title:name+' · 미입력 '+pending.length+'명',hint:'이번 주 모든 회차 기준입니다. 전원 제출 후 입력을 마감하세요.',names:pending.map(r=>r.name).join(', '),action:link('#week-roster','학생별 현황 보기')}
    return {step:3,title:name+' · 대상 '+present.length+'명 전원 제출 완료',hint:'채점 결과를 확인한 뒤 입력을 마감하세요. 마감 후에는 새 답안을 제출할 수 없어요.',action:<Policy {...settings} kind={kind} caption={name+' 마감'}/>}
  }
  const guide=next()
  return <section aria-label="수업 진행 가이드" className="grid min-w-0 gap-3 rounded-panel bg-card p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button data-admin-tour="progress" type="button" className="min-h-11 text-sm font-semibold" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
        수업 진행 가이드 · {steps[guide.step]} {expanded?'접기':'펼치기'}
      </button>
      <AdminTour page="week"/>
      <nav aria-label="수업 바로가기" className="flex flex-wrap gap-x-4 text-sm font-medium">
        {qr&&<Link className="inline-flex min-h-11 items-center" href={join}>출석·등록 QR</Link>}
        <Link className="inline-flex min-h-11 items-center" data-admin-tour="attendance" href={attendance}>출석 체크</Link>
        <Link className="inline-flex min-h-11 items-center" href="/notifications">알림 관리</Link>
      </nav>
    </div>
    {expanded&&<>
      <ol className="grid grid-cols-5 gap-1 text-center text-xs">
        {steps.map((step,i)=><li key={step} aria-current={i===guide.step?'step':undefined}
          className={'border-t-4 pt-2 '+(i===guide.step?'border-primary font-bold text-foreground':'border-muted text-muted-foreground')}>{step}</li>)}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/50 p-4">
        <div className="min-w-0 flex-auto sm:basis-64">
          <h2 aria-live="polite" className="text-base font-bold">{guide.title}</h2>
          <p className="mt-1 break-keep text-sm leading-6 text-muted-foreground">{guide.hint}</p>
          {guide.names&&<details><summary className="min-h-11 cursor-pointer content-center text-sm">미입력 명단 보기</summary><p className="break-all">{guide.names}</p></details>}
        </div>
        {guide.action}
      </div>
      <p className="text-xs leading-5 text-muted-foreground">{titles[0]&&'모의고사는 제출 즉시 자동채점 · 학생 본인에게 공개 · '}학부모 성적 {parent}{live&&' · 15초마다 현황 갱신'}</p>
      {exams.length>0&&<details className="text-sm"><summary className="min-h-11 cursor-pointer content-center font-medium">복습과 알림 안내</summary>
        <p className="break-keep leading-6">모의고사는 다시 풀어 맞힌 문항을 복습률에 반영해요. 단어시험은 채점 결과에 따라 재시험 대상을 정해요. 알림톡은 발송 설정과 수신 조건에 따라 처리되며 알림 관리에서 발송 이력을 확인할 수 있어요.</p>
        {policy?.parent==='after'&&exams.length===1&&<p>한 종류만 진행하면 다른 시험은 미실시로 설정하세요.</p>}
      </details>}
    </>}
  </section>
}
