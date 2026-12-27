import {directPortalEnabled} from '@/lib/direct-portal'
import {DirectParent} from './direct-parent'
import {cookies} from 'next/headers'
import {reportChoice} from '@/lib/portal-urls'
import {parentCookie} from '@/lib/parent-session'
import {portalRequest} from '@/lib/portal-request'
import SharePage from './[token]/page'

export default async function ParentEntry({searchParams}:{searchParams:Promise<{tab?:string;periodId?:string;notice?:string;child?:string;login?:string}>}) {
  if (directPortalEnabled && (await portalRequest()).site==='parent') return <DirectParent query={await searchParams}/>
  const jar=await cookies()
  const token=jar.get(reportChoice)?.value
  if((await portalRequest()).site==='parent'&&token&&/^[a-f0-9-]{36}$/i.test(token)&&jar.has(parentCookie)){
    return <SharePage params={Promise.resolve({token})} searchParams={searchParams}/>
  }
  return <main className="learner-app mx-auto grid min-h-dvh max-w-[430px] content-center gap-4 break-keep px-6 py-8">
    <p className="text-sm font-semibold text-muted-foreground">에듀노트 · 학부모 리포트</p>
    <h1 className="text-2xl font-bold">자녀의 수업 링크를 열어 주세요</h1>
    <p className="text-sm leading-6">학원에서 받은 카카오톡 안내 메시지의 버튼을 누르면 보호자 인증 후 학습 기록을 볼 수 있어요.</p>
    <p className="text-sm leading-6 text-muted-foreground">메시지를 찾을 수 없다면 학원에 링크를 다시 요청해 주세요.</p>
  </main>
}
