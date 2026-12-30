import { AlertMessage } from '@/components/ui/interaction'
import {SignupLink} from '@/components/course/signup-progress'
import Link from 'next/link'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { ClassScreen, RegistrationLink } from './class-screen'
import { AttendanceLogin, kakaoButton, KakaoSymbol } from '@/components/course/kakao-button'
import { StudentInstall } from '@/components/course/student-install'
import { hashToken, activeClasses, studentAccount } from '@/lib/course-access'
import { savedArrival } from '@/lib/course-qr-receipt'
import { QrCheck } from './qr-check'
import { kakaoLogin, siteFor } from '@/lib/portal-urls'
import { classSignupDraft, classSignupInfo } from '@/lib/course-class-signup'
import { ClassSignupForm } from './form'

const messages: Record<string, string> = {
  phone: '카카오에서 학생 휴대폰 번호 제공에 동의해 주세요.',
  guardian: '학생 번호와 다른 학부모 번호를 입력해 주세요.',
  guardian_mismatch: '학부모 번호를 확인해 주세요. 번호가 맞다면 담당 선생님께 문의해 주세요.',
  mismatch: '기존 등록 정보와 일치하지 않아요. 담당 선생님께 확인해 주세요.',
  retry: '카카오 연결을 완료하지 못했어요. 다시 시도해 주세요.',
}

export default async function ClassSignupPage({ searchParams }: { searchParams: Promise<{ qr?: string; error?: string; done?: string; register?:string; connect?:string; checked?:string }> }) {
  const host = (await headers()).get('host')
  if (!host || (siteFor('https://' + host) !== 'student' && siteFor('http://' + host) !== 'student')) notFound()
  const query = await searchParams
  // Completion URLs never fall through to a fresh scan, even after logout or QR rotation.
  if (query.done !== undefined || query.checked !== undefined) {
    const qr = query.qr
    const result = typeof qr === 'string' && await savedArrival(qr)
    if (!result || typeof qr !== 'string' || (query.done === undefined && query.checked !== '1')) return expiredResult()
    const student = await studentAccount()
    const info = student && await classSignupInfo(qr)
    if (!student || !info || (query.done !== undefined && query.done !== info.classId)) return expiredResult()
    if (!(await activeClasses(student)).includes(info.classId)) {
      if (query.done !== undefined) return expiredResult()
      return <ClassScreen title={info.name} description="이 반의 수강생이 아니에요. 반을 확인해 주세요.">
        {info.date?<RegistrationLink href={'/join/class?qr='+qr+'&register=1'}/>:<p>{info.message}</p>}
      </ClassScreen>
    }
    return <ClassScreen title={query.done ? info.name+' 등록이 완료됐어요' : info.name}>
      <QrCheck qr={qr} initial={result}/>
      {query.done && <StudentInstall inline studentKey={hashToken('install:'+student).slice(0,20)}/>}
      <SignupLink home href="/" className="flex min-h-13 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground">내 수업으로 가기</SignupLink>
    </ClassScreen>
  }

  const draft = await classSignupDraft()
  const qr = typeof query.qr === 'string' ? query.qr : draft?.qr_token ?? ''
  const info = await classSignupInfo(qr)
  if (!info) return <ClassScreen title="QR을 확인해 주세요" description="사용할 수 없는 QR이에요. 선생님께 현재 반의 QR을 요청해 주세요."><Link className="flex min-h-[52px] items-center justify-center rounded-[15px] bg-[var(--share-blue-solid)] font-bold text-[var(--share-on-solid)]" href="/login">학생 로그인</Link></ClassScreen>
  const student=await studentAccount()
  if(student&&(await activeClasses(student)).includes(info.classId))return <ClassScreen title={info.name}>
    <QrCheck qr={qr}/>
    <Link className="flex min-h-13 items-center justify-center rounded-2xl bg-card text-base font-semibold" href="/">내 수업으로 이동</Link>
  </ClassScreen>
  if(!query.error&&query.register!=='1'){
    const path='/join/class?qr='+qr
    if(!student && (query.connect==='1'||query.connect==='phone'||query.connect==='mismatch')){
      const mismatch=query.connect==='mismatch'
      const params=new URLSearchParams({connect:'1',returnTo:path})
      if(mismatch)params.set('switch','1')
      return <ClassScreen title={info.name} description="이미 명단에 있다면 카카오계정 전화번호를 학생 번호와 대조해 계정을 연결하고 출석을 확인해요.">
        {mismatch&&<AlertMessage>명단과 계정을 연결하지 못했어요. 수업에 등록한 번호로 다시 로그인하거나 선생님께 문의해 주세요.</AlertMessage>}
        {query.connect==='phone'&&<AlertMessage>계정 연결을 위해 카카오에서 학생 전화번호 제공에 동의해 주세요.</AlertMessage>}
        <a className={kakaoButton} href={kakaoLogin+'?'+params}><KakaoSymbol/>{mismatch?'다른 카카오계정으로 다시 연결':'카카오계정 연결 후 출석'}</a>
        {info.date?<RegistrationLink href={path+'&register=1'}/>:<p>{info.message}</p>}
      </ClassScreen>
    }
    if(!student)return <ClassScreen title={info.name} description="로그인하면 오늘 수업의 출석을 확인해요.">
      <AttendanceLogin href={kakaoLogin+'?returnTo='+encodeURIComponent(path)}/>
      {info.date?<RegistrationLink href={path+'&register=1'}/>:<p>{info.message}</p>}
    </ClassScreen>
    return <ClassScreen title={info.name} description="이 반의 수강생이 아니에요. 반을 확인해 주세요.">
      {info.date?<RegistrationLink href={path+'&register=1'}/>:<p>{info.message}</p>}
    </ClassScreen>
  }
  if(!info.date)return <ClassScreen title={info.name} description={info.message}><Link className="flex min-h-[52px] items-center justify-center rounded-[15px] bg-[var(--share-blue-solid)] font-bold text-[var(--share-on-solid)]" href="/login">학생 로그인</Link></ClassScreen>
  const form = draft && draft.qr_token === qr ? {
    name: draft.name, school: draft.school,
    mother_phone: draft.mother_phone ?? (draft.relation === 'mother' ? draft.guardian_phone : null),
    father_phone: draft.father_phone ?? (draft.relation === 'father' ? draft.guardian_phone : null),
  } : undefined
  return <ClassScreen compact title="신규 수강생 등록" description={<><span className="font-semibold text-foreground">{info.name}</span><br/>예정 수강 시작일 · {info.date}</>}>
    {typeof query.error === 'string' && Object.hasOwn(messages, query.error) && <AlertMessage>{messages[query.error]}</AlertMessage>}
    <ClassSignupForm qr={qr} draft={form}/>
  </ClassScreen>
}

function expiredResult(){
  return <ClassScreen title="출석 결과를 확인할 수 없어요" description="출석을 확인하려면 반 QR을 다시 스캔해 주세요.">
    <SignupLink home href="/" className="flex min-h-13 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground">내 수업으로 가기</SignupLink>
  </ClassScreen>
}
