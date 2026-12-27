import type { ReactNode } from 'react'
import { CheckCircle2, RotateCcw } from 'lucide-react'
import type { QuizItem } from '@/lib/course-vocab-quiz'

type MarkedWord = Pick<QuizItem,'word'|'answer'|'meaning'|'paper'>

export function AnswerPair({item}: {item: MarkedWord}) {
  return <div className="mt-1 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1 text-sm [overflow-wrap:anywhere]">
    {!item.paper && <><span className="text-xs text-[var(--share-muted)]">내 답</span>
      <span className="font-semibold text-[var(--share-red-deep)]">{item.answer || '미응답'}</span></>}
    <span className="text-xs text-[var(--share-muted)]">정답</span>
    <span className="font-bold text-[var(--share-blue-deep)]">{item.meaning}</span>
  </div>
}

export function VocabResult({title, correct, total, passed, wrong, right, children}:{
  title:string; correct:number; total:number; passed:boolean
  wrong:MarkedWord[]; right:MarkedWord[]; children?:ReactNode
}) {
  return <section className="grid min-w-0 gap-3 pb-3 [overflow-wrap:anywhere]">
    <div role="status" className="rounded-[20px] bg-[var(--share-card)] p-5 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold">{title} 결과</h3>
        <span className="flex items-center gap-1 text-sm font-bold text-[var(--share-blue-deep)]">
          {passed?<CheckCircle2 size={17} aria-hidden/>:<RotateCcw size={15} aria-hidden/>}
          {passed?'통과':'재시험 대상'}
        </span>
      </div>
      <p className="my-3 text-sm font-semibold tabular-nums"><strong className="text-[38px] tracking-tight">{correct}</strong> / {total}개 정답</p>
      <div aria-hidden className="h-2 overflow-hidden rounded-full bg-[var(--share-line-strong)]"><div className="h-full rounded-full bg-[var(--share-blue)]" style={{width:(total ? 100*correct/total : 0)+'%'}}/></div>
      <p className="mt-3 text-sm text-[var(--share-body2)]">{passed ? wrong.length?'통과했어요. 틀린 단어는 오답노트에서 복습해요.':'모든 단어를 맞혔어요.' : '남은 단어 '+wrong.length+'개만 다시 풀면 돼요.'}</p>
    </div>
    {wrong.length>0 && <ul aria-label="틀린 단어" className="grid gap-2">
      {wrong.map((item,i)=><li key={i} className="rounded-[18px] bg-[var(--share-box-on-card)] px-5 py-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200" style={{animationDelay:Math.min(i,3)*40+'ms',animationFillMode:'both'}}>
        <b lang="en" className="text-lg">{item.word}</b>
        <AnswerPair item={item}/>
      </li>)}
    </ul>}
    {children}
    {right.length>0 && <details className="rounded-[16px] bg-[var(--share-card)] px-4">
      <summary className="min-h-12 cursor-pointer content-center py-3 text-sm font-bold">맞힌 단어 {right.length}개</summary>
      <ul className="divide-y divide-[var(--share-line)]">{right.map((item,i)=><li key={i} className="grid gap-1 py-3 text-sm"><b lang="en">{item.word}</b>{item.meaning}</li>)}</ul>
    </details>}
  </section>
}
