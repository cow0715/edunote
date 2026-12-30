'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import {NativeSelect} from '@/components/ui/native-select'

import {useState,useTransition,useEffect} from 'react'
import {useRouter} from 'next/navigation'
import Link from 'next/link'
import {ChevronRight,RefreshCw,Search,SlidersHorizontal} from 'lucide-react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {planningRoster} from './notice-actions'
import {NoticeContact} from './notice-contact'
import type {Held} from '@/lib/notice-center'
import {groupHistory,koreaDate,deliveryLabel,noticeTitle,needsReview,isHeld} from '@/lib/notice-dashboard'

const field='h-11 min-w-0 max-w-full rounded-xl border bg-background px-3 text-sm max-sm:text-base'
const surface='min-w-0 rounded-panel bg-card p-4 sm:p-6'
const dateOptions={timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'} as const

function Accounts({classId}:{classId:string}){
  const [totals,setTotals]=useState<number[]|null>()
  const [reload,setReload]=useState(0)
  useEffect(()=>{
    let active=true
    Promise.resolve(planningRoster()).then(rows=>{
      if(!active)return
      const members=rows.filter(m=>classId==='all'||m.classIds.includes(classId))
      const guardians=members.flatMap(m=>m.guardians)
      setTotals([members.filter(m=>m.linked).length,members.length,guardians.filter(g=>g.linked).length,guardians.length])
    }).catch(()=>{if(active)setTotals(null)})
    return ()=>{active=false}
  },[classId,reload])
  return <section className={surface}>
    <Link className="flex min-h-11 items-center justify-between gap-2 font-bold" href={'/students?view=accounts'+(classId!=='all'?'&classId='+encodeURIComponent(classId):'')}>가입 현황<span className="flex items-center text-sm font-medium text-primary">학생 관리<ChevronRight size={16}/></span></Link>
    {totals?<div className="mt-2 grid gap-4">{['학생','보호자'].map((label,i)=>{
      const done=totals[i*2],total=totals[i*2+1]
      return <div key={label}><div className="mb-2 flex justify-between text-sm"><span>{label}</span><span><b>{done}</b> / {total}</span></div>
        <progress aria-label={label+' 계정 연결'} value={done} max={total||1} className="block h-2 w-full overflow-hidden rounded-full accent-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"/></div>
    })}<p className="text-xs leading-5 text-muted-foreground">수강 중인 학생과 학생별 보호자 연락처의 계정 연결 기준이에요.</p></div>
    :totals===null?<Button variant="outline" onClick={()=>{setTotals(undefined);setReload(n=>n+1)}}>가입 현황 다시 조회</Button>:<p role="status">가입 현황 확인 중…</p>}
  </section>
}

function HistoryRow({group,className,onContact}:{group:Held[];className?:string;onContact:(id:string)=>void}){
  const [expanded,setExpanded]=useState(false)
  const h=group[0]
  const title=noticeTitle(h)
  const same=group.every(r=>r.status===h.status)
  const issue=group.find(needsReview)
  const studentId=issue?.studentId
  const result=!same?(issue?'확인 필요':'결과 다름'):h.status==='blocked'?'미발송':h.status==='accepted'?'결과 대기':h.status==='unknown'?'확인 필요':deliveryLabel(h)
  const tone=issue?'text-destructive':same&&h.status==='delivered'?'text-primary':'text-muted-foreground'
  const context=group.map(r=>{
    const role=r.detail.replace(/ · 가입 안내$/,'')
    if(r.account)return [role,r.account.replace('번호 변경 · 확인 필요','번호 변경')].join(' ')
    if(r.kind==='blocked')return r.detail.split(' · ').slice(1).join(' · ')
    return role===title?'':role
  }).filter(Boolean)
  return <article className="min-w-0 border-t">
    <ActionControl type="button" className="flex w-full min-w-0 items-center gap-2 py-4 text-left hover:bg-muted/50 focus-visible:outline-primary sm:gap-5"
      aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      <span className="grid min-w-0 flex-1 items-center gap-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.6fr)] lg:gap-6">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 lg:grid lg:gap-1">
          <strong className="break-all text-[15px]">{h.name}</strong>
          <time className="text-xs tabular-nums text-muted-foreground lg:text-[13px]" dateTime={h.date}>{new Date(h.date).toLocaleString('ko-KR',dateOptions)}</time>
        </span>
        <span className="hidden min-w-0 lg:grid lg:gap-1">
          <span className="text-sm font-medium">{title}</span>
          <span className="truncate text-[13px] text-muted-foreground">{className}</span>
        </span>
        <span className="min-w-0 break-keep text-[13px] leading-5 text-muted-foreground [overflow-wrap:anywhere] lg:text-sm lg:text-foreground">
          <span className="lg:hidden">{title}</span>
          {context.map((part,i)=><span key={i} className="inline-block max-w-full pl-1">
            <span className={i?'':'lg:hidden'}> · </span>{part}
          </span>)}
        </span>
      </span>
      <span className={'flex max-w-[36%] shrink-0 items-center justify-end gap-1 break-keep text-right text-sm font-semibold sm:w-32 sm:gap-3 '+tone}>
        {result}<ChevronRight aria-hidden size={16} className={'shrink-0 text-muted-foreground '+(expanded?'rotate-90':'')}/>
      </span>
    </ActionControl>
    {expanded&&<div className="mb-4 grid gap-3 rounded-2xl bg-muted/60 p-4 text-sm">
      <p className="break-words font-medium">{[className,title].filter(Boolean).join(' · ')}</p>
      {group.map(r=><div className="grid gap-1 break-words" key={r.id}>
        <p>{[r.detail,new Date(r.date).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})].filter(Boolean).join(' · ')}</p>
        <p className="text-muted-foreground">{[deliveryLabel(r),r.account].filter(Boolean).join(' · ')}</p>
        {r.reason&&r.status!=='blocked'&&<p className="text-destructive">{r.reason}</p>}
      </div>)}
      {h.kind==='invite'&&h.studentId&&<Link className="inline-flex min-h-11 items-center justify-self-start font-medium text-primary" href={'/students?view=accounts&studentId='+encodeURIComponent(h.studentId)}>가족별 가입 상태<ChevronRight size={16}/></Link>}
      {studentId&&<Button variant="outline" className="min-h-11 justify-self-start" aria-label={h.name+' 연락처 확인'} onClick={()=>onContact(studentId)}>연락처 확인</Button>}
    </div>}
  </article>
}

