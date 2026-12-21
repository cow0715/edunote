import {directPortalEnabled} from '@/lib/direct-portal'
import { AccountShell, KakaoLogin, quietLogout } from '@/components/course/account-shell'
import { ChevronRight } from 'lucide-react'
import {cookies} from 'next/headers'
import {JoinRecovery} from '@/components/course/join-recovery'
import {portalRequest} from '@/lib/portal-request'
import {allowedReturn,kakaoLogin,siteOrigin,tabPath} from '@/lib/portal-urls'
import {readNotice} from '@/lib/notice-links'
import { StudentInstall } from '@/components/course/student-install'
import { hashToken } from '@/lib/course-access'
import type { Metadata,Viewport } from 'next'

export const metadata:Metadata={
  title:'내 수업 · 에듀노트',
  manifest:'/course/student.webmanifest',
  appleWebApp:{capable:true,title:'내 수업',statusBarStyle:'default'},
  icons:{apple:'/course/student-180.png',icon:'/course/student-192.png'},
}
export const viewport:Viewport={themeColor:'#1B64DA'}

import { LearningPortal } from '@/components/course/learning-portal'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { activeClasses, courseIdentity } from '@/lib/course-access'
import { createServiceClient } from '@/lib/supabase/service'
import { ActionForm } from '@/components/course/action-form'

