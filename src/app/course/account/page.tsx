import { ActionControl } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import {redirect} from 'next/navigation'
import {createClient} from '@/lib/supabase/server'
import {staffClasses} from '@/lib/course-access'
import { ArrowLeft, ChevronRight, RefreshCw } from 'lucide-react'
import Link from 'next/link'
import { AccountShell, KakaoLogin, quietLogout } from '@/components/course/account-shell'
import { ActionForm } from '@/components/course/action-form'
import { StudentInstall, StudentInstallButton } from '@/components/course/student-install'
import { courseIdentity } from '@/lib/course-access'
import { portalRequest } from '@/lib/portal-request'

export default async function CourseAccount({searchParams}:{searchParams:Promise<{role?:string;changed?:string}>}) {
  const [{site}, query, account] = await Promise.all([portalRequest(), searchParams, courseIdentity()])
  const assistant = site === 'admin' || (!site && query.role === 'assistant')
  if(assistant){
    const client=await createClient()
    const {data:{user}}=await client.auth.getUser()
    if(!user)redirect('/login')
    if(!user.app_metadata?.assistant)redirect('/dashboard')
    const {classes}=await staffClasses(true)
    async function logout(){
      'use server'
      await (await createClient()).auth.signOut({scope:'local'})
      redirect('/login')
    }
    async function password(form:FormData){
      'use server'
      const db=await createClient()
      const {data:{user}}=await db.auth.getUser()
      if(!user?.app_metadata?.assistant)redirect('/login')
      const password=String(form.get('password')??'')
      const ok=password.length>=12&&password.length<=128&&password===form.get('confirm')&&!(await db.auth.updateUser({password})).error
      redirect('/course/account?role=assistant&changed='+(ok?'yes':'no'))
    }
    return <AccountShell staff title="조교 계정" description={user.email}>
      {classes.length?<Link href="/course/manage?role=assistant" className="font-semibold">담당 반으로</Link>:<p>담당 반이 없습니다. 강사에게 배정을 요청해 주세요.</p>}
      <form action={password} className="grid gap-3">
        <label>새 비밀번호 (12자 이상)<FieldInput type="password" name="password" required minLength={12} maxLength={128} autoComplete="new-password" className="w-full rounded-xl border p-3"/></label>
        <label>새 비밀번호 확인<FieldInput type="password" name="confirm" required minLength={12} maxLength={128} autoComplete="new-password" className="w-full rounded-xl border p-3"/></label>
        <ActionControl treatment="primary" className="min-h-11 rounded-xl bg-primary text-primary-foreground">비밀번호 변경</ActionControl>
        {query.changed&&<p role="status">{query.changed==='yes'?'비밀번호를 변경했어요.':'두 비밀번호와 길이를 확인하고 다시 시도해 주세요.'}</p>}
      </form>
      <form action={logout}><ActionControl className="min-h-11">로그아웃</ActionControl></form>
    </AccountShell>
  }
  const home = site === 'student' ? '/' : '/course'
  if (!account) return (
    <AccountShell title="내 수업 로그인" description="수업에 연결한 카카오계정으로 로그인해 주세요.">
      <KakaoLogin site={site}/>
    </AccountShell>
  )
  return (
    <AccountShell title="내 계정">
      <Link className="flex min-h-11 w-fit items-center gap-1 text-sm font-semibold hover:underline" href={home}>
        <ArrowLeft aria-hidden size={16}/>내 수업으로
      </Link>
      <section aria-label="로그인 상태" className="flex items-center gap-3 px-1 py-2">
        <span className="size-2 shrink-0 rounded-full bg-primary" aria-hidden/>
        <span className="font-semibold">카카오계정으로 로그인 중</span>
      </section>
      <div className="divide-y rounded-panel bg-card px-5 py-2">
        <h2 className="py-3 text-lg font-bold">앱 및 로그인 설정</h2>
        {!assistant && <div className="py-1 [@media(display-mode:standalone)]:hidden">
          <StudentInstall studentKey="account" manual/><StudentInstallButton/>
        </div>}
        <KakaoLogin site={site} switching>
          <RefreshCw aria-hidden size={18}/>다른 카카오계정으로 전환
          <ChevronRight aria-hidden className="ml-auto size-4"/>
        </KakaoLogin>
      </div>
      <div className={'border-t '+quietLogout}><ActionForm fields={{op:'logout'}} label="로그아웃"/></div>
    </AccountShell>
  )
}
