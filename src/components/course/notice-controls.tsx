'use client'
import {confirmAction} from '@/components/ui/confirm-action'

import {ActionControl,AlertMessage} from '@/components/ui/interaction'

import {ChevronRight,CalendarClock,BookOpen,UserRoundPlus,ClipboardCheck,Files,Check,X} from 'lucide-react'
import {NativeSelect} from '@/components/ui/native-select'
import {policy,audienceName,delayable,guardianChannel,timing,weekdays,runnerHealth,timed,type Rules,type AutoRule} from '@/lib/notification-policy'
import {saveAutoRule} from './notice-actions'
import {Sheet,SheetContent,SheetTitle,SheetDescription,SheetHeader,SheetFooter} from '@/components/ui/sheet'
import {Switch} from '@/components/ui/switch'
import {useState,useTransition,useRef} from 'react'
import {useRouter} from 'next/navigation'
import Link from 'next/link'
import {toast} from '@/components/ui/feedback'
import {Button} from '@/components/ui/button'
import {channels,type DispatchMap,type Channel} from '@/lib/notice-dashboard'
import {liveVersion} from '@/lib/talk-application'
import {talkSample} from '@/lib/talk-presets'
import {sampleValues} from '@/lib/operational-talk'
import type {Reviews} from '@/lib/talk-review'


