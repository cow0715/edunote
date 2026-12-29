'use client'
import { ActionControl, AlertMessage, NativePanel } from '@/components/ui/interaction'

import Link from 'next/link'
import { CalendarDays, ChevronDown, ChevronRight, CircleUserRound, LogOut, X } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import { ThemeToggle } from '@/components/layout/theme-toggle'

export function PortalProfile({ parent, name, clean, switchChild, onTour, signedIn }: {
  parent: boolean
  name: string
  clean?: boolean
  switchChild?: ReactNode
  onTour?: () => void
  signedIn?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  async function logout() {
    setPending(true)
    setFailed(false)
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' })
      if (!response.ok || !(await response.json()).ok) throw new Error()
      window.location.replace('/')
    } catch {
      setPending(false)
      setFailed(true)
    }
  }
  const row = 'flex min-h-16 w-full items-center justify-between gap-3 text-[16px] font-semibold'
  return <>
    <ActionControl treatment="icon" type="button" aria-label="프로필 및 설정" aria-haspopup="dialog"
      className="grid size-11 place-items-center rounded-full bg-[var(--share-card)] text-[var(--share-body)]"
      onClick={() => dialog.current?.showModal()}><CircleUserRound size={24} aria-hidden /></ActionControl>
    <NativePanel ref={dialog} aria-label="프로필 및 설정" onClick={e => {
      if (e.target === e.currentTarget) e.currentTarget.close()
    }} className="fixed inset-x-0 top-auto bottom-0 mx-auto mb-0 max-h-[85dvh] w-full overflow-y-auto overscroll-contain max-w-[430px] rounded-t-[24px] border-0 bg-[var(--share-card)] p-0 text-[var(--share-ink)] backdrop:bg-black/40">
      <div className="px-5 pt-3 pb-[max(24px,env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between">
          <h2 className="text-[23px] font-bold">프로필 및 설정</h2>
          <ActionControl treatment="icon" className="grid size-11 place-items-center" type="button" aria-label="닫기" onClick={() => dialog.current?.close()}><X size={20}/></ActionControl>
        </div>
        <div className="my-3 flex items-center gap-3 rounded-[20px] bg-[var(--share-box)] p-4">
          <CircleUserRound size={36} aria-hidden className="shrink-0 text-[var(--share-blue-deep)]"/>
          <div className="min-w-0"><b className="block text-lg">{name}</b><span className="text-sm text-[var(--share-muted)]">{parent?'자녀 학습 리포트':'학생 계정'}</span></div>
        </div>
        <div className="divide-y divide-[var(--share-line)]">
          {parent ? <div className={row}><span>내 계정</span><span className="text-[var(--share-muted)]">{name} 보호자</span></div>
            : <Link className={row} href={clean ? '/account' : '/course/account'}>내 계정<ChevronRight size={18} aria-hidden/></Link>}
          {switchChild}
          {!parent && onTour && <ActionControl type="button" className={row} onClick={()=>{dialog.current?.close();onTour()}}>사용 가이드 다시 보기<ChevronRight size={18} aria-hidden/></ActionControl>}
          <div className={row}>다크 모드<ThemeToggle /></div>
          {clean && signedIn && <ActionControl type="button" disabled={pending} onClick={logout} className={row+' text-[var(--share-muted)]'}>
            {pending ? '로그아웃 중…' : '로그아웃'}<LogOut size={17} aria-hidden/>
          </ActionControl>}
        </div>
        {failed && <AlertMessage>로그아웃하지 못했어요. 다시 시도해 주세요.</AlertMessage>}
      </div>
    </NativePanel>
  </>
}

export function PeriodButton({label, open, trigger}: {
  label: string
  open: () => void
  trigger: React.Ref<HTMLButtonElement>
}) {
  return <ActionControl treatment="row" type="button" ref={trigger} aria-label={'기간 선택: '+label} aria-haspopup="dialog" onClick={open}
    className="col-span-full mt-2 flex min-h-11 w-fit max-w-full items-center gap-2 rounded-full bg-[var(--share-card)] px-4 py-2 text-left text-sm font-bold active:opacity-70">
    <CalendarDays size={17} aria-hidden className="shrink-0 text-[var(--share-muted)]"/>
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{label}</span>
    <ChevronDown size={18} aria-hidden className="shrink-0"/>
  </ActionControl>
}
