import { Suspense } from 'react'
import SchoolShare from '@/components/school-share/share-client'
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
  if(access.status==='ok' && access.access.legacy) return {title:access.student.name+' 학습 현황'}
  return {
    title: data?.name ? `${data.name} · 학부모 리포트` : '학부모 리포트',
  }
}

export default async function SharePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{periodId?:string;login?:string;preview?:string;guardian?:string;notice?:string}> }) {
  const {token}=await params
  await connection()
  const {periodId,login,preview,guardian,notice}=await searchParams
  const destination=readNotice(notice)
  const suffix=destination?'&notice='+destination.value:''
  const allowOwn=process.env.NODE_ENV==='development'&&preview==='own'
  const access=await reportAccess(token,!allowOwn)
  if(access.status==='ok' && access.access.legacy) return <Suspense fallback={null}><SchoolShare params={params}/></Suspense>
  if(access.status==='auth')return <main className="mx-auto grid min-h-dvh max-w-[430px] content-center gap-5 px-6 py-8 break-keep">
    <div><p className="text-sm font-semibold text-muted-foreground">에듀노트 · 학부모 리포트</p>
      <h1 className="mt-2 text-2xl font-bold">보호자 확인이 필요해요</h1></div>
    <p className="text-sm leading-6">학원에 등록한 보호자 번호와 카카오계정의 전화번호를 확인해요.</p>
    {login==='choose'&&<div className="grid gap-3 text-sm"><p>카카오 번호가 명부와 달라요. 본인에게 해당하는 보호자를 선택하고 카카오 로그인 후 등록된 번호로 문자 인증해 주세요.</p>
      {['mother','father'].map(r=><a key={r} className="rounded-xl border p-3 text-center font-bold" href={'/api/auth/course/login?role=parent&share='+encodeURIComponent(token)+'&guardian='+r+suffix}>{r==='mother'?'어머니':'아버지'} 번호로 확인</a>)}</div>}
    {login&&login!=='choose'&&<p role="alert" className="rounded-xl bg-secondary p-3 text-sm">{login==='mismatch'?'등록된 보호자 번호와 일치하지 않아요. 학원에 등록 번호를 확인해 주세요.':login==='phone'?'카카오계정의 전화번호 제공에 동의해 주세요.':'인증을 마치지 못했어요. 다시 시도해 주세요.'}</p>}
    {login!=='choose'&&<a className="rounded-xl bg-primary p-4 text-center font-bold text-primary-foreground" href={'/api/auth/course/login?role=parent&share='+encodeURIComponent(token)+(['father','mother'].includes(guardian??'')?'&guardian='+guardian:'')+(login?'&switch=1':'')+suffix}>카카오로 보호자 인증</a>}
    <p className="text-center text-xs leading-5 text-muted-foreground">이 브라우저에서 30일간 인증이 유지돼요.<br/>개인 기기에서만 인증해 주세요.</p>
  </main>
  const id=access.status==='ok'?access.student.id:null
  return <LearningPortal notice={destination?.value} token={token} id={id} periodId={periodId} audience="parent"/>
}
