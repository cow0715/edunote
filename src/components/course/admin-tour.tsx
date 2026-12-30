'use client'
import { ActionControl } from '@/components/ui/interaction'

import {useEffect, useState} from 'react'
import {CircleHelp} from 'lucide-react'
import type {Step} from 'react-joyride'
import {GuidedTour} from '@/components/guided-tour'

const guides = {
  list:[
    ['create','먼저 수업을 만드세요','반 이름과 수업 기간, 요일을 입력하세요. 이미 만든 반이 있다면 바로 목록에서 선택하세요.'],
    ['search','수업 찾기','이름으로 반을 검색하세요. 보관한 반은 수업 상태에서 전체를 선택하면 보여요.'],
    ['open','반 상세로 이동','반을 누르면 출석·등록 QR과 수업 일정이 나와요. 날짜를 선택하면 해당 주차를 준비할 수 있어요.'],
    ['students','학생 관리','학생 정보를 조회하고 수강 중인 반을 확인하세요.'],
    ['alerts','알림 관리','발송 조건과 수신 대상을 확인하세요. 학부모 가입 안내는 학생 관리의 카카오 가입 현황에서 직접 보내세요.'],
    ['list-help','가이드 다시 보기','반 상세, 주차 홈, 모의고사 화면에서도 사용법을 누르면 해당 화면의 안내를 다시 볼 수 있어요.'],
  ],
  classroom:[
    ['qr','출석과 등록을 QR 하나로','반 QR 하나로 출석과 신규 가입을 받아요. 수강 시작일은 가입일에 맞춰 자동으로 정해져요.'],
    ['members','학생 명단 관리','명단을 펼치면 학생을 추가하거나 퇴원 처리할 수 있어요. 계정과 초대는 학생 관리에서 확인하세요.'],
    ['add','중간에 합류한 학생','학생을 추가하고 수강 시작일을 확인하세요. 개인 가입 안내는 학생 관리에서 확인할 수 있어요.'],
    ['calendar','수업일 선택','수업 일정에서 날짜를 누르면 주차 홈이 열려요. 시험 준비와 출석 체크를 여기서 시작하세요.'],
  ],
  week:[
    ['progress','지금 할 일 확인','시험 등록과 제출 상태에 따라 다음 할 일이 바뀌어요. 안내 아래의 버튼으로 진행하세요.'],
    ['prepare','시험 준비','모의고사 카드를 눌러 시험을 등록하세요. 단어시험이 없는 날은 단어시험을 비워 두세요.'],
    ['attendance','출석 체크','출석을 기록하고 저장하세요. 결석생은 제출 대상에서 제외돼요.'],
    ['roster','학생별 현황','미입력 학생을 확인하고 점수를 누르면 상세 결과가 열려요. 전원 제출 후 위 가이드에서 입력을 마감하세요.'],
  ],
  mock:[
    ['register','모의고사 등록','수업에 사용할 시험과 정답표를 확인하세요. 해설을 제공하려면 해설이 포함된 시험을 선택하세요.'],
    ['policy','답안 입력 시작','현재 상태가 입력 가능이면 바로 제출할 수 있어요. 닫혀 있다면 입력 설정을 열어 모의고사를 시작하세요.'],
    ['submitted','제출 확인','제출 수와 학생별 결과를 확인하세요. 제출 즉시 자동채점되고 학생 본인에게 결과가 보여요.'],
    ['policy','전원 제출 후 마감','주차 홈에서 미입력 학생을 확인한 뒤 모의고사를 마감하세요. 학부모 공개 범위도 확인하세요.'],
    ['review','오답 복습률','최초 오답 중 다시 풀어 맞힌 비율이에요. 마감 후에도 복습할 수 있고 최초 점수는 유지돼요.'],
  ],
}
type Page=keyof typeof guides

export function adminSteps(page:Page):Step[]{
  return guides[page].flatMap<Step>(([id,title,content])=>{
    const target=document.querySelector<HTMLElement>('[data-admin-tour="'+id+'"]')
    if(target?.getClientRects().length)return [{target,title,content}]
    if(page==='mock' && (id==='submitted'||id==='review')){
      return [{target:'[data-admin-tour="mock-help"]',title,content:'등록 후 학생별 제출 · 채점 결과에서 확인하세요. '+content}]
    }
    return []
  })
}

export function AdminTour({page}:{page:Page}){
  const [steps,setSteps]=useState<Step[]>([])
  useEffect(()=>{
    const reader=document.getElementById('admin-content')?.dataset.tourReader
    if(!reader)return
    const key='edunote:teacher-tour:v1:'+reader+':'+page
    const timer=window.setTimeout(()=>{
      try {
        if(localStorage.getItem(key) || document.querySelector('dialog[open],[aria-modal="true"],[role="alertdialog"]') ||
          document.activeElement?.matches('input,textarea,select,[contenteditable=true]'))return
        const visible=adminSteps(page)
        if(!visible.length)return
        localStorage.setItem(key,'seen')
        setSteps(visible)
      } catch { /* Manual replay remains available without storage. */ }
    },450)
    return ()=>window.clearTimeout(timer)
  },[page])
  return <>
    <ActionControl treatment="surface" type="button" data-admin-tour={page+'-help'} onClick={()=>setSteps(adminSteps(page))}
      className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-primary hover:bg-muted print:hidden">
      <CircleHelp className="size-4" aria-hidden/>사용법
    </ActionControl>
    {steps.length>0 && <GuidedTour steps={steps} onEnd={()=>setSteps([])}/>}
  </>
}
