import { ArrowLeft, ChevronRight, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { AccountShell, KakaoLogin, quietLogout } from '@/components/course/account-shell'
import { ActionForm } from '@/components/course/action-form'
import { StudentInstall, StudentInstallButton } from '@/components/course/student-install'
import { courseIdentity } from '@/lib/course-access'
import { portalRequest } from '@/lib/portal-request'

export default async function CourseAccount({searchParams}:{searchParams:Promise<{role?:string}>}) {
  const [{site}, query, account] = await Promise.all([portalRequest(), searchParams, courseIdentity()])
  const assistant = site === 'admin' || (!site && query.role === 'assistant')
  const home = assistant ? '/course/manage?role=assistant' : site === 'student' ? '/' : '/course'
  if (!account) return (
    <AccountShell title="내 수업 로그인" description="수업에 연결한 카카오계정으로 로그인해 주세요.">
      <KakaoLogin site={site} assistant={assistant}/>
    </AccountShell>
  )
  return (
    <AccountShell title="내 계정">
      <Link className="flex min-h-11 w-fit items-center gap-1 text-sm font-semibold hover:underline" href={home}>
        <ArrowLeft aria-hidden size={16}/>내 수업으로
      </Link>
      <section aria-label="로그인 상태" className="flex items-center gap-3 rounded-2xl bg-muted/60 p-4">
        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden/>
        <span className="font-semibold">카카오계정으로 로그인 중</span>
      </section>
      <div className="divide-y">
        {!assistant && <div className="py-1 [@media(display-mode:standalone)]:hidden">
          <StudentInstall studentKey="account" manual/><StudentInstallButton/>
        </div>}
        <KakaoLogin site={site} assistant={assistant} switching>
          <RefreshCw aria-hidden size={18}/>다른 카카오계정으로 전환
          <ChevronRight aria-hidden className="ml-auto size-4"/>
        </KakaoLogin>
      </div>
      <div className={'border-t '+quietLogout}><ActionForm fields={{op:'logout'}} label="로그아웃"/></div>
    </AccountShell>
  )
}
