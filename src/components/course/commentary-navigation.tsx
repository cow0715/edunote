'use client'
import { ActionControl } from '@/components/ui/interaction'

import {useRef, useState, type MouseEvent, type ReactNode} from 'react'
import css from './commentary-navigation.module.css'

export type CommentaryDestination = {key: string; label: string}

export function CommentaryNavigation({destinations, children}: {
  destinations: CommentaryDestination[]
  children: ReactNode
}) {
  const content = useRef<HTMLDivElement>(null)
  const source = useRef<HTMLButtonElement>(null)
  const [jumped, setJumped] = useState(false)

  function jump(event: MouseEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element)) return
    const button = event.target.closest<HTMLButtonElement>('button[data-commentary-jump]')
    const target = button && Array.from(content.current?.querySelectorAll<HTMLElement>('[data-commentary-target]') ?? [])
      .find(node => node.dataset.commentaryTarget === button.dataset.commentaryJump)
    if (!button || !target) return
    source.current = button
    setJumped(true)
    target.scrollIntoView({block:'start'})
    target.focus({preventScroll:true})
  }
  function returnToSource() {
    const button = source.current
    setJumped(false)
    if (!button?.isConnected) return
    button.scrollIntoView({block:'center'})
    button.focus({preventScroll:true})
  }

  return <div ref={content} onClick={jump} className={css.navigation}>
    {jumped && <aside className={css.return}>
      <ActionControl type="button" onClick={returnToSource}>보던 해설로 돌아가기</ActionControl>
    </aside>}
    {destinations.length>0 && <nav className={css.links} aria-label="해설 바로가기">
      {destinations.map(({key,label})=><ActionControl key={key} type="button" data-commentary-jump={key}>{label}</ActionControl>)}
    </nav>}
    {children}
  </div>
}
