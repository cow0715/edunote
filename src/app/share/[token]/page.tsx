import { AlertMessage } from '@/components/ui/interaction'
import {JoinRecovery} from '@/components/course/join-recovery'
import {PhoneNotice} from '@/components/course/phone-notice'
import {portalRequest} from '@/lib/portal-request'
import {kakaoLogin,tabPath} from '@/lib/portal-urls'
import { Metadata } from 'next'
import {readNotice} from '@/lib/notice-links'
import { LearningPortal } from '@/components/course/learning-portal'
import { connection } from 'next/server'
import { reportAccess } from '@/app/api/share/[token]/report'
export async function generateMetadata(
  { params }: { params: Promise<{ token: string }> }
): Promise<Metadata> {
  const { token } = await params
  await connection()
  const access=await reportAccess(token,true)
  const data=access.status==='ok'?access.student:null
  return {
    title: data?.name ? `${data.name} · 학부모 리포트` : '학부모 리포트',
  }
}

export default async function SharePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{periodId?:string;login?:string;tab?:string;preview?:string;guardian?:string;notice?:string}> }) {
  const {token}=await params
  await connection()
  const {periodId,login,preview,guardian,notice,tab}=await searchParams
  const canonical=(await portalRequest()).site==='parent'
  const start=canonical?kakaoLogin:'/api/auth/course/login'
  const target=tab==='score'||tab==='analysis'||tab==='attendance'?tabPath('parent',tab):undefined
  const destination=readNotice(notice)
  const suffix=destination?'&notice='+destination.value:target?'&returnTo='+encodeURIComponent(target):''
  const allowOwn=process.env.NODE_ENV==='development'&&preview==='own'
  const access=await reportAccess(token,!allowOwn)
  if(access.status==='expired'||access.status==='not_found')return <JoinRecovery parent reason={access.status==='expired'?'expired':'invalid'}/>
  if(access.status==='auth'&&(login==='phone'||login==='mismatch')){
    const relation=guardian==='father'||guardian==='mother'?'&guardian='+guardian:''
    const retry=start+'?role=parent&connect=1&share='+encodeURIComponent(token)+relation+(login==='mismatch'?'&switch=1':'')+suffix
    return <JoinRecovery parent reason={login} retry={retry}/>
  }
  if(access.status==='auth')return <main className="learner-app mx-auto grid min-h-dvh max-w-[430px] content-center gap-5 px-6 py-8 break-keep">
    <div><p className="text-sm font-semibold text-muted-foreground">에듀노트 · 학부모 리포트</p>
      <h1 className="mt-2 text-2xl font-bold">보호자 확인이 필요해요</h1></div>
    {!guardian&&login!=='choose'&&<a className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--share-blue-solid)] p-4 text-center font-bold text-[var(--share-on-solid)]" href={start+'?role=parent&share='+encodeURIComponent(token)+suffix}>연결된 보호자 계정으로 로그인</a>}
    <PhoneNotice parent/>
    {login==='choose'&&<div className="grid gap-3 text-sm"><p>카카오 번호로 자동 연결할 수 없어요. 본인에게 해당하는 보호자를 선택하고 명부 번호와 일치하는 카카오계정으로 로그인해 주세요.</p>
      {['mother','father'].map(r=><a key={r} className="flex min-h-14 items-center justify-center rounded-2xl bg-[var(--share-card)] p-3 text-center font-bold text-[var(--share-blue-deep)]" href={start+'?role=parent&share='+encodeURIComponent(token)+'&guardian='+r+suffix}>{r==='mother'?'어머니':'아버지'} 번호로 확인</a>)}</div>}
    {login&&login!=='choose'&&<AlertMessage className="rounded-xl bg-secondary p-3 text-sm">{login==='connect'?'현재 명부와 연결된 계정이 없어요. 보호자 계정을 연결해 주세요.':'인증을 마치지 못했어요. 다시 시도해 주세요.'}</AlertMessage>}
    {login!=='choose'&&<a className={'flex min-h-14 items-center justify-center rounded-2xl p-4 text-center font-bold '+(guardian?'bg-[var(--share-blue-solid)] text-[var(--share-on-solid)]':'bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]')} href={start+'?role=parent&connect=1&share='+encodeURIComponent(token)+(['father','mother'].includes(guardian??'')?'&guardian='+guardian:'')+(login?'&switch=1':'')+suffix}>보호자 계정 처음 연결 · 다시 연결</a>}
    <p className="text-center text-xs leading-5 text-muted-foreground">이 브라우저에서 30일간 인증이 유지돼요.<br/>개인 기기에서만 인증해 주세요.</p>
  </main>
  const id=access.status==='ok'?access.student.id:null
  return <LearningPortal cleanUrls={canonical&&!!tab} startTab={tab} notice={destination?.value} token={token} id={id} periodId={periodId} audience="parent"/>
}
