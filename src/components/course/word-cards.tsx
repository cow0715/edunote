'use client'

import { useActionState, useState } from 'react'
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react'
import { ActionForm, SubmissionStatus } from './action-form'
import { ReviewWords } from './vocab-history'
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
  if(result.ok && 'quiz' in result && result.quiz) {
    const {status,correct,total,revision,wrong,completed}=result.quiz
    return <section className="grid gap-3">
      <div role="status" className="grid gap-2 rounded-xl bg-secondary p-4">
        <h3 className="font-bold">{title} · {status==='passed'?'통과':'재시험 대상'}</h3>
        <p>정답 {correct} / {total}개</p>
      </div>
      {status==='retry'?<ActionForm fields={{...fields,revision:String(revision),op:'vocabRetry'}} label="틀린 단어 다시 풀기"/>:<>
        {wrong.map((item,i)=><p key={i}>{item.word} · 내 답 {item.answer || '미응답'} · 오답</p>)}
        {!!completed.length&&<ReviewWords mistakes={completed}/>}
      </>}
    </section>
  }
  const current = words[index]
  const last = index === words.length-1
  const answered = words.filter(w=>answers[w.id]?.trim()).length
  return <form action={action} className="grid min-w-0 gap-4 pb-[env(safe-area-inset-bottom)]"
    onSubmit={event=>{if(!last){event.preventDefault();setIndex(index+1)}}}>
    {Object.entries(fields).map(([key,value])=><input type="hidden" key={key} name={key} value={value}/>)}
    {words.map(w=><input key={w.id} type="hidden" name={'choice-'+w.id} value={answers[w.id]??''}/>)}
    <header className="flex items-center justify-between text-sm"><strong className="flex items-center gap-2"><BookOpen size={18} aria-hidden/>{title}</strong>
      <span className="tabular-nums text-muted-foreground">선택 {answered} / {words.length}</span></header>
    <progress aria-label="문항 위치" className="h-1 w-full accent-primary" value={index+1} max={words.length}/>
    <div className="grid gap-6 rounded-[20px] border bg-background p-5">
      <div aria-live="polite" className="grid min-h-28 content-center gap-2">
        <span className="text-xs font-semibold text-muted-foreground">{index+1}번째 단어 / {words.length}</span>
        <h3 className="break-words text-[clamp(1.9rem,8vw,3rem)] font-extrabold leading-tight tracking-tight" lang="en">{current.word}</h3>
      </div>
      <fieldset className="grid gap-2" disabled={pending}>
        <legend className="mb-2 text-sm font-bold">알맞은 뜻을 고르세요</legend>
        {current.choices.map((meaning,i)=><label key={meaning} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 text-base has-checked:border-primary has-checked:bg-secondary">
          <input type="radio" name={'visible-choice-'+current.id} value={i+1} checked={answers[current.id]===String(i+1)}
            onChange={()=>setAnswers({...answers,[current.id]:String(i+1)})} className="accent-primary"/>{meaning}
        </label>)}
      </fieldset>
    </div>
    <small className="text-muted-foreground">{last?'제출 시 미응답 '+(words.length-answered)+'개는 오답으로 처리됩니다.':'모르는 단어는 비워 두고 다음으로 넘어가세요.'}</small>
    <div className="flex gap-2">
      <button type="button" disabled={!index||pending} className="flex min-h-12 items-center rounded-xl border px-4 disabled:opacity-40" onClick={()=>setIndex(index-1)}><ChevronLeft size={18}/>이전</button>
      {last?<button key="submit" type="submit" disabled={pending} className="min-h-12 flex-1 rounded-xl bg-primary font-bold text-primary-foreground">{pending?<SubmissionStatus/>:'답안 제출'}</button>
        :<button key="next" type="button" className="flex min-h-12 flex-1 items-center justify-center rounded-xl bg-secondary font-bold" onClick={event=>{event.preventDefault();setIndex(index+1)}}>다음 단어<ChevronRight size={18}/></button>}
    </div>
    {!pending&&result.message&&<p role="status">{result.message}</p>}
  </form>
}
