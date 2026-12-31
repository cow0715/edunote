'use client'

import Link from 'next/link'
import {MessageSquarePlus} from 'lucide-react'
import {ActionControl} from '@/components/ui/interaction'
import {Button} from '@/components/ui/button'

export function NoticeNav({tools=false,tab,navigate}:{tools?:boolean;tab:number;navigate:(n:number)=>void}){
  return <>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-2xl font-bold tracking-tight">{tools?'알림 관리 · 개발자 도구':'알림 관리'}</h1>
      <Button asChild className="min-h-11"><Link href="/messages"><MessageSquarePlus aria-hidden size={18}/>문자 보내기</Link></Button>
    </header>
    <nav aria-label="알림 관리" className="mb-2 flex flex-wrap gap-x-5 border-b sm:gap-x-8">
      {(tools?[2,4,3,1]:[2,4,3]).map((id,i)=>{
        const active=tab===id||id===3&&(tab===0||tab===5)
        return <ActionControl key={id} treatment="row" className={'min-h-12 rounded-none! border-b-[3px] px-0.5 text-[15px] font-semibold '+(active?'border-primary text-primary':'border-transparent text-muted-foreground hover:text-foreground')} aria-pressed={active} onClick={()=>navigate(id)}>{['오늘 할 일','발송 내역','자동 발송','문구 관리'][i]}</ActionControl>
      })}
    </nav>
  </>
}
