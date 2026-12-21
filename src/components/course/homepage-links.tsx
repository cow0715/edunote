import { ArrowUpRight, ChevronRight } from 'lucide-react'

const secondaryLink = 'inline-flex min-h-11 items-center justify-center gap-1 text-[13px] font-semibold text-[var(--share-body2)]'

export function HomepageQuestionsLink({origin}:{origin?:string}={}) {
  return <footer className="border-t border-[var(--share-line)] text-center">
    <a href={origin?origin+"/ask/mine":"/ask?view=mine"} className={secondaryLink} aria-describedby="ask-login" rel="noreferrer" referrerPolicy="no-referrer">
      홈페이지 질문 내역 <ChevronRight aria-hidden size={15}/>
    </a>
    <p id="ask-login" className="text-xs text-[var(--share-muted)]">질문할 때 쓴 카카오 계정으로 따로 로그인해요.</p>
  </footer>
}

export function PublicResourcesLink() {
  return <footer className="mt-3 border-t border-[var(--share-line)] text-center">
    <a href="https://chujihye.com/#resources" className={secondaryLink} rel="noreferrer" referrerPolicy="no-referrer">
      공개 학습 자료 <ArrowUpRight aria-hidden size={15}/>
    </a>
  </footer>
}
