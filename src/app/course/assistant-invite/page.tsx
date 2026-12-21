import type { Metadata } from 'next'
import Link from 'next/link'
import { AccountShell } from '@/components/course/account-shell'
import { portalRequest } from '@/lib/portal-request'
import { kakaoLogin } from '@/lib/portal-urls'

export const metadata:Metadata={title:'조교 초대 · 추지혜영어',referrer:'no-referrer',robots:{index:false,follow:false}}

export default async function AssistantInvite({searchParams}:{
  searchParams:Promise<{link?:string;result?:string}>
}) {
  const {link,result}=await searchParams
  const {site}=await portalRequest()
  const valid=(!site||site==='admin')&&typeof link==='string'&&/^[a-zA-Z0-9_-]{32}$/.test(link)
  if(!valid) {
    const message=result==='mismatch'?'등록된 번호와 카카오계정 번호가 달라요. 초대를 받은 번호의 계정으로 알림톡 링크를 다시 열어 주세요.':
      result==='phone'?'휴대폰 번호 확인이 필요해요. 초대 알림톡을 다시 열고 전화번호 제공에 동의해 주세요.':
      result==='retry'?'연결을 완료하지 못했어요. 잠시 후 초대 알림톡에서 다시 열어 주세요.':
      result==='duplicate'?'이 계정은 이미 해당 반에 연결되어 있어요. 기존 카카오계정으로 로그인해 주세요.':
      '이미 사용했거나 만료된 링크예요. 가장 최근 알림톡을 열거나 담당 강사에게 재발송을 요청해 주세요.'
    return <AccountShell title="조교 초대 확인" description={message}>
      <Link className="inline-flex min-h-12 items-center justify-center rounded-xl border font-semibold" href="/course/account?role=assistant">내 계정으로</Link>
    </AccountShell>
  }
  return <AccountShell title="담당 반 연결" description="초대를 받은 휴대폰 번호의 카카오계정으로 로그인해 주세요.">
    <p className="rounded-xl bg-muted p-4 leading-6">전화번호 제공에 동의하면 강사가 등록한 번호와 대조해 해당 반의 조교로 연결해요. 링크는 발송 후 24시간 동안 한 번만 사용할 수 있어요.</p>
    <form action={site?kakaoLogin:'/api/auth/course/login'}>
      <input type="hidden" name="role" value="assistant"/>
      <input type="hidden" name="assistantInvite" value={link}/>
      <button type="submit" className="min-h-13 w-full rounded-2xl bg-[#fee500] px-4 font-semibold text-black hover:bg-[#f5dc00]">카카오로 담당 반 연결하기</button>
    </form>
  </AccountShell>
}
