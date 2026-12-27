import { GraduationCap, UserRoundPlus, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

export function ClassScreen({title,description,children,compact=false}:{
  title:string;description?:ReactNode;children:ReactNode;compact?:boolean
}){
  return <main className="learner-app mx-auto flex min-h-dvh w-full max-w-[488px] flex-col break-keep px-5 pt-6 pb-[max(2rem,env(safe-area-inset-bottom))] text-foreground [overflow-wrap:anywhere] sm:pt-10">
    <div className={'flex items-center gap-2 text-[15px] font-bold text-[var(--share-blue-deep)] '+(compact?'':'mt-auto')}>
      <GraduationCap aria-hidden className="size-6"/>추지혜영어
    </div>
    <div className={compact?'mt-7':'mt-8 mb-auto pb-[clamp(1rem,7dvh,4rem)]'}>
      <header className={compact?'mb-6':'mb-9'}>
        <h1 className="text-balance text-[clamp(1.5rem,7vw,1.875rem)] leading-tight font-bold tracking-tight">{title}</h1>
        {description&&<p className="mt-3 text-[15px] leading-6 text-muted-foreground">{description}</p>}
      </header>
      <div className="grid min-w-0 gap-3 text-sm [&_a:focus-visible]:outline-2 [&_button:focus-visible]:outline-2 [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:outline-ring [&_[role=alert]]:rounded-xl [&_[role=alert]]:bg-destructive/10 [&_[role=alert]]:p-3 [&_[role=alert]]:text-destructive">
        {children}
      </div>
    </div>
  </main>
}

export function RegistrationLink({href}:{href:string}){
  return <Link prefetch={false} href={href} className="flex min-h-14 items-center gap-3 rounded-2xl bg-[var(--share-blue-bg)] px-4 py-3 text-[var(--share-blue-deep)] hover:bg-primary/15">
    <UserRoundPlus aria-hidden className="size-5 shrink-0"/>
    <span className="flex-1 text-base font-semibold">신규 수강생 등록</span>
    <ChevronRight aria-hidden className="size-5 shrink-0"/>
  </Link>
}
