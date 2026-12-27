import { ChevronRight, GraduationCap } from 'lucide-react'
import Link from 'next/link'
import {AccountShell, KakaoLogin} from '@/components/course/account-shell'
import {JoinRecovery} from '@/components/course/join-recovery'
import {LearningPortal} from '@/components/course/learning-portal'
import {hashToken} from '@/lib/course-access'
import {readNotice} from '@/lib/notice-links'
import {parentCookie} from '@/lib/parent-session'
import {allowedReturn,kakaoLogin} from '@/lib/portal-urls'
import {createServiceClient} from '@/lib/supabase/service'
import {cookies} from 'next/headers'

type Query = {tab?:string; periodId?:string; notice?:string; child?:string; login?:string; returnTo?:string}
type Child = {student_id:string; name:string; report_token:string}

export async function DirectParent({query}: {query:Query}) {
  const notice = readNotice(query.notice)?.value
  const suffix = notice ? '&notice='+encodeURIComponent(notice) : ''
  if (query.login === 'connect' || query.login === 'phone' || query.login === 'mismatch') {
    const params = new URLSearchParams({connect:'1'})
    const back=allowedReturn('parent',query.returnTo)
    if(back)params.set('returnTo',back)
    if(notice)params.set('notice',notice)
    if(query.login==='mismatch')params.set('switch','1')
    const retry = kakaoLogin+'?'+params
    return <JoinRecovery parent reason={query.login} retry={retry}/>
  }

  const cookie = (await cookies()).get(parentCookie)?.value
  let children: Child[] = []
  if (cookie) {
    const db = createServiceClient()
    const {data:session,error} = await db.from('course_guardian_session').select('kakao_id')
      .eq('token_hash',hashToken(cookie)).gt('expires_at',new Date().toISOString()).maybeSingle()
    if (error) throw error
    if (session) {
      const linked = await db.rpc('portal_guardian_children',{p_kakao:session.kakao_id})
      if (linked.error) throw linked.error
      children = linked.data ?? []
    }
  }
  if (!children.length) {
    return <AccountShell title="학부모 리포트 로그인" description="보호자 본인의 카카오계정으로 로그인해 주세요.">
      {query.login==='retry'&&<p role="status">로그인을 완료하지 못했어요. 다시 시도해 주세요.</p>}
      <KakaoLogin site="parent" notice={notice}/>
    </AccountShell>
  }
  const selected = query.child ? children.find(child=>child.student_id===query.child) : children.length===1 ? children[0] : undefined
  if (!selected) return <AccountShell title="자녀 선택" description="확인할 자녀의 리포트를 선택해 주세요.">
    {children.map(child=><Link key={child.student_id} href={'/?child='+child.student_id+suffix}
      className="flex min-h-16 items-center gap-3 rounded-2xl bg-[var(--share-box)] px-4 py-3 text-base font-semibold hover:bg-[var(--share-blue-bg)]">
      <GraduationCap className="size-5 shrink-0 text-[var(--share-blue-deep)]" aria-hidden/>
      {child.name}
      <ChevronRight className="ml-auto size-5 shrink-0 text-[var(--share-muted)]" aria-hidden/>
    </Link>)}
  </AccountShell>
  return <>
    <LearningPortal switchChild={children.length>1 ? <Link href="/" className="flex min-h-12 items-center text-sm font-semibold text-[var(--share-blue-deep)]">자녀 바꾸기</Link> : null} key={selected.student_id} cleanUrls
      startTab={query.tab} notice={notice} id={selected.student_id} token={selected.report_token}
      audience="parent" periodId={query.periodId}/>
  </>
}
