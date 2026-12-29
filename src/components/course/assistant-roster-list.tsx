'use client'
import { ActionControl } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'

import {useState, type ReactNode} from 'react'
import {RosterSearch,searchRoster} from '@/components/attendance/roster-search'

type Item={id:string; name:string; linked:boolean; content:ReactNode}

export function AssistantRosterList({items}:{items:Item[]}){
  const [query,setQuery]=useState('')
  const [onlyUnlinked,setOnlyUnlinked]=useState(false)
  const unlinked=items.filter(item=>!item.linked)
  const visible=searchRoster(onlyUnlinked?unlinked:items,query,item=>item.name)
  const shown=new Set(visible.map(item=>item.id))
  if(!items.length)return <ViewStatus className="py-8 text-center text-muted-foreground">등록된 학생이 없습니다.</ViewStatus>
  return <section aria-label="학생 목록">
    <RosterSearch query={query} onChange={setQuery} count={visible.length} priority={false}/>
    <div className="flex flex-wrap gap-2 border-b py-2">
      <ActionControl className="min-h-11 rounded-xl px-3 font-semibold aria-pressed:bg-muted" aria-pressed={!onlyUnlinked} onClick={()=>setOnlyUnlinked(false)}>전체 {items.length}명</ActionControl>
      <ActionControl className="min-h-11 rounded-xl px-3 font-semibold aria-pressed:bg-muted" aria-pressed={onlyUnlinked} onClick={()=>setOnlyUnlinked(true)}>가입 확인 필요 {unlinked.length}명</ActionControl>
    </div>
    {!visible.length&&<p className="py-8 text-center text-muted-foreground">{query.trim()?'조건에 맞는 학생이 없습니다.':'모든 학생의 가입이 확인됐습니다.'}</p>}
    {/* Keep open forms mounted when a search temporarily hides them. */}
    {items.map(item=><div key={item.id} hidden={!shown.has(item.id)} className="border-b">{item.content}</div>)}
  </section>
}
