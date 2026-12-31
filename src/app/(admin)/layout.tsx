import './workspace.css'
import { QuestionSummaryProvider } from './question-center/badge'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getTeacherAccess } from '@/lib/api'
import { Sidebar } from '@/components/layout/sidebar'
import { MobileNav } from '@/components/layout/mobile-nav'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const teacher = await getTeacherAccess(supabase, user.id)

  if (!teacher || teacher.approval_status !== 'approved') {
    const isBlocked = teacher?.approval_status === 'blocked'

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-md rounded-panel bg-card p-8 text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-muted text-xl font-bold text-foreground">
            EN
          </div>
          <h1 className="text-page font-bold text-foreground">
            {isBlocked ? '사용이 제한된 계정입니다' : '관리자 승인 대기 중입니다'}
          </h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {isBlocked
              ? '이 계정은 현재 EduNote 사용 권한이 없습니다. 관리자에게 문의해 주세요.'
              : '가입 신청은 완료되었습니다. 관리자가 계정을 승인하면 서비스를 사용할 수 있습니다.'}
          </p>
          <p className="mt-6 text-xs text-muted-foreground">{user.email}</p>
        </div>
      </div>
    )
  }

  return (
    <QuestionSummaryProvider owner={teacher.id}>
      <div className="admin-workspace flex h-dvh flex-col bg-background print:block print:h-auto print:bg-white md:flex-row">
        <a href="#admin-content" className="sr-only focus-visible:not-sr-only focus-visible:fixed focus-visible:top-2 focus-visible:left-2 focus-visible:z-50 focus-visible:rounded-xl focus-visible:bg-background focus-visible:p-3 focus-visible:ring-2">본문 바로가기</a>
        <div className="shrink-0 print:hidden">
          <Sidebar />
          <MobileNav />
        </div>
        <main data-tour-reader={user.id} id="admin-content" tabIndex={-1} className="min-h-0 min-w-0 flex-1 overflow-auto print:block print:overflow-visible">
          <div className="min-w-0 p-4 pb-[max(2rem,env(safe-area-inset-bottom))] print:p-0 md:p-6 md:pb-24 xl:px-8">{children}</div>
        </main>
      </div>
    </QuestionSummaryProvider>
  )
}
