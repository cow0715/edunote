'use client'
import { ActionControl } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'
import {useState,useTransition} from 'react'
import {Button} from '@/components/ui/button'
import {Input} from '@/components/ui/input'
import {retryValues,type RetryKind} from '@/lib/retry-settings'
import {retrySettings} from './retry-actions'
import {TalkExample} from './talk-preview'

export function RetryPanel({classId,weekId,kind,title,rows}:{classId:string;weekId:string;kind:RetryKind;title:string;rows:{id:string;name:string;wrong:number;round?:number}[]}){
  const [data,setData]=useState<Awaited<ReturnType<typeof retrySettings>>>()
  const [open,setOpen]=useState(false)
  const [busy,start]=useTransition()
  const [deadline,setDeadline]=useState('')
  const [range,setRange]=useState('')
  const [student,setStudent]=useState('')
  const [message,setMessage]=useState('')
  const person=rows.find(r=>r.id===student)??rows[0]
  function load(save=false){
    setMessage('')
    start(async()=>{
      try{
        const result=await retrySettings(classId,weekId,kind,save?{deadline:deadline||undefined,range:range.trim()||undefined}:undefined)
        setData(result)
        setDeadline(result.saved.deadline??'')
        setRange(result.saved.range??'')
        if(save)setMessage('이 주차에 적용했어요.')
      }catch{setMessage('수업일과 응시 기한을 확인하고 다시 시도해 주세요.')}
    })
  }
  const due=deadline||data?.automatic||''
  return <section className="min-w-0 rounded-xl border px-3 text-sm">
    <ActionControl type="button" disabled={busy} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between font-medium" onClick={()=>{if(!open&&!data)load();setOpen(!open)}}>
      알림톡 문구 미리보기<span>{busy?'처리 중…':open?'접기':'열기'}</span>
    </ActionControl>
    {open&&<div className="grid gap-3 pb-3">
      {data&&<fieldset disabled={busy} className="grid min-w-0 gap-3" onChange={()=>setMessage('')}>
        <p className="text-muted-foreground">수업일 {data.date} · 이번 주차 {kind==='mock'?'모의고사':'단어시험'}에만 적용돼요.</p>
        {kind==='vocab'&&<label>시험 범위<Input maxLength={80} placeholder={title} value={range} onChange={e=>setRange(e.target.value)}/><small>비워두면 시험 제목을 사용해요.</small></label>}
        <p className="text-sm text-muted-foreground">예시 시각은 제출이나 복습을 제한하지 않아요. 알림이 예약되지 않아요.</p><label>예시 시각 (한국 시간)<Input type="datetime-local" className="min-w-0 w-full" min={data.date+'T00:00'} value={due} onChange={e=>setDeadline(e.target.value)}/></label>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {deadline?<Button variant="secondary" onClick={()=>setDeadline('')}>예시 시각으로 복원</Button>:<span>예시 시각 적용 중</span>}
          <Button disabled={due<data.date} onClick={()=>load(true)}>이번 주차에 저장</Button>
        </div>
      </fieldset>}
      {message&&<p role="status">{message}</p>}
      {data&&(person?<div className="min-w-0 border-t pt-3">
        <label>재시험 대상 <NativeSelect className="min-h-11 max-w-full rounded-xl border bg-background px-2" value={person.id} onChange={e=>setStudent(e.target.value)}>
          {rows.map(r=><option key={r.id} value={r.id}>{r.name} · 오답 {r.wrong}개</option>)}
        </NativeSelect></label>
        <TalkExample id={kind} rule={data.rule} values={{...retryValues(person.name,person.wrong,title,data.week,due,range),재시험차수:String(person.round??1)}}/>
        <p className="text-center text-xs text-muted-foreground">학생용 미리보기 · 실제 발송되지 않아요.</p>
      </div>:<p>현재 재시험 대상이 없어요.</p>)}
    </div>}
  </section>
}
