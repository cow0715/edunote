'use client'
import { ChoiceInput } from '@/components/ui/interaction'

import {useRef,useState} from 'react'
import {courseSignupReadiness,signupHistory,sendSelectedGuardian} from '@/components/course/signup-alimtalk-actions'
import {SignupStatus} from './signup-status'
import type {SignupHistory} from '@/lib/signup-history'
import {InvitePreview} from './invite-preview'
import {Button} from '@/components/ui/button'
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog'
import {uniqueGuardians,type GuardianTarget} from '@/lib/guardian-targets'


const key=(row:GuardianTarget)=>row.id+':'+row.role

export function GuardianBatch({targets,classId}:{targets:GuardianTarget[];classId:string}){
  const [list,setList]=useState<GuardianTarget[]|null>(null)
  const [picked,setPicked]=useState<string[]>([])
  const [phase,setPhase]=useState<'select'|'review'|'sending'|'done'>('select')
  const [results,setResults]=useState<Record<string,string>>({})
  const [history,setHistory]=useState<SignupHistory|null>()
  const [preview,setPreview]=useState<string>()
  const request=useRef(0)
  const reviewId=useRef(0)
  const lock=useRef(false)
  const rows=list??[]
  const available=rows.filter(row=>history&&!history[key(row)]?.blocked)
  const selected=available.filter(row=>picked.includes(key(row)))
  const recipients=uniqueGuardians(selected)
  const choosing=phase==='select'
  const busy=phase==='sending'
  const all=available.length>0&&available.length===selected.length

  const failed=recipients.filter(r=>results[key(r)]?.endsWith('접수 실패'))
  const accepted=Object.values(results).filter(note=>/(접수|전달) 완료$/.test(note)).length
  async function review(){
    const first=recipients[0]
    if(!first)return
    setPhase('review')
    setPreview(undefined)
    const current=++reviewId.current
    try{
      const result=await courseSignupReadiness(classId,first.id,[first.role])
      if(reviewId.current===current)setPreview(result?.ready?result.invitation.parent||'':'')
    }catch{if(reviewId.current===current)setPreview('')}
  }
  async function send(){
    if(lock.current||phase!=='review'||!recipients.length)return
    lock.current=true
    setPhase('sending')
    for(const row of recipients){
      let note:string
      try{note=await sendSelectedGuardian(classId,row.id,row.role,row.phone)}
      catch{note='결과 확인 필요 · 발송 이력을 확인하세요'}
      setResults(prev=>({...prev,[key(row)]:note}))
    }
    setPhase('done')
  }
  function loadHistory(){
      const current=++request.current
      setHistory(undefined)
      void signupHistory().then(h=>{if(current===request.current)setHistory(h)}).catch(()=>{if(current===request.current)setHistory(null)})
  }
  return <>
    <Button variant="outline" className="min-h-11" onClick={()=>{
      lock.current=false
      loadHistory()
      setList(targets)
      setPicked([])
      setResults({})
      setPhase('select')
    }}>보호자 가입 안내 일괄 발송</Button>
    <Dialog open={!!list} onOpenChange={v=>{if(!v&&!busy)setList(null)}}>
      <DialogContent showCloseButton={!busy} className="left-auto right-0 top-0 h-dvh max-w-full translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 rounded-none p-0 sm:max-w-[480px] [&_[data-slot=dialog-close]]:size-11 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:place-items-center">
        <header className="border-b p-5 pr-12">
          <DialogTitle>{choosing?'보호자 가입 안내':phase==='review'?'받는 분 확인':busy?'알림톡 발송 중':'발송 결과'}</DialogTitle>
          <DialogDescription className="mt-2">{choosing?'가입한 학생 '+new Set(rows.map(r=>r.id)).size+'명 · 미가입 보호자 번호 '+uniqueGuardians(rows).length+'개':busy?'완료될 때까지 이 화면을 열어 두세요.':phase==='done'?'접수 결과를 확인하세요. 실제 도착 여부는 발송 이력에서 확인해 주세요.':'학부모 리포트 로그인 안내를 알림톡으로 보냅니다. 이미 가입했거나 번호가 변경된 경우는 제외합니다.'}</DialogDescription>
        </header>
        <div key={phase} className="min-h-0 overflow-y-auto px-5">
          {phase==='review'&&recipients[0]&&<div className="py-3">{preview?<InvitePreview parent name={recipients[0].name} invitation={{parent:preview}} button="학부모 리포트 로그인"/>:<p role="status">{preview===undefined?'알림톡 불러오는 중…':'첫 번째 수신자의 가입 상태와 발송 설정을 확인한 후 다시 선택해 주세요.'}</p>}</div>}
          {phase==='done'&&<p className="py-4 font-semibold" role="status">접수 성공 {accepted} · 실패 {failed.length} · 제외 및 확인 필요 {recipients.length-accepted-failed.length}</p>}
          {choosing&&history===undefined&&<p className="py-3" role="status">발송 이력 확인 중…</p>}
          {choosing&&history===null&&<Button variant="outline" onClick={loadHistory}>발송 이력 다시 불러오기</Button>}
          {choosing&&history&&available.length<rows.length&&<p className="py-3 text-sm">기존 발송 이력 {rows.length-available.length}건은 다시 보내지 않아요.</p>}
          {!rows.length?<p className="py-8 text-sm">발송 대상이 없어요. 학생 가입 상태와 검색 조건을 확인하세요.</p>:choosing&&history&&
            <label className="sticky top-0 bg-background flex min-h-14 items-center gap-3 text-sm font-bold"><ChoiceInput type="checkbox" className="size-5" disabled={!available.length} checked={all} onChange={()=>setPicked(all?[]:available.map(key))}/>전체 선택 ({available.length})</label>}
          {(choosing?rows:recipients).map(row=>{
            const id=key(row)
            return <label key={id} className="flex min-h-16 items-center gap-3 border-t py-3 text-sm">
              {choosing&&<ChoiceInput type="checkbox" className="size-5 shrink-0" disabled={!history||history[id]?.blocked} checked={picked.includes(id)} onChange={()=>setPicked(prev=>prev.includes(id)?prev.filter(v=>v!==id):[...prev,id])}/>}
              <span className="min-w-0 break-words"><b>{row.name} · {row.label}</b>
                {!choosing&&selected.filter(s=>s.phone===row.phone&&key(s)!==id).map(s=><span key={key(s)} className="block">{s.name} · {s.label}</span>)}
                <span className="block text-muted-foreground">{row.phone.replace(/^(\d{3})(\d+)(\d{4})$/,'$1-****-$3')}</span>
                {!results[id]&&history&&<span className="block text-[13px]"><SignupStatus record={history[id]}/></span>}
                {results[id]&&<strong className="block">{results[id]}</strong>}
              </span>
            </label>
          })}
        </div>
        <footer className="border-t p-5">
          {selected.length>recipients.length&&<p className="mb-2 text-sm">같은 번호는 한 번만 보내요. 중복 {selected.length-recipients.length}건 제외</p>}
          {busy?<p role="status">{Object.keys(results).length} / {recipients.length}건 처리 중</p>:
            phase==='done'?<div className="space-y-2">{!!failed.length&&<Button variant="outline" className="w-full min-h-12" onClick={()=>{
              lock.current=false
              setList(failed)
              setPicked(failed.map(key))
              setResults({})
              setPhase('select')
            }}>실패한 {failed.length}건 다시 선택</Button>}<Button className="min-h-12 w-full" onClick={()=>setList(null)}>닫기</Button></div>:
            choosing?<Button className="min-h-12 w-full" disabled={!selected.length} onClick={review}>선택한 {recipients.length}건 확인</Button>:
            <div className="flex gap-2"><Button variant="outline" className="min-h-12" onClick={()=>setPhase('select')}>다시 선택</Button><Button className="min-h-12 flex-1" disabled={!preview} onClick={send}>{recipients.length}건 알림톡 보내기</Button></div>}
        </footer>
      </DialogContent>
    </Dialog>
  </>
}
