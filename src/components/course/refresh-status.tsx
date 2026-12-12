'use client'
import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'

export function RefreshStatus() {
  const router=useRouter()
  const [pending,start]=useTransition()
  return <Button type="button" variant="outline" size="sm" disabled={pending} onClick={()=>start(()=>router.refresh())}>
    {pending?'조회 중…':'현황 새로고침'}
  </Button>
}
