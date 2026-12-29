'use client'
import { ChoiceInput } from '@/components/ui/interaction'

import {useState} from 'react'
import {ActionForm} from './action-form'

export function HomeworkChecklist({tasks,fields,completed,staff=false}:{
  tasks:string[];fields:Record<string,string>;completed:string[];staff?:boolean
}){
  const [marked,setMarked]=useState(()=>new Set(completed))
  const changed=tasks.some(item=>marked.has(item)!==completed.includes(item))
  const count=tasks.filter(item=>marked.has(item)).length
  const updating=fields.revision!==undefined
  return <ActionForm fields={{...fields,taskVersion:JSON.stringify(tasks),op:staff?'correctHomework':'studentHomework'}}
    disabled={updating&&!changed} label={staff?'수정 저장':updating?'추가 완료 저장':'과제 체크 제출'}>
    {!staff&&<div className="grid gap-3 rounded-2xl bg-muted p-4">
      <div className="flex items-center justify-between text-sm font-semibold" aria-live="polite"><span>과제 {count} / {tasks.length}</span><span>{tasks.length-count}개 남음</span></div>
      <div className="h-2 rounded-full bg-background"><div className="h-full rounded-full bg-primary" style={{width:count*100/(tasks.length||1)+'%'}}/></div>
    </div>}
    <p className="text-sm text-muted-foreground">{staff?'완료 표시를 추가하거나 해제할 수 있어요.':updating?'새로 마친 과제를 체크해 주세요. 기존 완료 항목은 선생님이 수정할 수 있어요.':'완료한 과제에 체크해 주세요. 남은 과제는 제출 후에도 추가로 체크할 수 있어요.'}</p>
    {tasks.map(item=>{
      const locked=!staff&&completed.includes(item)
      return <label key={item} className="flex min-h-12 items-center gap-3 rounded-xl border px-4 py-2">
        <ChoiceInput type="checkbox" className="size-5 shrink-0 accent-primary" disabled={locked}
          name="doneTask" value={item} checked={marked.has(item)} onChange={event=>{
            const next=new Set(marked)
            if(event.target.checked) next.add(item)
            else next.delete(item)
            setMarked(next)
          }}/>
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{item}</span>
        {locked&&<span className="text-sm text-muted-foreground">완료</span>}
      </label>
    })}
  </ActionForm>
}
