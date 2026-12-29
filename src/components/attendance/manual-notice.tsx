'use client'
import { AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'

import { Bell } from 'lucide-react'
import { useId } from 'react'

const korea={timeZone:'Asia/Seoul'}
export function todayInKorea(){
  return new Date().toLocaleDateString('sv-SE',korea)
}

function currentMinute(){
  return new Date().toLocaleTimeString('en-GB',{...korea,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
}

export function validArrival(time?:string){
  return time===undefined||(/^([01]\d|2[0-3]):[0-5]\d$/.test(time)&&time<=currentMinute())
}

export function NoticeChoice({name,kind,checked,onChange,disabled}:{
  name:string;kind:'등원'|'출결 정정';checked:boolean;onChange:(send:boolean)=>void;disabled:boolean
}){
  return <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
    <span className="inline-flex items-center gap-2"><Bell aria-hidden className="size-4 shrink-0 text-muted-foreground"/><span>학부모 {kind} 알림톡{checked&&<small className="block break-keep text-xs text-muted-foreground">등원 시점에 가입·인증된 보호자만 수신</small>}</span></span>
    <span className="relative flex shrink-0">
      <ChoiceInput aria-label={name+' 학부모에게 '+kind+' 알림톡 보내기'} type="checkbox" className="peer absolute inset-0 size-full cursor-pointer opacity-0" checked={checked} disabled={disabled}
        onChange={e=>onChange(e.target.checked)}/>
      <span aria-hidden className="pointer-events-none flex h-7 w-12 items-center rounded-full bg-muted-foreground p-1 peer-checked:bg-[var(--share-blue)] peer-checked:justify-end peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-disabled:opacity-50"><span className="size-5 rounded-full bg-white"/></span>
    </span>
  </label>
}

export function ManualNotice({name,time,onChange,disabled}:{
  name:string;time?:string;onChange:(value:string|undefined)=>void;disabled:boolean
}){
  const errorId=useId()
  const invalid=!validArrival(time)
  return <div className="min-w-0 text-sm">
    <NoticeChoice name={name} kind="등원" checked={time!==undefined} disabled={disabled}
      onChange={send=>onChange(send?currentMinute():undefined)}/>
    {time!==undefined&&<>
      <label className="flex flex-wrap items-center justify-between gap-2 pt-1">
        실제 등원 시각
        <FieldInput type="time" required value={time} disabled={disabled} onChange={e=>onChange(e.target.value)}
          className="dark:[color-scheme:dark] min-h-12 min-w-0 max-w-full rounded-xl border bg-background px-3 text-base tabular-nums" aria-invalid={invalid} aria-describedby={invalid?errorId:undefined}/>
      </label>
      {invalid&&<AlertMessage id={errorId}  className="pt-2 text-destructive">{time?'현재보다 늦은 시각은 입력할 수 없어요.':'등원 시각을 입력해 주세요.'}</AlertMessage>}
    </>}
  </div>
}
