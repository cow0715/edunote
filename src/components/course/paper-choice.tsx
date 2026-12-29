'use client'
import { ActionControl } from '@/components/ui/interaction'

import { createContext, useContext, type ReactNode } from 'react'

export const PaperSelection = createContext<{
  selected:number|null; correct:number; revealed:boolean; choose:(n:number)=>void
} | null>(null)

export function PaperChoice({number,children}:{number:number;children:ReactNode}) {
  const state = useContext(PaperSelection)
  if (!state) return <>{children}</>
  const picked = state.selected === number
  const tone = state.revealed && picked && number !== state.correct ? 'var(--share-red)' :
    picked || (state.revealed && number === state.correct) ? 'var(--share-blue)' : 'var(--share-line)'
  return <ActionControl type="button" aria-pressed={picked} disabled={state.revealed}
    onClick={()=>state.choose(number)} style={{borderColor:tone}}
    className="min-h-11 min-w-11 rounded-xl border-2 px-2 text-start align-middle aria-pressed:bg-[var(--share-blue-bg)]">
    {children}
  </ActionControl>
}
