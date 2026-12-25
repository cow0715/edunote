import {SignupLink} from './signup-progress'
import {officialHomepage} from '@/lib/portal-urls'

type Reason = 'connect' | 'phone' | 'mismatch' | 'expired' | 'invalid'

export function JoinRecovery({ parent = false, reason, retry }: {
  parent?: boolean
  reason: Reason
  retry?: string
}) {
  const phone = reason === 'phone'
  const connect = reason === 'connect'
  const canRetry = (connect || phone || reason === 'mismatch') && retry
  const title = {
    connect: parent ? '학부모 회원가입' : '학생 회원가입',
    phone: '전화번호 제공이 필요해요',
    mismatch: '등록한 번호와 달라요',
    expired: '가입 링크가 만료됐어요',
    invalid: '이 링크로는 가입할 수 없어요',
  }[reason]
  const description = {
    connect: parent
      ? '카카오계정 전화번호를 수업 명부의 보호자 번호와 대조해 일치하면 회원가입을 완료합니다.'
      : '카카오계정 전화번호를 수업 명부의 학생 번호와 대조해 일치하면 회원가입을 완료합니다.',
    phone: canRetry
      ? '카카오 동의 화면에서 전화번호 제공에 동의해 주세요.'
      : '처음 받은 알림톡에서 가입 링크를 다시 열고 전화번호 제공에 동의해 주세요.',
    mismatch: canRetry
      ? '등록한 번호의 카카오계정으로 다시 로그인해 주세요. 등록 번호가 바뀌었다면 선생님께 알려 주세요.'
      : '담당 선생님께 등록한 번호를 확인해 주세요.',
    expired: '담당 선생님께 새 가입 링크를 요청해 주세요.',
    invalid: '가장 최근에 받은 가입 링크를 열어 주세요. 계속 안 되면 선생님께 문의해 주세요.',
  }[reason]

  return (
    <main className="grid min-h-dvh place-items-center break-keep bg-muted/40 px-4 py-6 text-foreground">
      <section className="w-full max-w-[410px] rounded-[24px] border bg-card px-5 py-6 text-card-foreground shadow-sm">
        <p className="mb-3 text-sm font-semibold text-muted-foreground">{parent ? '학부모 리포트' : '내 수업'}</p>
        <h1 className="text-[22px] font-bold tracking-tight">{title}</h1>
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">{description}</p>
        {connect && <div className="mt-3 space-y-2 text-sm leading-6 text-muted-foreground">
          <p><strong className="text-foreground">필수 제공 항목</strong> · 카카오계정 전화번호</p>
          <p>선생님이 가입 전에 명부에 번호를 등록해요. 전화번호를 직접 입력할 필요는 없어요.</p>
          <p>온라인 회원가입을 위해 처음 연결하거나 다시 연결할 때만 받아요. 연결한 뒤 로그인할 때는 다시 요청하지 않아요.</p>
          <p>번호를 제공하지 않거나 명부와 다르면 연결할 수 없어요. 담당 선생님께 문의해 주세요.</p>
        </div>}
        {canRetry && (
          <SignupLink href={retry}
            className="mt-5 flex min-h-12 w-full items-center justify-center rounded-2xl bg-[#fee500] px-3 py-3 text-center text-base font-bold text-black active:opacity-70"
          >
            {connect ? '카카오로 회원가입' : phone ? '카카오로 다시 인증하기' : '다른 카카오계정으로 로그인'}
          </SignupLink>
        )}
        {connect && <a className="mt-2 inline-flex min-h-11 items-center text-sm underline" href={officialHomepage + '/privacy'}
          target="_blank" rel="noreferrer">개인정보 처리방침</a>}
      </section>
    </main>
  )
}
