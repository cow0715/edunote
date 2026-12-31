'use client'
import { createContext, useContext } from 'react'
import { ChevronRight } from 'lucide-react'
import { ActionControl } from '@/components/ui/interaction'

export const WeekJump = createContext<((id:string)=>void)|undefined>(undefined)

export function WeekJumpButton({id,label}:{id:string;label:string}) {
  const select = useContext(WeekJump)
  return select ? <ActionControl treatment="row" className="flex min-h-11 items-center justify-between font-bold text-[var(--share-blue-deep)]"
    onClick={()=>select(id)}>{label} 기록 보기<ChevronRight size={16} aria-hidden/></ActionControl> : <p>{label}</p>
}
