'use client'
import {confirmAction} from '@/components/ui/confirm-action'

import {useTransition} from 'react'
import {useRouter} from 'next/navigation'
import Link from 'next/link'
import {toast} from '@/components/ui/feedback'
import {Button} from '@/components/ui/button'
import {channels,channelKeys,type DispatchMap,type Channel} from '@/lib/notice-dashboard'
import {setNoticePaused} from './notice-actions'

const box='min-w-0 rounded-[20px] border bg-card p-4 sm:p-6'
export function NoticeControls({dispatch,connected,fallback,navigate}:{dispatch:DispatchMap;connected:boolean;fallback:boolean;navigate:(n:number)=>void}){
  const [pending,start]=useTransition()
  const router=useRouter()
  async function change(key:Channel,paused:boolean){
    if(!await confirmAction(channels[key][0]+(paused?' 발송을 중지할까요? 진행 중인 발송은 취소되지 않아요.':' 발송을 재개할까요? 이후 발생하는 알림부터 적용돼요.')))return
    start(async()=>{
      try{
        await setNoticePaused(key,paused)
        router.refresh()
        toast.success(channels[key][0]+(paused?' 발송을 중지했어요.':' 발송을 재개했어요.'))
      }catch{toast.error('저장하지 못했어요. 권한과 연결 상태를 확인해 주세요.')}
    })
  }
  return <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
    <section className={box}>
      <h2 className="text-lg font-bold">알림톡 발송 설정</h2>
      <p className="mb-2 mt-1 text-sm leading-6 text-muted-foreground">전체 수업에 적용돼요. 가입 안내 외에는 계정을 연결하고 명부 번호를 인증한 수강생과 보호자만 받아요.</p>
      <ul className="divide-y">{channelKeys.map(key=>{
        const info=dispatch[key]
        const reason=info?info.unavailable:'설정 확인 필요'
        return <li key={key} className="flex items-center justify-between gap-2 py-4">
          <div><h3 className="font-semibold">{channels[key][0]}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{channels[key][1]}</p>
          <p className="mt-1 text-sm font-medium">{info?.paused?'중지됨':reason?'발송 불가':'발송 가능'}{reason&&' · '+reason}</p></div>
          {info&&!reason&&<Button variant="outline" className="min-h-11 shrink-0" disabled={pending} aria-label={channels[key][0]+(info.paused?' 재개':' 중지')} onClick={()=>change(key,!info.paused)}>{info.paused?'재개':'중지'}</Button>}
        </li>
      })}</ul>
    </section>
    <aside className="grid gap-4">
      <section className={box+' grid gap-3 text-sm'}><h2 className="text-base font-bold">연결 및 비용</h2>
        <p>솔라피 발신 정보 · {connected?'등록됨':'설정 필요'}</p>
        <p>출결 대체 문자 · {fallback?'사용 설정됨':'사용 안 함'}</p>
        <Link className="flex min-h-11 items-center font-semibold text-primary" href="/settings/costs">월별 비용 관리 →</Link>
      </section>
      <section className={box+' grid gap-3'}><h2 className="font-bold">발송 시뮬레이션</h2>
        <p className="text-sm leading-6 text-muted-foreground">가상의 수신자와 시간으로 일정을 확인해요. 실제 발송을 예약하지 않아요.</p>
        <Button variant="secondary" className="min-h-11" onClick={()=>navigate(5)}>예상 일정</Button>
        <Button variant="outline" className="min-h-11" onClick={()=>navigate(0)}>조건 시뮬레이션</Button>
      </section>
    </aside>
  </div>
}

const fields={attendance:'#{학생명} · #{등원시각} · #{수업명}',correction:'#{학생명} · #{수업일} · #{수업명} · #{기존출결} · #{변경출결}',online:'#{시험명} · #{문항수} · #{이동경로}'}
export type ExternalKey=keyof typeof fields
export function ExternalMessage({id,dispatch}:{id:ExternalKey;dispatch:DispatchMap}){
  return <section className={box+' grid gap-4'}>
    <h2 className="text-lg font-bold">{channels[id][0]}</h2>
    <p>{channels[id][1]}</p>
    <p>템플릿 ID · {dispatch[id]?.configured?'등록됨':'미등록'}</p>
    <p className="text-sm text-muted-foreground">솔라피에서 원문을 확인하고 검수를 요청하세요. 승인 후 운영 담당자가 템플릿 ID를 연결해야 해요.</p>
    <div className="rounded-xl bg-muted p-4 text-sm leading-7"><b>연결 변수</b><p>{fields[id]}</p></div>
  </section>
}
