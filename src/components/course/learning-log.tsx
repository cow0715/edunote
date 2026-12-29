'use client'
import { ChoiceInput } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { Textarea as FieldTextarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'

import { useState } from 'react'
import { Button } from '@/components/ui/button'

export type LearningLog = {
  days: { date:string; duration:string; graded:string; review:string }[]
  correct:string; longest:string; reason:string; teacher:string
  questions:{number:string; text:string; answer:string}[]
}

export function LearningLogFields(){
  const [days,setDays]=useState<string[]>(['','','','',''])
  const [questions,setQuestions]=useState(0)
  return <div className="grid min-w-0 gap-2 [&_input:not([type=radio])]:min-h-11 [&_input:not([type=radio])]:min-w-0 [&_select]:min-h-11 max-sm:[&_input]:text-base max-sm:[&_select]:text-base max-sm:[&_textarea]:text-base">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">어디까지 했나요?</h3>
      <Button type="button" size="sm" className="min-h-11" variant="outline" onClick={()=>setDays(days.map(()=> '완료'))}>5일 모두 완료</Button>
    </div>
    {days.map((value,i)=><fieldset key={i} className="grid min-w-0 grid-cols-[1.1fr_1fr_1.1fr] items-center gap-1.5 sm:grid-cols-[1fr_6rem_6rem]">
      <legend className="sr-only">{i+1}일차 숙제</legend>
      <span><strong>{i+1}일차</strong> <span className="block text-xs text-muted-foreground sm:inline">{i*5+1}~{i*5+5}번</span></span>
      {['완료','미완료'].map(option=><label key={option} className="flex min-h-11 cursor-pointer items-center justify-center gap-1 rounded-xl border has-[:checked]:border-primary has-[:checked]:bg-muted">
        <ChoiceInput type="radio" required name={'dayStatus'+i} value={option} checked={value===option}
          onChange={()=>setDays(days.map((v,j)=>j===i?option:v))}/> {option}
      </label>)}
    </fieldset>)}
    <p role="status" className="text-sm text-muted-foreground">{days.filter(Boolean).length} / 5일 확인 · 미완료 {days.filter(d=>d==='미완료').length}일</p>
    {Array.from({length:questions},(_,i)=><fieldset key={i} className="grid min-w-0 gap-2 rounded-xl border p-3">
      <legend>질문 {i+1}</legend>
      <label>문항 번호 <FieldInput name={'number'+i} inputMode="numeric" type="number" min="1" max="25" required className="w-20"/></label>
      <label>질문 내용<FieldTextarea required name={'text'+i} maxLength={900} className="block w-full rounded-lg border p-2"/></label>
      <label>답변 (선택)<FieldTextarea name={'answer'+i} maxLength={1000} className="block w-full rounded-lg border p-2"/></label>
    </fieldset>)}
    <div className="flex flex-wrap gap-2 [&_button]:min-h-11 [&_button]:px-2">
      {questions<3&&<Button type="button" variant="outline" onClick={()=>setQuestions(questions+1)}>+ 질문 추가</Button>}
      {questions>0&&<Button type="button" variant="ghost" onClick={()=>setQuestions(questions-1)}>마지막 질문 삭제</Button>}
    </div>
    <details>
      <summary className="min-h-11 cursor-pointer content-center font-medium">풀이 시간 · 채점 · 선생님 메모 (선택)</summary>
      <div className="grid min-w-0 gap-3 [&_input]:block [&_input]:w-full [&_label]:min-w-0">
        {days.map((_,i)=><fieldset key={i} className="grid min-w-0 gap-2 rounded-xl border p-3 sm:grid-cols-2">
          <legend>{i+1}일차</legend>
          <label>푼 날<FieldInput name={'date'+i} type="date"/></label>
          <label>걸린 시간<FieldInput name={'duration'+i} maxLength={40} placeholder="예: 18분"/></label>
          <label>채점 <NativeSelect name={'graded'+i}><option value="">미기입</option><option>완료</option><option>미완료</option></NativeSelect></label>
          <label>다시 볼 문항<FieldInput name={'review'+i} maxLength={80}/></label>
        </fieldset>)}
        <label>맞힌 문항 수 (25개 중)<FieldInput type="number" min="0" max="25" name="correct"/></label>
        <label>가장 오래 걸린 문항<FieldInput name="longest" type="number" min="1" max="25"/></label>
        <label>이유<FieldInput name="reason" maxLength={500}/></label>
        <label>선생님 확인<FieldInput name="teacher" maxLength={300}/></label>
      </div>
    </details>
  </div>
}

export function SavedLearningLog({log,questions}:{log:LearningLog;questions:{title:string;staff_note:string|null}[]}){
  return <details><summary className="min-h-11 content-center">접수한 학습 기록 보기</summary>
    {log.days.map((d,i)=><p key={i}>Day {i+1} · {d.date||'날짜 미기입'} · {d.duration||'시간 미기입'} · 채점 {d.graded||'미기입'} · 다시 볼 문항 {d.review||'—'}</p>)}
    <p>맞힌 문항 {log.correct||'—'} / 25</p>
    {log.questions.map((q,i)=>{
      const title=q.number+'번 · '+q.text
      const matches=questions.filter(item=>item.title===title)
      const answer=matches.length===1?matches[0].staff_note:q.answer
      return <p key={i}>{title} · 답변 {answer||(matches.length>1?'질문 답변 탭에서 확인':'대기')}</p>
    })}
    <p>가장 오래 걸린 문항 {log.longest||'—'} · {log.reason}</p><p>선생님 확인 · {log.teacher||'—'}</p>
  </details>
}
