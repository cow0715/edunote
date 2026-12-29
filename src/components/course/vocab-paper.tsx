'use client'
import { ActionControl, ChoiceInput } from '@/components/ui/interaction'

import { useState } from 'react'
import { ActionForm, useAnswerReady } from './action-form'

export function VocabPaper({fields,items,initial}:{
  fields:Record<string,string>
  items:{id:string;test_number:number}[]
  initial:string[]
}){
  const [missed,setMissed]=useState(()=>new Set(initial))
  const [confirm,setConfirm]=useState(false)
  if(!useAnswerReady())return <p>답안 준비 중…</p>
  const numbers=items.filter(item=>missed.has(item.id)).map(item=>item.test_number)
  return <ActionForm fields={{...fields,op:'vocabCheck',itemIds:items.map(i=>i.id).sort().join(',')}}
    label="첫 시험 결과 저장" hideSubmit={!confirm}>
    <fieldset className="min-w-0 md:rounded-[20px] md:border md:px-5 md:pb-5" hidden={confirm}>
      <legend className="mb-3 text-sm md:mb-1 md:px-2 md:text-base md:font-semibold">첫 시험에서 틀린 번호만 눌러 주세요.</legend>
      <div className="sticky top-0 z-10 mb-3 flex min-h-16 flex-wrap items-center justify-between gap-1 rounded-xl bg-muted p-3 text-sm">
        <b>오답 {numbers.length}개</b>
        <span>정답 {items.length-numbers.length} / {items.length}개</span>
        <span className="h-1.5 w-full rounded-full bg-background"><span className="block h-full rounded-full bg-primary" style={{width:100*(items.length-numbers.length)/(items.length||1)+'%'}}/></span>
      </div>
      <div className="grid grid-cols-4 gap-2 md:grid-cols-8 md:gap-y-3">{items.map(i=><label key={i.id}
        className="flex min-h-12 cursor-pointer items-center justify-center gap-1 rounded-xl bg-secondary text-sm font-semibold has-[:checked]:bg-primary has-[:checked]:text-primary-foreground md:min-h-14 md:tabular-nums">
        <ChoiceInput type="checkbox" name="missed" value={i.id} checked={missed.has(i.id)}
          onChange={e=>{
            const next=new Set(missed)
            if(e.target.checked)next.add(i.id)
            else next.delete(i.id)
            setMissed(next)
          }}/>{i.test_number}번
      </label>)}</div>
      <ActionControl treatment="primary" type="button" className="mt-4 min-h-[52px] w-full rounded-[15px] bg-primary font-bold text-primary-foreground"
        onClick={()=>setConfirm(true)}>{numbers.length?'오답 '+numbers.length+'개 확인':'모두 맞았어요'}</ActionControl>
    </fieldset>
    {confirm&&<>
      <div className="rounded-[20px] bg-secondary p-5">
        <b className="text-xl">정답 {items.length-numbers.length} / {items.length}개</b>
        <p className="mt-2 text-sm">{numbers.length?'틀린 번호 · '+numbers.join(', ')+'번':'모두 정답으로 기록돼요.'}</p>
      </div>
      <p className="text-sm text-muted-foreground">저장하면 최초 결과는 수정할 수 없어요. 이어서 오답과 맞힌 단어 일부로 확인시험을 봐요.</p>
      <ActionControl className="min-h-11 font-semibold" type="button" onClick={()=>setConfirm(false)}>번호 다시 선택</ActionControl>
    </>}
  </ActionForm>
}
