'use client'

import { ThemeToggle } from './theme-toggle'
import { AdminMenu } from './admin-menu'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { GraduationCap, LogOut, Terminal } from 'lucide-react'
import { toast } from '@/components/ui/feedback'
import { Button } from '@/components/ui/button'
import { createClient } from '@/lib/supabase/client'
import { cn } from '@/lib/utils'

const devItems = [
  { href: '/dev', label: '개발자 도구', icon: Terminal },
]

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()

  async function handleLogout() {
    const supabase = createClient()
    await supabase.auth.signOut()
    toast.success('로그아웃되었습니다')
    router.push('/login')
    router.refresh()
  }

  return (
    <aside className="hidden h-dvh w-56 flex-col bg-card md:flex xl:w-64">
      <div className="flex items-center gap-2 px-5 py-5">
        <GraduationCap className="size-7 text-[var(--share-blue-deep)]" />
        <span className="text-xl font-bold tracking-tight text-foreground">EduNote</span>
      </div>

      <AdminMenu key={pathname} pathname={pathname}/>

      <div className="shrink-0 space-y-1 border-t p-3">
        <div className="flex items-center justify-between px-2 text-sm">다크 모드<ThemeToggle /></div>
        {devItems.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className={cn(
              'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
              pathname === href || pathname.startsWith(`${href}/`)
                ? 'bg-[var(--share-blue-bg)] font-bold text-[var(--share-blue-deep)]'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        ))}

        <Button
          variant="ghost"
          className="w-full justify-start gap-3 text-muted-foreground"
          onClick={handleLogout}
        >
          <LogOut className="h-4 w-4" />
          로그아웃
        </Button>
      </div>
    </aside>
  )
}
