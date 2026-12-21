'use client'
import { usePanelRefresh } from './course-panel'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function RefreshStatus() {
  const refresh=usePanelRefresh()
  const router=useRouter()
  const [pending,start]=useTransition()
  return <Button type="button" variant="ghost" size="sm" className="min-h-11 min-w-11 text-muted-foreground" disabled={pending} onClick={()=>start(()=>refresh ? refresh() : router.refresh())}>
    <RefreshCw className={pending?'motion-safe:animate-spin':''} aria-hidden/><span className="max-sm:sr-only">{pending?'조회 중…':'현황 새로고침'}</span>
  </Button>
}
