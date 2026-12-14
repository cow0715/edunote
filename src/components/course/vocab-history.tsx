import { Card } from '@/app/share/[token]/share-components'
import { Check } from 'lucide-react'
import { roundStatus, type vocabMistakes, type QuizRound, type SelfMark } from '@/lib/course-vocab-quiz'

export type VocabHistoryEntry = {
  id: string
  title: string
  week: number
  marks: SelfMark[]
  rounds: QuizRound[]
  mistakes: ReturnType<typeof vocabMistakes>
}

const statusLabels = {open:'응시 중', review:'조교 확인 중', passed:'통과', retry:'재시험 대상'}
const stageName = (index:number) => index === 0 ? '온라인시험' : index+'차 재시험'

function ScoreTimeline({marks, rounds}:Pick<VocabHistoryEntry,'marks'|'rounds'>) {
  const steps = [
    {name:'종이시험', status:(!rounds.length || rounds[0][0]?.paper) ? (marks.some(m=>m.missed)?'재시험 대상':'통과') : '입력 완료', correct:marks.filter(mark=>!mark.missed).length, total:marks.length},
    ...rounds.flatMap((round,i)=>{
      if (round[0]?.paper) return []
      const status = roundStatus(round,i)
      return {name:stageName(i), status:statusLabels[status], correct:status==='open' ? null : round.filter(item=>item.verdict==='correct').length, total:round.length}
    }),
  ]
  const latest = steps[steps.length-1]
  const passed = latest.status === '통과'
  const original=steps[0]
  const retries=Math.max(0,rounds.length-1)
  const left=latest.correct===null?latest.total:latest.total-latest.correct
  const label=passed?(retries?retries+'차 재시험 통과':'통과')
    :latest.status==='조교 확인 중'?latest.status
    :latest.correct===null?latest.name+' 응시 중'
    :(retries+1)+'차 재시험 대기'
  return <>
    <div className="mt-3 grid grid-cols-2 gap-3 rounded-[14px] bg-[var(--share-box)] p-3.5">
      <div><p className="text-xs text-[var(--share-muted)]">최초 종이시험</p>
        <p className="mt-1 text-xl font-extrabold tabular-nums">{original.correct} / {original.total}</p></div>
      <div><p className="text-xs text-[var(--share-muted)]">{label}</p>
        <p className="mt-1 flex items-center gap-1 text-base font-bold text-[var(--share-blue-deep)]">
          {passed?<><Check size={18} aria-hidden="true"/>통과</>:latest.status==='조교 확인 중'?'판정 대기':latest.correct===null?left+'문항':('남은 오답 '+left+'개')}</p></div>
    </div>
    {steps.length>1&&<details>
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">응시 기록 보기 · {steps.length}회</summary>
    <ol className="mt-3 rounded-[14px] bg-[var(--share-box-on-card)] px-3.5 py-1">
      {steps.map((step,i)=><li key={step.name} className="relative grid min-h-12 grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-2.5">
        <span aria-hidden="true" className="relative flex h-full items-center justify-center">
          {i>0 && <span className="absolute inset-x-auto top-0 h-1/2 w-px bg-[var(--share-line-strong)]"/>}
          {i<steps.length-1 && <span className="absolute inset-x-auto bottom-0 h-1/2 w-px bg-[var(--share-line-strong)]"/>}
          <span className={'relative size-2.5 rounded-full '+(passed && i===steps.length-1?'bg-[var(--share-blue)]':'bg-[var(--share-muted2)]')}/>
        </span>
        <div className="py-2"><p className="text-sm font-bold">{step.name}</p><p className="text-xs text-[var(--share-muted)]">{step.status}</p></div>
        {step.correct!==null && <p className="text-xs text-[var(--share-body2)]"><b className="text-base tabular-nums text-[var(--share-ink)]">{step.correct}/{step.total}</b> {step.status==='조교 확인 중'?'확정':'정답'}</p>}
      </li>)}
    </ol></details>}
  </>
}

export function ReviewWords({mistakes}:Pick<VocabHistoryEntry,'mistakes'>) {
  return <>{[false,true].map(completed=>{
    const group = mistakes.filter(item=>item.completed===completed)
    if (!group.length) return null
    return <div key={String(completed)} className="mt-4">
      <h4 className="mb-2 flex items-center gap-1.5 text-[13px] font-extrabold">
        {completed && <Check aria-hidden="true" size={16} className="text-[var(--share-blue)]"/>}
        {completed?'복습 완료':'복습 필요'} <span className="text-[var(--share-muted)]">{group.length}개</span>
      </h4>
      <ul className="divide-y divide-[var(--share-line)] rounded-[14px] bg-[var(--share-box-on-card)] px-3.5">{group.map((item,i)=><li key={i} className="flex items-center justify-between gap-3 py-3">
        <div className="min-w-0 break-words"><p lang="en" className="font-extrabold">{item.word}</p><p className="mt-0.5 text-sm text-[var(--share-body2)]">{item.meaning}</p></div>
        {completed && <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]"><Check size={15}/></span>}
      </li>)}</ul>
    </div>
  })}</>
}

export function VocabHistory({entries,notes=false}:{entries:VocabHistoryEntry[];notes?:boolean}) {
  const visible = notes ? entries.filter(entry=>entry.mistakes.length) : entries
  if (!visible.length) return null
  return <section className="grid gap-3">
    <h2 className="text-[15px] font-extrabold">{notes?'단어 오답 이력':'단어 성적 기록'}</h2>
    {notes && <p className="flex gap-4 text-sm font-bold"><span>복습 필요 {visible.reduce((sum,e)=>sum+e.mistakes.filter(m=>!m.completed).length,0)}개</span>
      <span className="text-[var(--share-blue-deep)]">복습 완료 {visible.reduce((sum,e)=>sum+e.mistakes.filter(m=>m.completed).length,0)}개</span></p>}
    {visible.map(entry=><Card key={entry.id} title={entry.title} aside={entry.week+'주차'}>
      {notes ? <ReviewWords mistakes={entry.mistakes}/> : <ScoreTimeline marks={entry.marks} rounds={entry.rounds}/>}
    </Card>)}
  </section>
}
