'use client'
import { ActionControl } from '@/components/ui/interaction'

import {useEffect,useState} from 'react'
import {CircleHelp} from 'lucide-react'
import type {Step} from 'react-joyride'
import {GuidedTour} from '@/components/guided-tour'

const lessons={
  answers:[
    ['choice','번호에 맞춰 답을 선택하세요','종이 시험지의 답을 ①~⑤ 중에서 누르세요. 다른 번호를 누르면 바뀌어요.'],
    ['count','빈칸을 확인하세요','입력한 문항 수를 확인하세요. 빈칸 개수를 누르면 첫 미입력 문항으로 이동해요.'],
    ['check','제출 전에 검토하세요','이 버튼을 누르면 답안 전체를 확인할 수 있어요. 아직 제출되지 않아요.'],
  ],
  confirm:[
    ['edit','수정할 번호를 누르세요','답이 잘못된 문항을 눌러 고치세요. 빈칸으로 남긴 문항은 오답으로 채점돼요.'],
    ['send','마지막으로 확인하세요','최종 제출 후에는 답을 바꿀 수 없어요. 제출 완료 표시와 점수를 확인하세요.'],
  ],
  notes:[
    ['record','시험별 오답 확인','시험을 여러 번 봤다면 회차를 선택하세요. 처음 틀린 문제는 복습 후에도 남아요.'],
    ['answer','내 답과 정답 비교','문항 번호 옆에서 내 답과 정답을 비교하세요. 해설 자료가 있는 시험에는 해설 보기 버튼이 표시돼요.'],
    ['explain','해설 보기','문항 옆의 해설 보기를 누르면 내 답과 정답을 비교하고 풀이를 읽을 수 있어요.'],
    ['practice','한 문제씩 연습하기','다시 풀어 맞히면 복습률이 올라가요. 최초 점수는 바뀌지 않아요.'],
    ['remaining','남은 오답 다시 풀기','아직 맞히지 못한 문제만 모아서 풀 수 있어요.'],
  ],
}
type Lesson=keyof typeof lessons

export function StudentTaskTour({reader,lesson,paused=false}:{reader:string;lesson:Lesson;paused?:boolean}){
  const [steps,setSteps]=useState<Step[]>([])
  const key='edunote:task-guide:v1:'+reader+':'+lesson
  useEffect(()=>{
    if(paused)return
    const timer=window.setTimeout(()=>{
      try{
        if(!reader || localStorage.getItem(key) || document.querySelector('dialog[open],[aria-modal="true"]'))return
        if(lesson==='confirm' && localStorage.getItem(key.replace(/:confirm$/,':answers'))==='skipped')return
        setSteps(taskSteps(lesson))
      }catch{ /* Manual help is still available. */ }
    },350)
    return ()=>window.clearTimeout(timer)
  },[key,lesson,reader,paused])
  return <>
    <ActionControl treatment="surface" type="button" disabled={paused} onClick={()=>setSteps(taskSteps(lesson))}
      className="inline-flex min-h-11 items-center justify-self-end gap-1.5 rounded-xl px-2 text-sm font-semibold text-[var(--share-blue-deep)]">
      <CircleHelp aria-hidden size={16}/>{lesson==='notes'?'오답노트 사용법':'답안 제출 방법'}
    </ActionControl>
    {steps.length>0&&<GuidedTour steps={steps} onEnd={status=>{
      try{localStorage.setItem(key,status)}catch{ /* Storage disabled. */ }
      setSteps([])
    }}/>}
  </>
}

function taskSteps(lesson:Lesson):Step[]{
  return lessons[lesson].flatMap(([id,title,content])=>{
    const target=Array.from(document.querySelectorAll<HTMLElement>('[data-study-guide="'+id+'"]')).find(el=>el.getClientRects().length)
    return target?[{target,title,content}]:[]
  })
}
