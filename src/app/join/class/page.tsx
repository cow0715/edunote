import {SignupLink} from '@/components/course/signup-progress'
import Link from 'next/link'
import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { AccountShell } from '@/components/course/account-shell'
import { createServiceClient } from '@/lib/supabase/service'
import { StudentInstall } from '@/components/course/student-install'
import { hashToken, activeClasses, studentAccount } from '@/lib/course-access'
import { siteFor } from '@/lib/portal-urls'
import { classSignupDraft, classSignupInfo } from '@/lib/course-class-signup'
import { ClassSignupForm } from './form'

const messages: Record<string, string> = {
  phone: '카카오에서 학생 휴대폰 번호 제공에 동의해 주세요.',
  guardian: '학생 번호와 다른 학부모 번호를 입력해 주세요.',
  guardian_mismatch: '학부모 번호를 확인해 주세요. 번호가 맞다면 담당 선생님께 문의해 주세요.',
  mismatch: '기존 등록 정보와 일치하지 않아요. 담당 선생님께 확인해 주세요.',
  retry: '카카오 연결을 완료하지 못했어요. 다시 시도해 주세요.',
}

export default async function ClassSignupPage({ searchParams }: { searchParams: Promise<{ qr?: string; error?: string; done?: string }> }) {
  const host = (await headers()).get('host')
  if (!host || (siteFor('https://' + host) !== 'student' && siteFor('http://' + host) !== 'student')) notFound()
  const query = await searchParams
  if (typeof query.done === 'string' && /^[a-f0-9-]{36}$/i.test(query.done)) {
    const student = await studentAccount()
    if (student && (await activeClasses(student)).includes(query.done)) {
      const { data } = await createServiceClient().from('class').select('name').eq('id', query.done).maybeSingle()
      return <AccountShell title={(data?.name ?? '수업') + ' 등록이 완료됐어요'}>
        <StudentInstall inline studentKey={hashToken('install:'+student).slice(0,20)}/>
        <SignupLink home href="/" className="flex min-h-12 items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground">내 수업으로 가기</SignupLink>
      </AccountShell>
    }
  }

  const draft = await classSignupDraft()
  const qr = typeof query.qr === 'string' ? query.qr : draft?.qr_token ?? ''
  const info = await classSignupInfo(qr)
  if (!info) return <AccountShell title="가입 QR을 확인해 주세요" description="QR이 만료됐거나 가입이 닫혔어요. 선생님께 새 QR을 요청해 주세요."><Link href="/login">학생 로그인</Link></AccountShell>
  const form = draft && draft.qr_token === qr ? {
    name: draft.name, school: draft.school,
    mother_phone: draft.mother_phone ?? (draft.relation === 'mother' ? draft.guardian_phone : null),
    father_phone: draft.father_phone ?? (draft.relation === 'father' ? draft.guardian_phone : null),
  } : undefined
  return <AccountShell title={info.name + ' 수업 등록'} description={'수강 시작일 · '+info.date}>
    {typeof query.error === 'string' && Object.hasOwn(messages, query.error) && <p role="alert">{messages[query.error]}</p>}
    <ClassSignupForm qr={qr} draft={form}/>
  </AccountShell>
}
