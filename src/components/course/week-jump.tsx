'use client'
import { createContext, useContext } from 'react'
import { ChevronRight } from 'lucide-react'
import { ActionControl } from '@/components/ui/interaction'

export const WeekJump = createContext<((id:string)=>void)|undefined>(undefined)

export function WeekJumpButton({id,label,cover=false}:{id:string;label:string;cover?:boolean}) {
  const select = useContext(WeekJump)
  return select ? <ActionControl treatment="row" className={"flex min-h-11 w-full items-center justify-between font-bold text-[var(--share-blue-deep)]"+(cover?" after:absolute after:inset-0 after:rounded-[20px] focus-visible:after:outline-2":"")}
    onClick={()=>select(id)}>{label} 기록 보기<ChevronRight size={16} aria-hidden/></ActionControl> : cover?null:<p>{label}</p>
}
