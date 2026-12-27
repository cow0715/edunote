'use client'

import {useEffect, useState} from 'react'
import type {Step} from 'react-joyride'

import {GuidedTour} from '@/components/guided-tour'
const steps: Step[] = [
  ['home','홈에서 시작해요','이번 주 시험과 숙제를 확인하세요. 끝낸 일에는 완료 표시가 생겨요.'],
  ['lessons','학습과 시험','주차별 숙제와 자료를 확인하고 시험을 열어 답안을 제출하세요.'],
  ['analysis','학습 기록','시험 결과와 성적 추이를 확인하고 오답을 복습하세요.'],
  ['menu','전체 메뉴','선생님께 질문하거나 클리닉 요일을 신청할 수 있어요. 오른쪽 위 프로필에서 안내를 다시 볼 수 있어요.'],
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
