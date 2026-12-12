'use client'
import { useState } from 'react'
import { ActionForm } from './action-form'
import { getDefaultMockExamPoints, getDefaultMockExamQuestionType, MOCK_EXAM_TYPE_OPTIONS } from '@/lib/mock-exam'

export function ExamKeyForm({classId,weekId}:{classId:string;weekId:string}){
  const [size,setSize]=useState(12)
  return <details><summary className="cursor-pointer font-bold">새 시험 정답표 등록</summary>
    <ActionForm fields={{op:'exam',classId,weekId,size:String(size)}} label="정답표 확정하고 응시 열기">
      <label>시험 이름 <input name="title" required maxLength={120} placeholder="주간 하프 A형 1회"/></label>
      <label>형식 <select value={size} onChange={e=>setSize(Number(e.target.value))}><option value={12}>하프 · 12문항</option><option value={45}>풀 · 45문항</option></select></label>
      <p className="text-sm">공개한 정답표는 이 회차의 채점 기준으로 보관합니다.</p>
      <table key={size}><thead><tr>{['번호','정답','배점','유형'].map(label=><th key={label}>{label}</th>)}</tr></thead>
        <tbody>{Array.from({length:size},(_,i)=><tr key={i}><th>{i+1}</th>
          <td><select required name={'answer'+i} aria-label={(i+1)+'번 정답'} defaultValue=""><option value="">선택</option>{[1,2,3,4,5].map(n=><option key={n}>{n}</option>)}</select></td>
          <td><select name={'points'+i} aria-label={(i+1)+'번 배점'} defaultValue={size===45?getDefaultMockExamPoints(i+1):2}><option>2</option><option>3</option></select></td>
          <td><input name={'type'+i} aria-label={(i+1)+'번 유형'} list="course-types" required maxLength={40} defaultValue={size===45?getDefaultMockExamQuestionType(i+1):''} className="w-28"/></td>
        </tr>)}</tbody></table><datalist id="course-types">{MOCK_EXAM_TYPE_OPTIONS.map(t=><option key={t}>{t}</option>)}</datalist>
    </ActionForm></details>
}
