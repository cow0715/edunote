'use client'


import { useState, type ReactNode } from 'react'
import { LearningLogFields } from './learning-log'
import { ActionForm } from './action-form'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'

export function StudentList({rows}:{rows:{id:string;name:string;record:ReactNode;group:string}[]}) {
  const [query,setQuery]=useState('')
  const [group,setGroup]=useState('전체')
  const groups=['전체','미접수','미제출','미완료','완료']
  const filtered=rows.filter(row=>row.name.includes(query.trim())&&(group==='전체'||row.group===group))
  return <div className="grid gap-2">
    <div role="group" aria-label="숙제 확인 상태" className="flex flex-wrap gap-1.5">
      {groups.map(g=><button type="button" key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}
        className="min-h-10 rounded-xl bg-secondary px-3 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground">
        {g} {g==='전체'?rows.length:rows.filter(row=>row.group===g).length}</button>)}
    </div>
    <Input aria-label="학생 이름 검색" placeholder="학생 이름을 검색하세요" value={query} onChange={e=>setQuery(e.target.value)}/>
    {!filtered.length&&<p>{rows.length?'조건에 맞는 학생이 없어요.':'먼저 반에 학생을 추가해 주세요.'}</p>}
    {rows.map(row=><div key={row.id} hidden={!filtered.includes(row)}>{row.record}</div>)}
  </div>
}

export function SheetEntry({fields,name,submitted,blank,label,children}:{
  fields:Record<string,string>;name:string;submitted:boolean;blank:boolean;label:string;children:ReactNode
}){
  const [choice,setChoice]=useState(submitted?'yes':'')
  return <ActionForm onSaved={()=>toast.success(name+' 학생의 숙제 기록을 저장했습니다.')} fields={fields} label={name+' · '+(!submitted&&choice==='yes'?'숙제지 저장':label)} disabled={!choice}>
    {!submitted&&<fieldset className="grid grid-cols-2 gap-2">
      <legend className="mb-2 font-semibold">{name} 학생이 숙제지를 냈나요?</legend>
      {['yes','no'].map(v=><label key={v} className="cursor-pointer rounded-xl border p-3 text-center has-[:checked]:border-primary has-[:checked]:bg-muted">
        <input type="radio" name="submitted" value={v} required checked={choice===v} onChange={()=>setChoice(v)}/> {v==='yes'?'냈어요':'안 냈어요'}
      </label>)}
    </fieldset>}
    {submitted&&<input type="hidden" name="submitted" value="yes"/>}
    <fieldset hidden={choice!=='yes'} disabled={choice!=='yes'}>{blank?<LearningLogFields/>:children}</fieldset>
    {choice==='no'&&<p>미제출로 마감하면 추가 접수할 수 없어요. 알림 대상에 포함됩니다.</p>}
  </ActionForm>
}
