'use client'

import {useQuery} from '@tanstack/react-query'
import type {SignupHistory} from '@/lib/signup-history'
import {signupHistory} from './signup-alimtalk-actions'

export function useSignupHistory(enabled=true){
  return useQuery({queryKey:['students','signup-history'],queryFn:()=>signupHistory(),enabled,
    retry:false,staleTime:15000,gcTime:0})
}

const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})

export function SignupStatus({record}:{record?:SignupHistory[string]}){
  if(!record)return <span className="text-muted-foreground">가입 안내 미발송</span>
  return <span className="inline-flex flex-wrap items-baseline gap-x-2">
    <span className={record.label==='발송 실패'?'text-destructive':'font-medium'}>{record.label}</span>
    {record.remind&&<span className="text-primary">재안내 가능</span>}
    <time className="tabular-nums text-muted-foreground" dateTime={record.requestedAt}>최초 요청 {clock.format(new Date(record.requestedAt))}</time>
  </span>
}
