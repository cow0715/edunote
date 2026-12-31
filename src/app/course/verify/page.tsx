import { contactTransition } from '@/lib/services/course-identity'
import {courseSmsEnabled} from '@/lib/course-channel-policy'
import {allowedCourseRecipient} from '@/lib/course-delivery-guard'
import {portalRequest} from '@/lib/portal-request'
import {reportChoice} from '@/lib/portal-urls'
import {withNotice,readNotice} from '@/lib/notice-links'
import {cookies} from 'next/headers'
import {redirect} from 'next/navigation'
import {courseToken,hashToken,sessionCookie,cookieOptions} from '@/lib/course-access'
import {parentCookie,parentLifetime} from '@/lib/parent-session'
import {newOtp,otpDigest,smsReleased} from '@/lib/course-otp'
import {createServiceClient} from '@/lib/supabase/service'
import {sendMessages} from '@/lib/solapi'
import {VerifyForm} from './verify-form'

async function context(){
  const jar=await cookies()
  const token=jar.get('course_verify')?.value
  const session=jar.get(sessionCookie)?.value
  if(!token)return null
  return {p_token:hashToken(token),p_session:session?hashToken(session):null}
}

async function submit(destination:string,_:string,f:FormData){
  'use server'
  const ctx=courseSmsEnabled()?await context():null
  if(!ctx)return '요청이 만료됐어요. 처음 받은 링크를 다시 열어 주세요.'
  const db=createServiceClient()
  if(f.get('op')==='send'){
    if(!smsReleased())return '문자 발송 준비 중입니다. 담당 강사에게 문의해 주세요.'
    const code=newOtp()
    const res=await contactTransition(db,{...ctx,p_op:'send',p_code:otpDigest(ctx.p_token,code)})
    if(res.data?.status==='limited')return '재요청은 60초 간격으로 시간당 5회까지 가능해요.'
    if(res.error||res.data?.status!=='ready')return '요청할 수 없어요. 처음 받은 링크를 다시 열어 주세요.'
    const [receipt]=allowedCourseRecipient(res.data.to)?await sendMessages([{studentId:'',studentName:'',recipientLabel:'인증',phone:res.data.to,
      message:'[에듀노트] 인증번호 '+code+' (5분 유효) 타인에게 알려주지 마세요.'}]):[]
    if(!receipt?.success){
      await db.from('course_contact_challenge').update({code_hash:null}).eq('token_hash',ctx.p_token).eq('code_hash',otpDigest(ctx.p_token,code))
      return '문자 요청에 실패했어요. 번호를 확인해 주세요.'
    }
    return 'sent'
  }
  const code=String(f.get('code')??'').trim()
  if(!/^\d{6}$/.test(code))return '인증번호 6자리를 확인해 주세요.'
  const guardian=courseToken()
  const {data,error}=await contactTransition(db,{...ctx,p_op:'verify',p_code:otpDigest(ctx.p_token,code),p_guardian:hashToken(guardian)})
  if(data?.status==='wrong')return data.left?'인증번호가 달라요. '+data.left+'회 남았습니다.':'입력 횟수를 초과했어요. 처음 받은 링크를 다시 열어 주세요.'
  if(error||data?.status!=='linked')return '인증이 만료됐거나 정보가 변경됐어요. 처음 받은 링크를 다시 열어 주세요.'
  const jar=await cookies()
  jar.delete('course_verify')
  if(data.relation==='student')redirect(withNotice((await portalRequest()).site==='student'?'/':'/course',destination))
  jar.set(parentCookie,guardian,{...cookieOptions,maxAge:parentLifetime})
  if((await portalRequest()).site==='parent'){
    jar.set(reportChoice,data.share,{...cookieOptions,maxAge:parentLifetime})
    redirect(withNotice('/',destination))
  }
  redirect(withNotice('/share/'+data.share,destination))
}

export default async function VerifyPage({searchParams}:{searchParams:Promise<{notice?:string}>}){
  if(!courseSmsEnabled())return <main className="learner-app mx-auto max-w-[430px] px-5 py-12">처음 받은 가입 링크를 다시 열고 카카오계정 전화번호 제공에 동의해 주세요. 번호가 다르면 담당 선생님께 문의해 주세요.</main>
  const destination=readNotice((await searchParams).notice)?.value??''
  const ctx=courseSmsEnabled()?await context():null
  const result=ctx?await contactTransition(createServiceClient(),{...ctx,p_op:'info'}):null
  const info=result?.data
  return <main className="learner-app mx-auto grid max-w-[430px] gap-6 px-5 py-12">
    <header className="grid gap-3">
      <p className="text-sm font-semibold text-primary">에듀노트 · 계정 연결</p>
      <h1 className="text-2xl font-bold tracking-tight">휴대폰 번호를 확인해 주세요</h1>
    </header>
    {info?.status==='ok'?<>
      <section className="learner-surface grid gap-4">
        <p>학원에 등록된 {info.relation==='student'?'학생':info.relation==='mother'?'어머니':'아버지'} 번호로 인증번호를 보내드려요.</p>
        <p className="rounded-xl bg-muted p-4 text-center text-xl font-semibold tabular-nums" aria-label={'등록 번호 끝자리 '+info.tail}>***-****-{info.tail}</p>
      </section>
      <VerifyForm action={submit.bind(null,destination)} enabled={smsReleased()}/>
      <details className="text-sm text-muted-foreground">
        <summary className="cursor-pointer py-3">등록된 번호가 다른가요?</summary>
        <p>인증을 중단하고 담당 강사에게 번호 변경을 요청해 주세요. 변경 후 새 가입 링크를 받아 다시 시작해 주세요.</p>
      </details>
    </>:<p>요청이 만료됐어요. 처음 받은 가입 링크를 다시 열어 주세요.</p>}
  </main>
}
