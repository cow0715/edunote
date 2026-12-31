'use client'
import { ActionControl } from '@/components/ui/interaction'

import { useEffect, useState } from 'react'
import { AdminMenu, currentSection } from './admin-menu'
import { usePathname, useRouter } from 'next/navigation'
import { GraduationCap, LogOut, Menu, X } from 'lucide-react'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetClose, SheetTrigger } from '@/components/ui/sheet'
import { createClient } from '@/lib/supabase/client'
import { MobileQuestions } from '@/app/(admin)/question-center/badge'
import { ThemeToggle } from './theme-toggle'

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    const main = document.getElementById('admin-content')
    if (main) main.style.overflow = open ? 'hidden' : ''
    return () => {
      if (main) main.style.overflow = ''
    }
  }, [open])

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    toast.success('로그아웃되었습니다')
    router.push('/login')
    router.refresh()
  }

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <header className="flex h-14 shrink-0 items-center justify-between border-b bg-card px-3 md:hidden">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-primary" />
          <span className="text-sm font-semibold text-foreground">EduNote</span>
        </div>
        <div className="flex items-center gap-1">
          {pathname!=='/question-center'&&<MobileQuestions/>}
          <ThemeToggle compact />
          <SheetTrigger asChild>
            <ActionControl treatment="icon" type="button" aria-label="메뉴 열기" className="flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-muted">
              <Menu className="h-5 w-5" />
            </ActionControl>
          </SheetTrigger>
        </div>
      </header>

      <SheetContent side="left" showCloseButton={false} className="flex w-[min(90vw,320px)] flex-col gap-0 bg-card p-0 pb-[env(safe-area-inset-bottom)] shadow-none">
          <SheetTitle className="sr-only">메뉴</SheetTitle>
          <SheetDescription className="sr-only">현재 위치는 {currentSection(pathname)}입니다. 이동할 관리 화면을 선택하세요.</SheetDescription>
          <div className="flex items-center gap-2 pl-5 pr-3 py-2">
            <GraduationCap className="h-6 w-6 text-primary" />
            <span className="text-lg font-bold tracking-tight text-foreground">EduNote</span>
            <SheetClose aria-label="메뉴 닫기" className="ml-auto grid size-11 place-items-center rounded-xl text-muted-foreground hover:bg-muted focus-visible:ring-2"><X aria-hidden className="size-5"/></SheetClose>
          </div>

          <AdminMenu pathname={pathname} onNavigate={()=>setOpen(false)}/>

          <div className="border-t p-3">
            <Button
              variant="ghost"
              className="min-h-12 w-full justify-start gap-3 text-muted-foreground"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
              로그아웃
            </Button>
          </div>
        </SheetContent>
    </Sheet>
  )
}
