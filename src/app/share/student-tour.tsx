'use client'

import {useEffect, useState} from 'react'
import type {Step} from 'react-joyride'

import {GuidedTour} from '@/components/guided-tour'
const steps: Step[] = [
  ['home','홈에서 시작해요','이번 주 시험과 숙제를 확인하세요. 끝낸 일에는 완료 표시가 생겨요.'],
  ['score','모의고사 답안 제출','선생님이 입력을 열면 시험에서 답을 선택하고 제출하세요. 제출 전 번호를 한 번 더 확인하세요.'],
  ['lessons','수업 자료와 숙제','주차를 선택하면 자료와 영상을 볼 수 있어요. 숙제는 끝낸 항목부터 체크하세요.'],
  ['analysis','오답노트와 복습','분석에서 오답노트를 열어 해설을 확인하세요. 다시 풀어 맞히면 복습률이 올라가요.'],
  ['questions','선생님께 질문하기','모르는 내용은 질문에 남겨 주세요. 이 가이드는 오른쪽 위 프로필에서 다시 볼 수 있어요.'],
].map(([id,title,content])=>({
  target:'[data-tour="'+id+'"]', title, content, placement:'top', isFixed:true,
}))

export function useStudentTour(reader?:string, auto=false) {
  const key=reader ? 'edunote:student-tour:v1:'+reader : ''
  const [session,setSession]=useState({key:'',run:false})
  useEffect(()=>{
    if(!key || !auto || session.key===key)return
    const timer=window.setTimeout(()=>{
      let seen=false
      try { seen=!!localStorage.getItem(key) } catch { /* Storage may be blocked. */ }
      setSession({key,run:!seen && !document.querySelector('dialog[open], [aria-modal="true"]')})
    },0)
    return ()=>window.clearTimeout(timer)
  },[auto,key,session.key])
  const run=!!key && session.key===key && session.run
  return {
    busy:run || (!!key && auto && session.key!==key),
    replay:key ? ()=>setSession({key,run:true}) : undefined,
    tour:run && <GuidedTour fixed steps={steps} onEnd={status=>{
      try { localStorage.setItem(key,status) } catch { /* Keep dismissal in memory. */ }
      setSession({key,run:false})
    }}/>
  }
}
