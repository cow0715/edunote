import { ActionControl } from '@/components/ui/interaction'
import {LoginForm} from './signup-progress'
import { kakaoLogin, type Site } from '@/lib/portal-urls'
import type { ReactNode } from 'react'
import { kakaoButton, KakaoSymbol } from './kakao-button'
import { GraduationCap } from 'lucide-react'

export function AccountShell({ title, description, children, staff=false }: {
  staff?: boolean
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <main className={staff?"flex min-h-dvh flex-col bg-muted/40 px-3 py-5 text-foreground sm:px-6 sm:py-12":"learner-app flex min-h-dvh flex-col px-5 py-8"}>
      <div className={staff?"mx-auto my-auto w-full max-w-[440px] break-keep rounded-panel bg-card px-5 py-6 text-card-foreground sm:p-8":"mx-auto my-auto w-full max-w-[440px] min-w-0 rounded-panel bg-card px-5 py-7 sm:p-8"}>
        <header className="mb-6">
          <div className="mb-7 flex items-center gap-2 text-sm font-bold text-[var(--share-blue-deep)]">
            <GraduationCap aria-hidden className="size-6" />추지혜영어
          </div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          {description && <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>}
        </header>
        <div className="grid min-w-0 gap-3 text-sm [&_a:focus-visible]:outline-2 [&_button:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-ring [&_[role=alert]]:rounded-xl [&_[role=alert]]:bg-destructive/10 [&_[role=alert]]:p-3 [&_[role=alert]]:leading-6 [&_[role=alert]]:text-destructive">
          {children}
        </div>
      </div>
    </main>
  )
}

export function KakaoLogin({site, switching, children, back, notice}: {
  site: Site | null | undefined
  switching?: boolean
  children?: ReactNode
  back?: string
  notice?: string
}) {
  return (
    <LoginForm action={site ? kakaoLogin : '/api/auth/course/login'}>
      {switching && <input type="hidden" name="switch" value="1"/>}
      {back && <input type="hidden" name="returnTo" value={back}/>}
      {notice && <input type="hidden" name="notice" value={notice}/>}
      {switching ? <ActionControl treatment="row" type="submit" className="flex min-h-14 w-full items-center gap-3 text-left font-medium hover:underline">{children}</ActionControl> :
        <ActionControl type="submit" className={kakaoButton}>
          <KakaoSymbol/>
          카카오로 로그인
        </ActionControl>}
    </LoginForm>
  )
}

export const quietLogout = '[&_button]:w-full [&_button]:bg-transparent [&_button]:font-medium [&_button]:text-muted-foreground [&_button]:underline-offset-4 [&_button:hover]:bg-muted [&_button:hover]:text-foreground [&_button:hover]:underline'
