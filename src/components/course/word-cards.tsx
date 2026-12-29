'use client'
import { ActionControl, ChoiceInput } from '@/components/ui/interaction'

import { useActionState, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { ActionForm, SubmissionStatus, useAnswerReady } from './action-form'
import { VocabResult } from './vocab-result'
import { courseAction } from '@/app/course/actions'

type Props = {
  words: {id:string; word:string; choices:string[]}[]
  title: string
  fields: Record<string,string>
  submitAction?: typeof courseAction
}

export function WordCards({words,title,fields,submitAction=courseAction}: Props) {
  const [index,setIndex] = useState(0)
  const [answers,setAnswers] = useState<Record<string,string>>({})
  const [result,action,pending] = useActionState<Awaited<ReturnType<typeof courseAction>>,FormData>(submitAction,{ok:false,message:''})
  if(!useAnswerReady())return <p>답안 준비 중…</p>
  if(result.ok && 'quiz' in result && result.quiz) {
    const {status,correct,total,revision,wrong,right}=result.quiz
    return <VocabResult title={title} correct={correct} total={total} passed={status==='passed'} wrong={wrong} right={right}>
      {status==='retry' && <ActionForm submitAction={submitAction} fields={{...fields,revision:String(revision),op:'vocabRetry'}} label={'남은 '+wrong.length+'개 다시 풀기'}/>}
    </VocabResult>
  }
  const current = words[index]
  const last = index === words.length-1
  const answered = words.filter(w=>answers[w.id]?.trim()).length
  return <form action={action} aria-busy={pending} className="@container grid min-w-0 gap-4 [@media(max-height:680px)]:gap-2 pb-[env(safe-area-inset-bottom)]"
    onSubmit={event=>{if(!last){event.preventDefault();setIndex(index+1)}}}>
    {Object.entries(fields).map(([key,value])=><input type="hidden" key={key} name={key} value={value}/>)}
    {words.map(w=><input key={w.id} type="hidden" name={'choice-'+w.id} value={answers[w.id]??''}/>)}
    <header className="flex items-center justify-between gap-3 text-sm"><strong className="flex items-center gap-2"><BookOpen size={18} aria-hidden/>{title}</strong>
      <span className="shrink-0 tabular-nums text-muted-foreground">선택 {answered} / {words.length}</span></header>
    <progress aria-label="문항 위치" className="h-2 w-full overflow-hidden rounded-full accent-[var(--share-blue)] [&::-webkit-progress-bar]:bg-[var(--share-line-strong)] [&::-webkit-progress-value]:bg-[var(--share-blue)]" value={index+1} max={words.length}/>
    <div className="grid min-w-0 grid-cols-1 gap-2 rounded-panel bg-[var(--share-card)] p-4 @min-[32rem]:gap-5 @min-[32rem]:p-6 [@media(max-height:680px)]:p-2.5 [overflow-wrap:anywhere]">
      <div aria-live="polite" className="grid min-h-28 min-w-0 content-center gap-2 text-center @min-[32rem]:min-h-24 @min-[32rem]:gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{index+1}번째 단어 / {words.length}</span>
        <h3 className={'min-w-0 [overflow-wrap:anywhere] font-extrabold leading-tight tracking-tight '+(current.word.length>20?'text-[clamp(1.5rem,5.5cqi,2.5rem)]':'text-[clamp(1.75rem,8vw,3rem)]')} lang="en">{current.word}</h3>
      </div>
      <fieldset className="grid min-w-0 gap-2 @min-[32rem]:grid-cols-2 @min-[32rem]:gap-3 [@media(max-height:680px)]:gap-1.5" disabled={pending}>
        <legend className="mb-1 text-base font-bold">알맞은 뜻을 고르세요</legend>
        {current.choices.map((meaning,i)=><label key={meaning} className="flex min-h-12 min-w-0 @min-[32rem]:min-h-16 @min-[32rem]:px-4 [@media(max-height:680px)]:min-h-11 cursor-pointer items-center gap-3 rounded-[14px] border border-transparent bg-[var(--share-box-on-card)] px-3 py-2 text-base has-checked:border-[var(--share-blue)] has-checked:bg-[var(--share-blue-bg)]">
          <ChoiceInput type="radio" name={'visible-choice-'+current.id} value={i+1} checked={answers[current.id]===String(i+1)}
            onChange={()=>setAnswers({...answers,[current.id]:String(i+1)})} className="size-5 shrink-0 accent-[var(--share-blue)]"/><span className="min-w-0 [overflow-wrap:anywhere]">{meaning}</span>
        </label>)}
      </fieldset>
    </div>
    <small className="text-muted-foreground @min-[32rem]:text-sm">{last?(answered===words.length?'모든 답을 선택했어요.':'제출 시 미응답 '+(words.length-answered)+'개는 오답으로 처리됩니다.'):'모르는 단어는 비워 두고 다음으로 넘어가세요.'}</small>
    <div className="flex gap-2 bg-card pt-1 [@media(min-height:681px)]:sticky [@media(min-height:681px)]:bottom-0 pb-[max(8px,env(safe-area-inset-bottom))]">
      <ActionControl treatment="surface" type="button" disabled={!index||pending} className="flex min-h-12 items-center rounded-xl border px-4 disabled:opacity-40" onClick={()=>setIndex(index-1)}><ChevronLeft size={18}/>이전</ActionControl>
      {last?<ActionControl treatment="primary" key="submit" type="submit" disabled={pending} className="min-h-12 flex-1 rounded-[14px] bg-[var(--share-blue-solid)] font-bold text-white">{pending?<SubmissionStatus/>:'답안 제출'}</ActionControl>
        :<ActionControl treatment="primary" key="next" type="button" className="flex min-h-[52px] flex-1 items-center justify-center rounded-[15px] bg-[var(--share-blue-solid)] text-[var(--share-on-solid)] font-bold" onClick={event=>{event.preventDefault();setIndex(index+1)}}>다음 단어<ChevronRight size={18}/></ActionControl>}
    </div>
    {!pending&&result.message&&<p role="status">{result.message}</p>}
  </form>
}