const sections=[
  ['가입 안내',UserRoundPlus,['invite','guardian']],
  ['출결',ClipboardCheck,['attendance','correction','absent']],
  ['학습',BookOpen,['answer','vocab','overdue','homework','again']],
  ['수업과 리포트',Files,['material','makeup','weekly']],
] as const
const order=sections.flatMap(([, ,keys])=>[...keys])
const box='min-w-0 rounded-panel bg-card p-4 sm:p-6'
export function NoticeControls({tools=false,rules={},runner,reviews={},dispatch,connected,fallback,navigate,onDirty}:{tools?:boolean;onDirty?:(value:boolean)=>void;rules?:Rules;runner?:{finished_at:string;outcome:string;claimed:number}|null;reviews?:Reviews;dispatch:DispatchMap;connected:boolean;fallback:boolean;navigate:(n:number)=>void}){
  const [filter,setFilter]=useState('전체')
  const [pending,start]=useTransition()
  const [busy,setBusy]=useState<Channel>()
  const [error,setError]=useState<Channel>()
  const [expanded,setExpanded]=useState<Channel>()
  const [draft,setDraft]=useState<AutoRule>()
  const [bottom,setBottom]=useState(false)
  const opener=useRef<HTMLButtonElement|null>(null)
  const filters=useRef<HTMLDivElement>(null)
  const [clock]=useState(()=>Date.now())
  const health=runnerHealth(runner??null,clock)
  const router=useRouter()
  const current=(key:Channel)=>rules[key]??policy(key,dispatch[key])
  function statusOf(key:Channel){
    return !dispatch[key]||dispatch[key]?.unavailable?'준비 중':current(key).paused?'중지됨':'사용 중'
  }
  const key=expanded
  const rule=key&&draft
  const saved=key&&current(key)
  const changed=!!rule&&JSON.stringify(rule)!==JSON.stringify(saved)
  const info=key&&dispatch[key]
  const reason=info?info.unavailable:'설정 확인 필요'
  const copy=key&&info?.configured?liveVersion(key,reviews[key])?.copy:undefined
  const label=key?channels[key][0]:''
  function edit(k:Channel,target:HTMLButtonElement){
    opener.current=target
    setBottom(window.innerWidth<768)
    setDraft(current(k))
    setError(undefined)
    setExpanded(k)
  }
  function close(){
    setExpanded(undefined)
    onDirty?.(false)
  }
  async function dismiss(){
    if(pending||changed&&!await confirmAction('저장하지 않은 변경을 버릴까요?'))return
    close()
  }
  function update(next:AutoRule){
    setDraft(next)
    setError(undefined)
    onDirty?.(JSON.stringify(saved)!==JSON.stringify(next))
  }
  async function save(k:Channel,value:AutoRule){
    if(pending)return
    const switching=current(k).paused!==value.paused
    if(switching){
      const question=value.paused?'발송을 중지할까요? 이미 시작한 발송은 취소되지 않아요.':'발송을 재개할까요? '+audienceName[value.audience]+' · '+timing(k,value)
      if(!await confirmAction(channels[k][0]+' · '+question+' 담당 수업 전체에 적용돼요.'))return
    }
    setBusy(k)
    setError(undefined)
    start(async()=>{
      try{
        await saveAutoRule(k,value)
        router.refresh()
        close()
        toast.success(channels[k][0]+(switching?value.paused?' · 발송을 중지했어요.':' · 발송을 켰어요.':' 조건을 저장했어요.'))
      }catch{
        setError(k)
        toast.error('저장 결과를 확인하지 못했어요.')
      }finally{setBusy(undefined)}
    })
  }
  function options(title:string,name:'audience'|'stage'|'delay'|'days',items:[AutoRule[typeof name],string][]){
    if(!rule)return null
    return <fieldset disabled={pending} className="min-w-0">
      <legend className="mb-2 font-semibold">{title}</legend>
      <div className="flex flex-wrap gap-2">{items.map(([value,text])=>
        <ActionControl key={value} aria-pressed={rule[name]===value} onClick={()=>update({...rule,[name]:value})}
          className={'min-h-12 min-w-16 flex-1 rounded-xl px-2 text-sm font-semibold break-keep '+(rule[name]===value?'bg-primary/10 text-primary ring-1 ring-inset ring-primary':'bg-muted text-muted-foreground')}>{text}</ActionControl>
      )}</div>
    </fieldset>
  }
  const visible=order.filter(k=>filter==='전체'||statusOf(k)===filter)
  const failure=<AlertMessage className="py-2 text-sm text-destructive">변경을 확인하지 못했어요. 연결 상태와 현재 설정을 확인해 주세요.</AlertMessage>
  return <div className="grid min-w-0 gap-4">
    <div className="grid grid-cols-[1fr_auto] items-center gap-x-2">
      <div className="contents"><h2 className="text-xl font-bold">자동 발송 조건</h2>
        <p className="col-span-2 row-start-2 text-sm text-muted-foreground">모든 담당 수업에 적용돼요. 알림 이름을 누르면 조건을 바꿀 수 있어요.</p>
      </div>
      <Button variant="secondary" className="min-h-11" onClick={()=>navigate(5)}><CalendarClock aria-hidden size={18}/>예상 일정</Button>
    </div>
    <div ref={filters} className="flex flex-wrap gap-1.5" aria-label="발송 상태 필터">
      {['전체','사용 중','중지됨','준비 중'].map(name=>{
        const count=order.filter(k=>statusOf(k)===name).length
        return <ActionControl key={name} treatment="row" aria-pressed={filter===name} disabled={pending}
          className={'min-h-11 min-w-11 rounded-full px-2 text-[13px] font-semibold sm:px-4 sm:text-sm '+(filter===name?'bg-foreground text-background':'bg-card text-muted-foreground hover:text-foreground')}
          onClick={()=>setFilter(name)}>{name}{name==='전체'?'':' '+count}</ActionControl>
      })}
    </div>
    {!visible.length&&<p className={box+' text-center text-sm'}>해당하는 알림이 없어요.</p>}
    <div className="grid min-w-0 items-start gap-4 lg:grid-cols-2">
      {[sections.slice(0,2),sections.slice(2)].map((column,i)=>
        column.some(([, ,keys])=>keys.some(k=>visible.includes(k)))&&<div key={i} className="grid min-w-0 gap-4">
          {column.map(([heading,Icon,keys])=>{
            const list=keys.filter(k=>visible.includes(k))
            return list.length>0&&<section key={heading} className={box+' pb-1 sm:pb-2'}>
              <h3 className="mb-1 flex items-center gap-2.5 text-lg font-bold"><Icon size={21} className="text-primary" aria-hidden/>{heading}</h3>
              <ul className="divide-y">{list.map(k=>{
                const item=current(k)
                const title=channels[k][0]
                const unavailable=statusOf(k)==='준비 중'
                return <li key={k}>
                  <div className="flex items-center gap-3">
                    <ActionControl treatment="row" className="flex min-h-20 min-w-0 flex-1 items-center gap-2 rounded-xl py-3 text-left hover:bg-muted/60"
                      aria-label={title+' 조건'} aria-haspopup="dialog" disabled={pending} onClick={e=>edit(k,e.currentTarget)}>
                      <span className="min-w-0 flex-1">
                        <strong className="block text-[15px]">{title}</strong>
                        <span className="mt-1 block break-keep text-[13px] leading-5 text-muted-foreground">{audienceName[item.audience]} · {timing(k,item)}</span>
                      </span>
                      <ChevronRight aria-hidden size={17} className="shrink-0 text-muted-foreground"/>
                    </ActionControl>
                    {pending&&busy===k?<span role="status" className="text-sm text-primary">저장 중…</span>:unavailable?
                      <ActionControl treatment="row" className="min-h-11 min-w-11 text-[13px] font-medium text-muted-foreground" aria-label={title+' 준비 상태'} onClick={e=>edit(k,e.currentTarget)}>준비 중</ActionControl>:
                      <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-end">
                        <Switch className="min-h-0! after:inset-x-0!" aria-label={title+' 자동 발송'} disabled={pending} checked={!item.paused} onCheckedChange={enabled=>save(k,{...item,paused:!enabled})}/>
                      </label>}
                  </div>
                  {error===k&&!key&&failure}
                </li>
              })}</ul>
            </section>
          })}
        </div>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted-foreground">
      <p>예약 알림 · {health}{runner&&' · '+new Date(runner.finished_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</p>
      {tools&&<><span>발신 정보 · {connected?'등록됨':'설정 필요'} / 대체 문자 · {fallback?'사용':'사용 안 함'}</span>
        <Link className="flex min-h-11 items-center text-primary" href="/settings/costs">월별 비용 관리</Link>
        <Button variant="outline" onClick={()=>navigate(0)}>조건 시뮬레이션</Button></>}
    </div>
    <Sheet open={!!key} onOpenChange={open=>{if(!open)void dismiss()}}>
      <SheetContent side={bottom?'bottom':'right'} showCloseButton={false}
        onCloseAutoFocus={event=>{
          event.preventDefault()
          const target=opener.current?.isConnected?opener.current:filters.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')
          target?.focus({preventScroll:true})
        }}
        className="max-h-[92dvh] gap-0 motion-reduce:animate-none md:max-h-dvh md:max-w-[460px]">
        <SheetHeader className="relative shrink-0 px-5 pt-6 pr-16">
          <SheetTitle className="text-xl font-bold">{label}</SheetTitle>
          <SheetDescription>담당 수업 전체 · {key&&statusOf(key)}</SheetDescription>
          <Button variant="ghost" aria-label="닫기" className="absolute top-3 right-3 size-11" disabled={pending} onClick={dismiss}><X aria-hidden/></Button>
        </SheetHeader>
        {key&&saved&&rule&&<>
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 py-3">
            {reason&&<p className="rounded-xl bg-muted p-4 text-sm">{reason} · 준비를 마치기 전까지 발송하지 않아요.</p>}
            {guardianChannel(key)?options('받는 사람','audience',[['both','보호자 모두'],['mother','어머니'],['father','아버지']]):<p className="flex justify-between font-semibold">받는 사람<span>학생</span></p>}
            {key==='guardian'&&<p className="text-sm text-muted-foreground">학생 가입 후 미가입 보호자에게 자동 안내할 때만 적용돼요.</p>}
            {key==='correction'&&<p className="text-sm text-muted-foreground">기존 등원 안내를 받은 보호자만 대상이에요.</p>}
            {key==='absent'&&<p className="text-sm text-muted-foreground">수업 종료 30분 후 자동 결석이 기록된 시점부터 계산해요.</p>}
            {key==='weekly'&&<fieldset disabled={pending}><legend className="mb-2 font-semibold">매주 보낼 요일</legend>
              <div className="grid grid-cols-4 gap-2 min-[410px]:grid-cols-7">{weekdays.map((day,i)=>
                <ActionControl key={day} aria-label={day+'요일'} aria-pressed={rule.weekday===i+1} className={'min-h-11 min-w-11 rounded-xl text-sm font-semibold '+(rule.weekday===i+1?'bg-primary text-primary-foreground':'bg-muted')} onClick={()=>update({...rule,weekday:i+1})}>{day}</ActionControl>)}</div></fieldset>}
            {key==='overdue'&&options('발송 조건','days',[[1,'마감 전날'],[2,'마감 2일 전']])}
            {key==='homework'&&options('확인 단계','stage',[['all','모든 단계'],['initial','최초만'],['repeat','두 번째만']])}
            {timed(key)?<label className="grid gap-2 font-semibold">발송 시각
              <NativeSelect className="min-h-12 w-full" aria-label={label+' 발송 시각'} disabled={pending} value={rule.hour} onChange={e=>update({...rule,hour:Number(e.target.value)})}>
                {Array.from({length:12},(_,i)=><option key={i} value={9+i}>{i+9}시 (한국 시간)</option>)}
              </NativeSelect></label>:delayable(key)?options('발송 시점','delay',[[0,key==='material'?'1분 묶음':'즉시'],[30,'30분 후'],[60,'1시간 후']]):<p className="text-sm">{timing(key,rule)}</p>}
            <details className="border-t text-sm">
              <summary className="cursor-pointer py-4 font-semibold">{label} 문구 보기</summary>
              {copy?<div className="space-y-2 rounded-xl bg-muted p-4">
                <p className="text-xs text-muted-foreground">적용된 문구 · 예시 정보</p>
                {copy.title&&<strong>{talkSample(copy.title)}</strong>}
                <p className="whitespace-pre-wrap break-words leading-6">{talkSample(talkSample(copy.content,sampleValues))}</p>
                {copy.button&&<span className="block rounded-xl bg-card p-3 text-center">{copy.button}</span>}
              </div>:<p>현재 표시할 수 있는 발송 문구가 없어요.</p>}
              <p className="py-3 text-muted-foreground">문구 변경은 담당자에게 직접 알려 주세요.</p>
            </details>
          </div>
          <SheetFooter className="shrink-0 border-t px-5 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {error===key&&failure}
            <p aria-live="polite" className="break-keep text-sm leading-6">{changed?'변경 예정 · ':''}{audienceName[rule.audience]} · {timing(key,rule)}</p>
            {changed&&<Button variant="ghost" disabled={pending} className="min-h-11" onClick={()=>update(saved)}>변경 취소</Button>}
            <Button className="min-h-12 w-full" disabled={pending||changed&&!info} onClick={()=>changed?save(key,{...rule,paused:!!reason||saved.paused}):close()}>
              {pending?'저장 중…':changed?(reason||saved.paused?'중지 상태로 저장':'조건 저장'):<><Check aria-hidden size={17}/>확인</>}
            </Button>
          </SheetFooter>
        </>}
      </SheetContent>
    </Sheet>
  </div>
}
