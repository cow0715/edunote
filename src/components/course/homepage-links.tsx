import { ArrowUpRight, ChevronRight } from 'lucide-react'

export function HomepageLinks() {
  return <nav aria-label="추지혜 영어 홈페이지" className="divide-y divide-[var(--share-line)] rounded-[20px] bg-[var(--share-card)] px-4 text-sm">
    <a className="flex min-h-11 items-center justify-between gap-3 py-3" href="/ask?view=mine">
      <span className="grid gap-1">
        <b>홈페이지에 남긴 질문</b>
        <span className="text-xs text-[var(--share-muted)]">질문할 때 사용한 카카오 계정으로 따로 로그인해요.</span>
      </span>
      <ChevronRight aria-hidden className="size-4 shrink-0"/>
    </a>
    <a className="flex min-h-11 items-center justify-between gap-3 py-3 font-semibold" href="https://chujihye.pages.dev/#resources" rel="noreferrer">
      무료 자료실 <ArrowUpRight aria-hidden className="size-4 shrink-0"/>
    </a>
  </nav>
}
