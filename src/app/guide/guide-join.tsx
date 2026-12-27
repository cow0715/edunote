'use client'

import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { JoinScreen } from '@/components/course/join-screen'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

export function GuideJoin({ parent, standalone = false }: { parent: boolean; standalone?: boolean }) {
  const home = parent ? '#parent/home' : '#student/home'
  return <div className="flex min-h-dvh flex-col text-[var(--share-ink)] [&>main]:min-h-0 [&>main]:w-full [&>main]:grow">
    {!standalone && <nav aria-label="체험 메뉴" className="mx-auto flex w-full max-w-md items-center justify-between border-b border-[var(--share-line)] px-4 pt-[env(safe-area-inset-top)] text-sm font-semibold">
      <a href={home} className="inline-flex min-h-11 items-center gap-1 text-[var(--share-body2)]"><ChevronLeft size={16} aria-hidden/>체험 홈</a>
      <a href={parent ? '#student/join' : '#parent/join'} className="inline-flex min-h-11 items-center gap-1 text-[var(--share-blue-deep)]">{parent ? '학생' : '학부모'} 가입 화면<ChevronRight size={16} aria-hidden/></a>
    </nav>}
    <Sheet>
      <JoinScreen parent={parent} action={props => <SheetTrigger {...props}/>}/>
      <SheetContent side="bottom" showCloseButton={false}
        className="mx-auto max-h-[90dvh] max-w-[430px] gap-3 overflow-y-auto rounded-t-[26px] border-0 bg-[var(--share-canvas)] px-5 pt-4 pb-[max(24px,env(safe-area-inset-bottom))] text-[var(--share-ink)] shadow-none break-keep">
        <div className="flex items-center justify-between">
          <SheetTitle className="text-xl font-bold">카카오계정 연결 안내</SheetTitle>
          <SheetClose aria-label="닫기" className="-mr-2 grid size-11 place-items-center"><X size={20} aria-hidden/></SheetClose>
        </div>
        <SheetDescription className="text-[15px] leading-relaxed text-[var(--share-body2)]">
          선생님이 보낸 가입 링크에서는 카카오 로그인과 동의 화면으로 이어져요. {parent ? '보호자' : '학생'} 본인의 카카오계정을 사용해 주세요.
          이 체험에서는 로그인하거나 전화번호를 제공할 필요가 없어요.
        </SheetDescription>
        <SheetClose asChild><a href={home} className="mt-2 flex min-h-[52px] items-center justify-center rounded-[14px] bg-[var(--share-blue-solid)] text-[15px] font-bold text-[var(--share-on-solid)]">{parent ? '학부모 리포트' : '내 수업'} 체험하기</a></SheetClose>
      </SheetContent>
    </Sheet>
  </div>
}
