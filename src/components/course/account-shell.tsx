import { kakaoLogin, type Site } from '@/lib/portal-urls'
import type { ReactNode } from 'react'
import { GraduationCap, MessageCircle } from 'lucide-react'

export function AccountShell({ title, description, children }: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <main className="flex min-h-dvh flex-col bg-muted/40 px-3 py-5 text-foreground sm:px-6 sm:py-12">
      <div className="mx-auto my-auto w-full max-w-[440px] break-keep rounded-[24px] border bg-card px-5 py-6 text-card-foreground shadow-sm sm:p-8">
        <header className="mb-6">
          <div className="mb-5 flex items-center gap-2 text-sm font-bold text-primary">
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

export function KakaoLogin({site, assistant, switching, children, back, notice}: {
  site: Site | null | undefined
  assistant: boolean
  switching?: boolean
  children?: ReactNode
  back?: string
  notice?: string
}) {
  return (
    <form action={site ? kakaoLogin : '/api/auth/course/login'}>
      {assistant && <input type="hidden" name="role" value="assistant"/>}
      {switching && <input type="hidden" name="switch" value="1"/>}
      {!assistant && back && <input type="hidden" name="returnTo" value={back}/>}
      {!assistant && notice && <input type="hidden" name="notice" value={notice}/>}
      {switching ? <button type="submit" className="flex min-h-14 w-full items-center gap-3 text-left font-medium hover:underline">{children}</button> :
        <button type="submit" className="flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl bg-[#fee500] px-3 py-3 text-[15px] font-semibold text-black transition-colors hover:bg-[#f5dc00]">
          <MessageCircle aria-hidden className="size-[18px] shrink-0" fill="currentColor" />
          카카오로 로그인
        </button>}
    </form>
  )
}

export const quietLogout = '[&_button]:w-full [&_button]:bg-transparent [&_button]:font-medium [&_button]:text-muted-foreground [&_button]:underline-offset-4 [&_button:hover]:bg-muted [&_button:hover]:text-foreground [&_button:hover]:underline'
