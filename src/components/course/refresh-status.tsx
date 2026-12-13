'use client'
import { usePanelRefresh } from './course-panel'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

export function RefreshStatus() {
  const refresh=usePanelRefresh()
  const router=useRouter()
  const [pending,start]=useTransition()
  return <Button type="button" variant="outline" size="sm" disabled={pending} onClick={()=>start(()=>refresh ? refresh() : router.refresh())}>
    {pending?'조회 중…':'현황 새로고침'}
  </Button>
}
