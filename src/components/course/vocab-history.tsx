import { CourseRecords } from './course-records'
import { Card } from '@/app/share/[token]/share-components'
import { AnswerPair } from './vocab-result'
import { ExampleBox } from '@/app/share/[token]/share-word-parts'
import { Check } from 'lucide-react'
import { roundStatus, type vocabMistakes, type QuizRound, type SelfMark } from '@/lib/course-vocab-quiz'

export type WordExtras = {
  example_sentence?:string|null; example_translation?:string|null
  synonyms?:string[]|null; antonyms?:string[]|null
}

export type VocabHistoryEntry = {
  weekId?:string
  id: string
  title: string
  week: number
  marks: SelfMark[]
  rounds: QuizRound[]
  showWords?: boolean
  mistakes: (ReturnType<typeof vocabMistakes>[number] & {extras?: WordExtras|null})[]
}

const statusLabels = {open:'응시 중', review:'조교 확인 중', passed:'통과', retry:'재시험 대상'}
const stageName = (index:number) => index === 0 ? '온라인 확인시험' : index+'차 재시험'

export function vocabProgress({marks,rounds}:Pick<VocabHistoryEntry,'marks'|'rounds'>) {
  const last=rounds.at(-1)
  const index=rounds.length-1
  const status=last?roundStatus(last,index):marks.some(m=>m.missed)?'retry':'passed'
  const name=!last||last[0]?.paper?'첫 시험':stageName(index)
  const label=status==='retry'?Math.max(1,rounds.length)+'차 재시험 대기'
    :status==='review'?statusLabels.review:name+' '+statusLabels[status]
  const score=last && !last[0]?.paper && status==='passed'
    ? last.filter(item=>item.verdict==='correct').length+' / '+last.length : null
  return {status,label,score} as const
}

function ScoreTimeline({marks, rounds, showWords}:Pick<VocabHistoryEntry,'marks'|'rounds'|'showWords'>) {
  const errors = new Map<string, {word:string;done:boolean}>()
  if (showWords) for (const round of rounds) for (const item of round) {
    if (item.verdict === 'wrong') errors.set(item.id,{word:item.word,done:false})
    else if (item.verdict === 'correct' && errors.has(item.id)) errors.set(item.id,{word:item.word,done:true})
  }
  const steps = [
    {name:'첫 시험', status:(!rounds.length || rounds[0][0]?.paper) ? (marks.some(m=>m.missed)?'재시험 대상':'통과') : '입력 완료', correct:marks.filter(mark=>!mark.missed).length, total:marks.length},
    ...rounds.flatMap((round,i)=>{
      if (round[0]?.paper) return []
      const status = roundStatus(round,i)
      return {name:stageName(i), status:statusLabels[status], correct:status==='open' ? null : round.filter(item=>item.verdict==='correct').length, total:round.length}
    }),
  ]
  const latest = steps[steps.length-1]
  const {status,label,score}=vocabProgress({marks,rounds})
  const passed=status==='passed'
  const original=steps[0]
  const left=latest.correct===null?latest.total:latest.total-latest.correct
  return <>
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] items-center gap-2 rounded-[18px] bg-[var(--share-box-on-card)] p-3 sm:grid-cols-2 sm:gap-3 sm:p-4">
      <div><p className="text-xs text-[var(--share-muted)]">첫 시험</p>
        <p className="mt-1 text-sm font-medium text-[var(--share-body2)] tabular-nums">{original.correct} / {original.total}</p></div>
      <div><p className="text-xs text-[var(--share-muted)]">{passed?'최종 결과':label}</p>
        <p className="mt-1 flex items-center gap-1 text-base font-bold text-[var(--share-blue-deep)]">
          {passed?<><Check size={16} className="shrink-0" aria-hidden="true"/>{label}</>:latest.status==='조교 확인 중'?'판정 대기':latest.correct===null?left+'문항':('남은 오답 '+left+'개')}</p>
        {score&&<p className="mt-1 text-base font-bold tabular-nums">{score}개 정답</p>}</div>
    </div>
    {errors.size>0&&<div className="mt-3 grid gap-2">
      <span className="text-xs font-semibold">단어 복습 · {Array.from(errors.values()).filter(item=>item.done).length}/{errors.size}개 완료</span>
      <progress aria-label="단어 복습 진행률" value={Array.from(errors.values()).filter(item=>item.done).length} max={errors.size} className="h-1.5 w-full accent-[var(--share-blue-solid)] [&::-webkit-progress-bar]:bg-[var(--share-line-strong)] [&::-webkit-progress-value]:bg-[var(--share-blue-solid)]"/>
    </div>}
    {(steps.length>1 || errors.size>0)&&<details>
    <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-[var(--share-blue-deep)]">
      {steps.length>1 ? '응시 기록 · '+steps.length+'회' : '오답 보기'}{errors.size>0?' · 틀린 단어 '+errors.size+'개':''}
    </summary>
    {steps.length>1 && <ol className="mt-3 rounded-[14px] bg-[var(--share-box-on-card)] px-3.5 py-1">
      {steps.map((step,i)=><li key={step.name} className="relative grid min-h-12 grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-2.5">
        <span aria-hidden="true" className="relative flex h-full items-center justify-center">
          {i>0 && <span className="absolute inset-x-auto top-0 h-1/2 w-px bg-[var(--share-line-strong)]"/>}
          {i<steps.length-1 && <span className="absolute inset-x-auto bottom-0 h-1/2 w-px bg-[var(--share-line-strong)]"/>}
          <span className={'relative size-2.5 rounded-full '+(passed && i===steps.length-1?'bg-[var(--share-blue)]':'bg-[var(--share-muted2)]')}/>
        </span>
        <div className="py-2"><p className="text-sm font-bold">{step.name}</p><p className="text-xs text-[var(--share-muted)]">{step.status}</p></div>
        {step.correct!==null && <p className="text-xs text-[var(--share-body2)]"><b className="text-base tabular-nums text-[var(--share-ink)]">{step.correct}/{step.total}</b> {step.status==='조교 확인 중'?'확정':'정답'}</p>}
      </li>)}
    </ol>}
    {errors.size>0 && <ul className="divide-y divide-[var(--share-line)]">{Array.from(errors,([id,item])=>
        <li key={id} className="flex items-center justify-between gap-3 py-2 text-sm">
          <b lang="en" className="min-w-0 [overflow-wrap:anywhere]">{item.word}</b>
          <span className="shrink-0 text-xs font-semibold text-[var(--share-body2)]">{item.done?'복습 완료':'복습 필요'}</span>
        </li>)}</ul>}
    </details>}
  </>
}

