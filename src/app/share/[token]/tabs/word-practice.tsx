'use client'
import { ActionControl } from '@/components/ui/interaction'

import {useState} from 'react'
import type {VocabStudyItem} from '../share-utils'

type Card = {word:string; meaning:string; example?:string|null}
type Round = {queue:Card[]; again:Card[]; total:number; revealed:boolean}

export function WordPractice({items,review,busy}:{items:VocabStudyItem[];review:Record<string,boolean>;busy:boolean}){
  const [round,setRound]=useState<Round|null>(null)
  const pending=items.filter(i=>(review[i.word.id]??i.wrongAnswer?.retake_is_correct)===false).length
  const button='min-h-12 rounded-xl bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)] disabled:opacity-50'
  function start(queue:Card[]){
    setRound({queue,total:queue.length,again:[],revealed:false})
  }
  function mark(known:boolean){
    if(!round)return
    const [card,...queue]=round.queue
    setRound({...round,queue,again:known?round.again:[...round.again,card],revealed:false})
  }
  if(!round){
    const cards=items.flatMap(({word,wrongAnswer})=>{
      const meaning=word.correct_answer?.trim()||wrongAnswer?.example_answer?.trim()
      return meaning?[{word:word.english_word,meaning,example:word.example_sentence}]:[]
    })
    if(!cards.length)return null
    return <section className="learner-surface grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <h2 className="learner-summary">뜻 가리고 외우기</h2>
        {!!pending&&<span className="text-sm font-semibold text-[var(--share-blue-deep)]">재시험 남음 {pending}개</span>}
      </div>
      <ActionControl type="button" disabled={busy} className={button} onClick={()=>start(cards)}>단어 학습 시작 · {cards.length}개</ActionControl>
      <p className="text-xs text-[var(--share-muted)]">검색 결과 중 뜻이 있는 단어로 연습해요. 성적에는 반영되지 않아요.</p>
    </section>
  }
  const card=round.queue[0]
  return <section className="grid gap-3 rounded-panel bg-[var(--share-card)] p-4 [overflow-wrap:anywhere]">
    <div className="flex items-center justify-between text-sm font-semibold">
      <span>암기 확인 · {round.total-round.queue.length} / {round.total}</span>
      <ActionControl type="button" className="min-h-11 px-2" onClick={()=>setRound(null)}>연습 종료</ActionControl>
    </div>
    <progress className="h-1.5 w-full accent-[var(--share-blue-solid)] [&::-webkit-progress-bar]:bg-[var(--share-line-strong)] [&::-webkit-progress-value]:bg-[var(--share-blue-solid)]" aria-label="단어 학습 진행률" value={round.total-round.queue.length} max={round.total}/>
    <div aria-live="polite" className="grid min-h-52 content-center gap-2 rounded-2xl bg-[var(--share-box-on-card)] p-4 text-center">
      {card?<><b className="text-[32px]">{card.word}</b>
        {round.revealed&&<><p>{card.meaning}</p><p className="text-sm text-[var(--share-body2)]">{card.example}</p></>}
      </>:<><b>알아요 {round.total-round.again.length}개</b><p>다시 볼 단어 {round.again.length}개</p></>}
    </div>
    {!card?<ActionControl type="button" className={button} onClick={()=>round.again.length?start(round.again):setRound(null)}>{round.again.length?'어려운 단어만 다시 연습':'단어장으로'}</ActionControl>
      :round.revealed?<div className="grid grid-cols-2 gap-2">
        <ActionControl treatment="surface" type="button" className="min-h-12 rounded-xl bg-[var(--share-box)] text-sm font-bold" onClick={()=>mark(false)}>다시 보기</ActionControl>
        <ActionControl type="button" className={button} onClick={()=>mark(true)}>알아요</ActionControl>
      </div>:<ActionControl type="button" className={button} onClick={()=>setRound({...round,revealed:true})}>뜻 확인</ActionControl>}
  </section>
}
