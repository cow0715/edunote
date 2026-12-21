import {packageChoiceLabels, providedPercent} from '@/lib/course-commentary'
import type {PackageQuestion} from '@/lib/course-package'

export function CommentaryStats({question, hideCorrect=false, hideChoices=false}: {
  question: PackageQuestion; hideCorrect?: boolean; hideChoices?: boolean
}) {
  const correct = hideCorrect ? null : providedPercent(question.correct_rate)
  const markers = packageChoiceLabels(question.layout)
  const choices = (hideChoices ? [] : question.choice_rates ?? []).slice(0,5).flatMap((rate,i)=>{
    const value = providedPercent(rate)
    return value===null ? [] : [markers[i]+' '+value+'%']
  })
  if(correct===null&&!choices.length)return null
  return <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm tabular-nums" aria-label="제공된 문항 통계">
    {correct!==null&&<span>정답률 <b>{correct}%</b></span>}
    {choices.length>0&&<span>선택률 {choices.join(' · ')}</span>}
  </div>
}

export function AnswerComparison({mine, correct, points, marker}: {
  mine:number|null;correct:number;points:number;marker?:(value:number)=>string
}) {
  return <div className="mb-4 mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[14px] bg-[var(--share-card)] px-3 py-2.5 text-sm">
    <span>내 답 <b className={mine!=null&&mine!==correct?'text-[var(--share-red-deep)]':''}>{mine==null?'미응답':marker?.(mine)??mine}</b></span>
    <span>정답 <b className="text-[var(--share-blue-deep)]">{marker?.(correct)??correct}</b></span>
    <span className="ml-auto whitespace-nowrap text-[var(--share-muted)]">{points}점</span>
  </div>
}