type Props={history:Held[];classId:string;classes:{id:string;name:string}[];until?:string;incomplete?:boolean;smsError?:boolean;showHistory?:boolean}
export function NoticeFeed({history,classId,classes,until,incomplete,smsError,showHistory}:Props){
  const router=useRouter()
  const [pending,start]=useTransition()
  const [full,setFull]=useState(!!showHistory||!!until)
  const [search,setSearch]=useState('')
  const [filter,setFilter]=useState('전체')
  const [channel,setChannel]=useState('전체')
  const [account,setAccount]=useState('전체')
  const [kind,setKind]=useState('전체')
  const [advanced,setAdvanced]=useState(!!until)
  const [contact,setContact]=useState<string>()
  const [period,setPeriod]=useState(full?0:1)
  const [limit,setLimit]=useState(30)
  const [now,setNow]=useState(()=>Date.now())
  const day=until||koreaDate(now)
  const startDay=period?koreaDate(Date.parse(day)-(period-1)*86400000):''
  const records=history.filter(h=>{
    const date=koreaDate(Date.parse(h.date))
    return date>=startDay&&date<=day
  })
  const rows=records.filter(h=>{
    if(kind!=='전체'&&noticeTitle(h)!==kind)return false
    if(account!=='전체'&&h.account!==account)return false
    if(channel==='문자'?h.kind!=='sms':channel==='알림톡'&&(h.kind==='sms'||h.status==='승인 대기'))return false
    if(filter==='실패·확인'&&!needsReview(h))return false
    if(filter==='미발송'&&!isHeld(h))return false
    if(filter==='보류'&&h.status!=='승인 대기')return false
    if(filter==='수신 완료'&&h.status!=='delivered')return false
    if(filter==='결과 대기'&&!['accepted','sending'].includes(h.status))return false
    return [h.name,h.detail,h.account,h.reason,deliveryLabel(h),noticeTitle(h)].join(' ').includes(search.trim())
  })
  const groups=groupHistory(rows)
  const issueCount=history.filter(needsReview).length
  const stats:[string,number][]=[['수신 완료',records.filter(h=>h.status==='delivered').length],['결과 대기',records.filter(h=>['accepted','sending'].includes(h.status)).length],['실패·확인',records.filter(needsReview).length],['미발송',records.filter(isHeld).length]]
  function open(status:string){setFull(true);setFilter(status);setLimit(30)}
  function reset(){setSearch('');setPeriod(0);setFilter('전체');setKind('전체');setChannel('전체');setAccount('전체');setLimit(30)}
  function changeScope(id:string,date?:string){
    const query=new URLSearchParams({classId:id,view:'history'})
    if(date)query.set('until',date)
    start(()=>router.push('/notifications?'+query))
  }
  const refresh=<Button variant="ghost" disabled={pending} onClick={()=>start(()=>{setNow(Date.now());router.refresh()})}><RefreshCw className={pending?'animate-spin':''} size={16}/>{pending?'조회 중…':'새로고침'}</Button>
  return <div className="grid min-w-0 gap-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex gap-1 rounded-[18px] bg-muted p-1">
        {['요약','발송 이력'].map((label,i)=><Button key={label} variant="ghost" aria-pressed={full===!!i} className="min-h-11 rounded-[14px] aria-pressed:bg-card aria-pressed:font-bold" onClick={()=>{reset();setFull(!!i);setPeriod(i?0:1);if(!i&&until)router.push('/notifications')}}>{label}</Button>)}
      </div>{refresh}
    </div>
    {(incomplete||smsError)&&<AlertMessage className="text-sm text-destructive">{incomplete?'출결·온라인 시험 ':''}{smsError?'문자 ':''}이력을 일부 불러오지 못했어요. 새로고침해 주세요.</AlertMessage>}
    {!full&&<div className="grid gap-4 lg:grid-cols-[1.8fr_1fr]">
      <section className={surface}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{period===1?'오늘':period?'최근 '+period+'일':'최근'} 알림</h2>
          <NativeSelect aria-label="집계 기간" className={field} value={period} onChange={e=>setPeriod(Number(e.target.value))}>{[1,7,30].map(n=><option key={n} value={n}>{n===1?'오늘':n+'일'}</option>)}</NativeSelect>
        </div>
        <p className="mt-2 text-3xl font-bold tabular-nums">{records.length.toLocaleString()}건</p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{stats.map(([title,n])=><ActionControl treatment="row" type="button" key={title} className="rounded-xl bg-muted/60 p-3 text-left hover:bg-muted" onClick={()=>open(title)}>
          <span className="text-sm text-muted-foreground">{title}</span><b className={'mt-1 block text-xl tabular-nums '+(title==='실패·확인'&&n?'text-destructive':'')}>{n}</b>
        </ActionControl>)}</div>
        <p className="mt-3 text-xs leading-5 text-muted-foreground">한국 시간 · 발송 및 제외 기록 기준 · 번호 오류는 미발송과 확인 대상에 함께 포함돼요.</p>
      </section>
      <Accounts key={classId+now} classId={classId}/>
    </div>}
    {!full&&issueCount>0&&<ActionControl treatment="row" className="flex min-h-14 items-center justify-between rounded-2xl bg-muted px-4 text-left text-sm font-semibold" onClick={()=>{reset();open('실패·확인')}}>최근 기록에서 확인할 알림 {issueCount}건<ChevronRight size={18}/></ActionControl>}
    <section className={surface}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{full?'발송 이력 · '+rows.length+'건':period===1?'오늘의 기록':'최근 기록'}</h2>
        {!full?<Button variant="ghost" onClick={()=>{reset();open('전체')}}>전체 보기<ChevronRight size={16}/></Button>
          :<Button variant="ghost" onClick={()=>{reset();if(until||classId!=='all')changeScope('all')}}>필터 초기화</Button>}
      </div>
      {full&&<>
        <div className="my-3 flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-[1_1_220px]"><Search size={16} className="absolute left-3 top-3.5 text-muted-foreground"/><Input className="min-h-11 pl-9" type="search" placeholder="학생 이름 또는 알림 검색" aria-label="발송 이력 검색" value={search} onChange={e=>setSearch(e.target.value)}/></div>
          <NativeSelect aria-label="이력 수업 필터" className={field+' flex-[1_1_140px]'} value={classId} onChange={e=>changeScope(e.target.value,until)}><option value="all">전체 수업</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</NativeSelect>
          <NativeSelect aria-label="이력 기간" className={field} value={period} onChange={e=>setPeriod(Number(e.target.value))}><option value={0}>전체 기간</option><option value={1}>{until?'해당일':'오늘'}</option><option value={7}>7일</option><option value={30}>30일</option></NativeSelect>
          <Button variant="outline" aria-expanded={advanced} onClick={()=>setAdvanced(!advanced)}><SlidersHorizontal size={16}/>상세 필터{[account,kind,channel].filter(v=>v!=='전체').length||''}</Button>
        </div>
        {advanced&&<div className="mb-3 grid gap-3 rounded-xl bg-muted/50 p-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <label className="grid min-w-0 gap-1">채널<NativeSelect className={field} value={channel} onChange={e=>setChannel(e.target.value)}>{['전체','알림톡','문자'].map(v=><option key={v}>{v}</option>)}</NativeSelect></label>
          <label className="grid min-w-0 gap-1">알림 종류<NativeSelect className={field} value={kind} onChange={e=>setKind(e.target.value)}>{['전체',...new Set(history.map(noticeTitle))].map(v=><option key={v}>{v}</option>)}</NativeSelect></label>
          <label className="grid min-w-0 gap-1">가입 안내 상태<NativeSelect className={field} value={account} onChange={e=>setAccount(e.target.value)}>{['전체','미가입','가입 완료','가입 확인 필요','번호 변경 · 확인 필요'].map(v=><option key={v}>{v}</option>)}</NativeSelect></label>
          <label className="grid min-w-0 gap-1">조회 종료일<Input type="date" className={field} max={koreaDate(now)} value={until??''} onChange={e=>{if(!e.target.value||e.target.validity.valid)changeScope(classId,e.target.value)}}/></label>
        </div>}
        <div className="flex flex-wrap gap-1">{['전체','수신 완료','결과 대기','실패·확인','미발송','보류'].map(v=><Button variant={v===filter?'secondary':'ghost'} className="min-h-11 px-3" aria-pressed={filter===v} key={v} onClick={()=>open(v)}>{v}</Button>)}</div>
        <p className="my-3 text-xs leading-5 text-muted-foreground">수신 완료는 솔라피 전달 결과예요. 열람 여부는 알 수 없어요. 가입은 현재 연결 기준이에요.</p>
      </>}
      {groups.slice(0,full?limit:5).map(group=><HistoryRow key={group[0].id} group={group}
        className={classes.find(c=>c.id===group[0].classId)?.name} onContact={setContact}/>)}
      {!groups.length&&<p role="status" className="py-10 text-center text-sm text-muted-foreground">{full?'조건에 맞는 기록이 없어요.':'이 기간에는 알림 기록이 없어요.'}</p>}
      {full&&groups.length>limit&&<Button variant="outline" className="min-h-11 w-full" onClick={()=>setLimit(n=>n+30)}>30개 더 보기</Button>}
      {contact&&<NoticeContact id={contact} close={()=>setContact(undefined)}/>}
      {full&&<Link href="/messages" className="inline-flex min-h-11 items-center text-sm text-primary">문자 내역 전체 보기<ChevronRight size={16}/></Link>}
    </section>
    {history.length>=300&&<p className="text-xs text-muted-foreground">최근 300건 내 집계입니다. 이전 기록은 상세 필터에서 조회 종료일을 변경하세요.</p>}
  </div>
}
