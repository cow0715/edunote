'use client'

import { useEffect, useState } from 'react'
import {QuestionBadge} from '@/app/(admin)/question-center/badge'
import { NavGroup } from './nav-group'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  Bell,
  MessageCircleQuestion,
  MessageSquare,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  FileSearch,
  GraduationCap,
  LibraryBig,
  LogOut,
  Menu,
  ScanText,
  Send,
  Globe,
  Tag,
  TrendingUp,
  Users,
  UserRoundCog,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'
import { ThemeToggle } from './theme-toggle'

const navSections = [
  {
    title: '수업 운영',
    items: [
      { href: '/dashboard', label: '수업 목록', icon: BookOpen },
      { href: '/clinic', label: '클리닉 관리', icon: CalendarCheck },
      { href: '/students', label: '학생 관리', icon: Users },
      { href: '/assistants', label: '조교 관리', icon: UserRoundCog },
      { href: '/question-center', label: '질문 관리', icon: MessageCircleQuestion },
      { href: '/messages', label: '메시지', icon: MessageSquare },
      { href: '/notifications', label: '알림 관리', icon: Bell },
      { href: '/analysis', label: '학생 현황', icon: TrendingUp },
      { href: '/mock-exams', label: '모의고사 성적표', icon: ClipboardCheck },
      { href: '/report-dispatch', label: '성적표 발송', icon: Send },
    ],
  },
  {
    title: '문항 / 자료',
    items: [
      { href: '/exam-bank', label: '문제은행', icon: LibraryBig },
      { href: '/concept-tags', label: '문제 유형', icon: Tag },
      { href: '/text-compare', label: '시험 변형 분석', icon: FileSearch },
      { href: '/pdf-extract', label: 'PDF 텍스트 추출', icon: ScanText },
    ],
  },
  {
    title: '운영 관리',
    items: [
      { href: '/homepage', label: '홈페이지 관리', icon: Globe },
      { href: '/settings/costs', label: '비용 관리', icon: TrendingUp },
    ],
  },
]

const navItems = navSections.flatMap((section) => section.items)

export function MobileNav() {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const router = useRouter()

  useEffect(() => {
    const main = document.querySelector('main')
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

  const currentLabel = navItems.find(
    (item) => pathname === item.href || pathname.startsWith(item.href + '/')
  )?.label ?? 'EduNote'

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between border-b bg-white px-4 md:hidden">
        <div className="flex items-center gap-2">
          <GraduationCap className="h-5 w-5 text-primary" />
          <span className="text-sm font-semibold text-gray-900">{currentLabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
        <button
          type="button"
          aria-label="메뉴 열기"
          onClick={() => setOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-md text-gray-600 hover:bg-gray-100"
        >
          <Menu className="h-5 w-5" />
        </button>
        </div>
      </header>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="flex w-56 flex-col p-0">
          <SheetTitle className="sr-only">메뉴</SheetTitle>
          <SheetDescription className="sr-only">이동할 관리 화면을 선택하세요.</SheetDescription>
          <div className="flex items-center gap-2 border-b px-4 py-5">
            <GraduationCap className="h-6 w-6 text-primary" />
            <span className="font-semibold text-gray-900">EduNote</span>
          </div>

          <nav className="flex-1 space-y-5 overflow-y-auto p-3">
            {navSections.map((section) => (
              <NavGroup key={section.title} section={section} pathname={pathname}>
                {section.items.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setOpen(false)}
                    className={cn(
                      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors',
                      pathname === href || pathname.startsWith(href + '/')
                        ? 'bg-primary/10 text-primary'
                        : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}{href==='/question-center'&&<QuestionBadge/>}
                  </Link>
                ))}
              </NavGroup>
            ))}
          </nav>

          <div className="border-t p-3">
                <Button
              variant="ghost"
              className="w-full justify-start gap-3 text-gray-600"
              onClick={handleLogout}
            >
              <LogOut className="h-4 w-4" />
              로그아웃
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  )
}
