'use client'
import {confirmAction} from '@/components/ui/confirm-action'

import {Zap,Send,CalendarClock,UserRoundPlus} from 'lucide-react'
import {useTransition} from 'react'
import {useRouter} from 'next/navigation'
import Link from 'next/link'
import {toast} from '@/components/ui/feedback'
import {Button} from '@/components/ui/button'
import {channels,channelKeys,type DispatchMap,type Channel} from '@/lib/notice-dashboard'
import {ReviewStatus} from './review-status'
import type {Reviews} from '@/lib/talk-review'
import {setNoticePaused} from './notice-actions'

const box='min-w-0 rounded-panel bg-card p-4 sm:p-6'
export function NoticeControls({reviews={},dispatch,connected,fallback,navigate,manage}:{reviews?:Reviews;manage:(key:Channel)=>void;dispatch:DispatchMap;connected:boolean;fallback:boolean;navigate:(n:number)=>void}){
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
        const Icon=key==='invite'?UserRoundPlus:['absent','weekly','overdue'].includes(key)?CalendarClock:['material','makeup','homework','again'].includes(key)?Send:Zap
        const info=dispatch[key]
        const reason=info?info.unavailable:'설정 확인 필요'
        return <li key={key} className="flex items-center justify-between gap-2 py-4">
          <div className="min-w-0"><h3 className="flex flex-wrap items-center gap-2 font-semibold"><span className="inline-flex items-center gap-2"><Icon aria-hidden className="size-4 shrink-0 text-primary"/>{channels[key][0]}</span>{reviews[key]&&<ReviewStatus id={key} review={reviews[key]}/>}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{channels[key][1]}</p>
          <p className="mt-1 text-sm font-medium">{info?.paused?'중지됨':reason?'발송 불가':'발송 가능'}{reason&&' · '+reason}</p></div>
          <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
          <Button variant="secondary" aria-label={channels[key][0]+' 문구 관리'} onClick={()=>manage(key)}>문구 관리</Button>
          {info&&!reason&&<Button variant="outline" className="min-h-11 shrink-0" disabled={pending} aria-label={channels[key][0]+(info.paused?' 재개':' 중지')} onClick={()=>change(key,!info.paused)}>{info.paused?'재개':'중지'}</Button>}
        </div></li>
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