export default async function CourseLogin({searchParams}:{searchParams:Promise<{returnTo?:string;tab?:string;login?:string;connect?:string;role?:string;periodId?:string;notice?:string}>}){
  const query=await searchParams
  const {site,origin}=await portalRequest()
  const start=site?kakaoLogin:'/api/auth/course/login'
  const admin=siteOrigin('admin',origin)??''
  const tab=query.tab
  const back=allowedReturn(site,query.returnTo)??(site==='student'&&(tab==='score'||tab==='lessons'||tab==='analysis'||tab==='wrongnote'||tab==='vocab'||tab==='attendance')?tabPath('student',tab):undefined)
  const destination=readNotice(query.notice)
  const account=await courseIdentity()
  const scopeError = query.login === 'scope'
  const needsPhone = query.login === 'phone'
  if(query.login==='connect'&&directPortalEnabled&&site==='student'){
    const params=new URLSearchParams({connect:'1'})
    if(back)params.set('returnTo',back)
    if(destination)params.set('notice',destination.value)
    return <JoinRecovery reason="connect" retry={start+'?'+params}/>
  }
  if(query.login==='expired')return <JoinRecovery reason="expired"/>
  if(query.login==='invite')return <JoinRecovery reason="invalid"/>
  if(needsPhone||query.login==='mismatch'){
    const retry=(await cookies()).get('course_join_retry')?.value
    const url=directPortalEnabled&&site==='student'
      ? start+'?connect=1'+(needsPhone?'':'&switch=1')+(destination?'&notice='+encodeURIComponent(destination.value):'')
      : retry?start+'?retryJoin=1&reviewed=1'+(needsPhone?'':'&switch=1')+(destination?'&notice='+encodeURIComponent(destination.value):''):undefined
    return <JoinRecovery reason={needsPhone?'phone':'mismatch'} retry={url}/>
  }
  const assistant = site === 'admin' || (!site && query.role === 'assistant')
  if(account&&!(assistant&&query.connect)&&!needsPhone&&!scopeError){
    if(site==='admin')redirect('/course/manage?role=assistant')
    const db=createServiceClient()
    // The dev and production databases receive the migration separately.
    const member = await db.from('course_membership').select('*')
      .eq('kakao_id',account).not('student_id','is',null).maybeSingle()
    if (member.error) throw member.error
    const id = member.data?.student_id

    if(id&&!needsPhone){
      const [classes,{data,error}]=await Promise.all([
        activeClasses(id),
        db.from('student').select('share_token').eq('id',id).single(),
      ])
      if(error)throw error
      if(classes.length&&destination){
        const {kind,target}=destination
        if(kind==='answer')redirect('/course/questions'+(target?'?question='+target:''))
        if(kind==='mock'||kind==='vocab'){
          const vocab=kind==='vocab'
          if(vocab&&target){
            const available=await db.from('vocab_test').select('id,week!inner(class_id)').eq('id',target).eq('is_active',true).in('week.class_id',classes).maybeSingle()
            if(available.data)redirect('/course/task/vocab/'+target)
          }
          const table=vocab?'course_vocab_check':'course_attempt'
          const column=vocab?'test_id':'exam_id'
          const source=vocab?'vocab_test':'course_exam'
          let request=db.from(table).select(column+','+source+'!inner(week!inner(class_id,start_date))')
            .eq('student_id',id).in(source+'.week.class_id',classes)
          request=request.lte(source+'.week.start_date',new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date()))
          if(vocab)request=request.eq('vocab_test.is_active',true)
          if(target)request=request.eq(column,target)
          const records=await request
          if(records.error)throw records.error
          const rows=records.data as unknown as Record<string,string|{week:{start_date:string}}>[]
          const date=(r:typeof rows[number])=>(r[source] as {week:{start_date:string}}).week.start_date
          const match=rows.sort((a,b)=>date(b).localeCompare(date(a)))[0]
          if(match)redirect('/course/task/'+(vocab?'vocab':'omr')+'/'+match[column])
        }
      }
      if(classes.length)return <>
        <StudentInstall studentKey={hashToken('install:'+id).slice(0,20)}/>
        <LearningPortal cleanUrls={site==='student'} startTab={tab} notice={destination?.value} id={id} token={data.share_token} audience="student" periodId={query.periodId}/>
      </>
    }
    const {data,error}=await db.from('course_membership').select('id').eq('kakao_id',account).not('class_id','is',null).limit(1)
    if(error)throw error
    if(site!=='student'&&data?.length&&!needsPhone)redirect('/course/manage?role=assistant')
  }
  if(account&&assistant&&query.connect&&!scopeError)return (
    <AccountShell title="담당 반 연결" description="강사가 보낸 가장 최근 조교 초대 알림톡에서 ‘담당 반 연결하기’를 눌러 주세요. 다른 반을 추가할 때도 해당 반의 초대가 필요해요.">
      <Link className="flex min-h-12 items-center justify-center rounded-xl border font-semibold" href="/course/account?role=assistant">내 계정으로</Link>
      <div className={quietLogout}><ActionForm fields={{op:'logout'}} label="로그아웃"/></div>
    </AccountShell>
  )
  if(account&&!assistant&&!scopeError&&!(directPortalEnabled&&site==='student'))return (
    <AccountShell title="연결된 수업이 없어요" description="처음 가입하신다면 알림톡에서 개인 가입 링크를 열어 주세요. 이미 가입했다면 수업에 연결한 카카오계정을 확인해 주세요.">
      <KakaoLogin site={site} assistant={false} switching>다른 카카오계정으로 전환</KakaoLogin>
      <div className={quietLogout}><ActionForm fields={{op:'logout'}} label="로그아웃"/></div>
    </AccountShell>
  )
  return <AccountShell title="내 수업 로그인"
    description={scopeError?undefined:directPortalEnabled&&site==='student'?'학생 본인의 카카오계정으로 로그인해 주세요.':'수업에 연결한 카카오계정으로 로그인해 주세요.'}>
    {query.login==='retry'&&<p className="rounded-xl bg-muted p-3 leading-5" role="status">카카오 로그인을 완료하지 못했습니다. 다시 시도해 주세요.</p>}
    {scopeError ? <p role="alert">카카오 전화번호 인증을 진행할 수 없습니다. 담당 선생님께 문의해 주세요.</p> : <>
      <KakaoLogin site={site} assistant={assistant} back={back??undefined} notice={destination?.value}/>
      {!site&&<Link className="inline-flex min-h-12 items-center justify-center gap-1 font-medium text-muted-foreground hover:text-foreground" href={admin+'/login'}>강사 로그인<ChevronRight aria-hidden size={15}/></Link>}
    </>}
  </AccountShell>
}
