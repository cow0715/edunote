'use client'

import { useState, type ReactNode } from 'react'
import { LearningLogFields } from './learning-log'
import { ActionForm } from './action-form'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'

export function StudentList({rows}:{rows:{id:string;name:string;record:ReactNode}[]}) {
  const [query,setQuery]=useState('')
  const filtered=rows.filter(row=>row.name.includes(query.trim()))
  return <div className="grid gap-2">
    <Input aria-label="학생 이름 검색" placeholder="학생 이름을 검색하세요" value={query} onChange={e=>setQuery(e.target.value)}/>
    {!filtered.length&&<p>{rows.length?'이름을 다시 확인해 주세요.':'먼저 반에 학생을 추가해 주세요.'}</p>}
    {rows.map(row=><div key={row.id} hidden={!filtered.includes(row)}>{row.record}</div>)}
  </div>
}

export function SheetEntry({fields,name,submitted,blank,label,children}:{
  fields:Record<string,string>;name:string;submitted:boolean;blank:boolean;label:string;children:ReactNode
}){
  const [choice,setChoice]=useState(submitted?'yes':'')
  return <ActionForm onSaved={()=>toast.success(name+' 학생의 숙제 기록을 저장했습니다.')} fields={fields} label={name+' · '+label} disabled={!choice}>
    {!submitted&&<fieldset className="grid grid-cols-2 gap-2">
      <legend className="mb-2 font-semibold">{name} 학생이 숙제지를 냈나요?</legend>
      {['yes','no'].map(v=><label key={v} className="cursor-pointer rounded-xl border p-3 text-center has-[:checked]:border-primary has-[:checked]:bg-muted">
        <input type="radio" name="submitted" value={v} required checked={choice===v} onChange={()=>setChoice(v)}/> {v==='yes'?'냈어요':'안 냈어요'}
      </label>)}
    </fieldset>}
    {submitted&&<input type="hidden" name="submitted" value="yes"/>}
    <fieldset hidden={choice!=='yes'} disabled={choice!=='yes'}>{blank?<LearningLogFields/>:children}</fieldset>
    {choice==='no'&&<p>미제출로 저장합니다. 숙제 확인 알림 대상이 됩니다.</p>}
  </ActionForm>
}
