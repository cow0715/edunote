import { LearningSymbol } from './learning-symbol'
import type { ReactNode } from 'react'
import { kakaoButton, KakaoSymbol } from './kakao-button'

type JoinScreenProps = {
  parent: boolean
  action: string | null | ((props: { className: string; children: ReactNode }) => ReactNode)
  alternateHref?: string
}

// The invitation page owns its OAuth URL. The public guide supplies a local trigger instead.
export function JoinScreen({ parent, action, alternateHref }: JoinScreenProps) {
  const button = {
    className: kakaoButton,
    children: <><KakaoSymbol/>카카오로 회원가입</>,
  }
  return <main className="learner-app mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 break-keep px-6 py-10 text-[var(--share-ink)]">
    <header>
      <LearningSymbol family={parent}/>
      <h1 className="text-2xl font-bold">{parent ? '학부모 회원가입' : '학생 회원가입'}</h1>
      <p className="mt-2 text-[15px] leading-6 text-[var(--share-body2)]">
        {parent
          ? '카카오계정 전화번호를 수업 명부의 보호자 번호와 대조해 일치하면 회원가입을 완료합니다.'
          : '카카오계정 전화번호를 수업 명부의 학생 번호와 대조해 일치하면 회원가입을 완료합니다.'}
      </p>
      <p className="mt-3 text-sm leading-6 text-[var(--share-body2)]">
        <strong>필수 제공 항목</strong> · 카카오계정 전화번호<br/>
        선생님이 가입 전에 명부에 번호를 등록해요. 전화번호를 직접 입력할 필요는 없어요.<br/>
        온라인 회원가입을 위해 처음 연결하거나 다시 연결할 때만 받아요. 연결한 뒤 로그인할 때는 다시 요청하지 않아요.
      </p>
    </header>
    {typeof action === 'function' ? action(button) : action
      ? <a href={action} referrerPolicy="no-referrer" className={button.className}>{button.children}</a>
      : <p role="status" className="text-sm leading-6">{alternateHref ? '선생님이 보낸 개인별 가입 링크에서 연결을 시작해 주세요.' : '가입 링크를 확인할 수 없어요. 선생님께 새 링크를 요청해 주세요.'}</p>}
    <a
      className="flex min-h-11 items-center justify-center text-sm text-[var(--share-body2)] underline underline-offset-4"
      href="https://chujihye.com/privacy"
      target="_blank"
      rel="noreferrer"
    >
      개인정보 처리방침
    </a>
    {alternateHref && <a className="flex min-h-11 items-center justify-center text-sm underline" href={alternateHref}>{parent ? '학생' : '학부모'} 가입 안내 보기</a>}
  </main>
}