function ReviewEntry({item,rounds}:{item:VocabHistoryEntry['mistakes'][number]; rounds:QuizRound[]}) {
  const attempts=rounds.flatMap((round,i)=>round.filter(q=>!q.paper && q.verdict && q.word===item.word && q.meaning===item.meaning)
    .map(q=>({...q,stage:stageName(i)})))
  const lastWrong=attempts.filter(q=>q.verdict==='wrong').at(-1)
  const extra=item.extras
  const details=extra?.example_sentence || extra?.synonyms?.length || extra?.antonyms?.length
  return <li className="min-w-0 py-3 [overflow-wrap:anywhere]">
    <div className="flex items-center justify-between gap-2">
      <b lang="en" className="text-base font-extrabold">{item.word}</b>
      {attempts.length>0 && <span className="shrink-0 text-xs text-[var(--share-muted)]">{attempts.at(-1)?.stage}{item.completed?' 통과':''}</span>}
    </div>
    {lastWrong && !item.completed ? <AnswerPair item={lastWrong}/> :
      <p className="mt-1 text-sm font-medium text-[var(--share-body2)]">{item.meaning}</p>}
    {!!(details || attempts.length>1 || (lastWrong && item.completed)) && <details>
      <summary className="min-h-11 cursor-pointer content-center text-[13px] font-semibold text-[var(--share-blue-deep)]">{details?'예문·관련 단어 및 기록':'내 답 기록'}</summary>
      {extra?.example_sentence && <ExampleBox sentence={extra.example_sentence} translation={extra.example_translation}/>}
      {!!extra?.synonyms?.length && <p className="my-1 text-sm">유의어 · {extra.synonyms.join(', ')}</p>}
      {!!extra?.antonyms?.length && <p className="my-1 text-sm">반의어 · {extra.antonyms.join(', ')}</p>}
      {attempts.map((q,i)=><p key={i} className="mt-1 text-[13px]">{q.stage} · {q.answer || '미응답'} · {q.verdict==='correct'?'정답':q.verdict==='review'?'확인 중':'오답'}</p>)}
    </details>}
  </li>
}

export function ReviewWords({mistakes,rounds=[]}:Pick<VocabHistoryEntry,'mistakes'> & {rounds?:QuizRound[]}) {
  return <>{[false,true].map(completed=>{
    const group = mistakes.filter(item=>item.completed===completed)
    if (!group.length) return null
    return <div key={String(completed)} className="mt-4">
      <h4 className="mb-2 flex items-center gap-1.5 text-[13px] font-extrabold">
        {completed && <Check aria-hidden="true" size={16} className="text-[var(--share-blue)]"/>}
        {completed?'복습 완료':'복습 필요'} <span className="text-[var(--share-muted)]">{group.length}개</span>
      </h4>
      <ul className="divide-y divide-[var(--share-line)] rounded-[14px] bg-[var(--share-box-on-card)] px-3.5">{group.map((item,i)=><ReviewEntry key={i} item={item} rounds={rounds}/>)}</ul>
    </div>
  })}</>
}

export function VocabHistory({entries,notes=false}:{entries:VocabHistoryEntry[];notes?:boolean}) {
  const visible = (notes ? entries.filter(entry=>entry.mistakes.length) : [...entries]).sort((a,b) => b.week - a.week)
  if (!visible.length) return null
  return <section className="grid gap-3">
    {notes && <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] font-bold"><span className="font-medium text-[var(--share-muted)]">기간 전체</span><span>복습 필요 {visible.reduce((sum,e)=>sum+e.mistakes.filter(m=>!m.completed).length,0)}개</span>
      <span className="text-[var(--share-blue-deep)]">복습 완료 {visible.reduce((sum,e)=>sum+e.mistakes.filter(m=>m.completed).length,0)}개</span></p>}
    <CourseRecords title={notes?'단어 오답노트':'단어 성적 기록'} entries={visible.map(entry=>({
      weekId:notes?undefined:entry.weekId,
      id:(notes?'words-':'vocab-')+entry.id,
      label:entry.week+'주차 · '+entry.title,
      content:<Card id={notes?undefined:'vocab-'+entry.id} title={entry.title} aside={visible.length === 1 ? entry.week+'주차' : undefined}>
      {notes ? <ReviewWords mistakes={entry.mistakes} rounds={entry.rounds}/> : <ScoreTimeline showWords={entry.showWords} marks={entry.marks} rounds={entry.rounds}/>}
    </Card>}))}/>
  </section>
}
