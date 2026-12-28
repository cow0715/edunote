import { Input as FieldInput } from '@/components/ui/input'
import { useRef } from 'react'
import { ArrowUpNarrowWide, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

const normalize=(value:string)=>value.normalize('NFC').replace(/\s/g,'').toLowerCase()

export function searchRoster<T>(rows:T[],query:string,name:(row:T)=>string,first?:(row:T)=>boolean){
  const term=normalize(query)
  const matches=term?rows.filter(row=>normalize(name(row)).includes(term)):rows
  if(!first)return matches
  return [...matches.filter(first),...matches.filter(row=>!first(row))]
}

export function RosterSearch({query,onChange,count,priority,onPriority}:{
  query:string;onChange:(value:string)=>void;count:number;priority:boolean;onPriority?:(next:boolean)=>void
}){
  const input=useRef<HTMLInputElement>(null)
  return <div className="flex flex-wrap items-center gap-2">
    <div className="flex min-h-12 min-w-0 flex-[1_1_145px] items-center rounded-xl bg-muted pl-3 focus-within:ring-2 focus-within:ring-ring">
      <Search aria-hidden className="mr-2 size-5 shrink-0 text-muted-foreground"/>
      <FieldInput ref={input} type="text" role="searchbox" aria-label="학생 이름 검색" placeholder="학생 이름 검색"
        className="min-w-0 flex-1 bg-transparent text-base outline-none md:text-sm" value={query}
        onChange={event=>onChange(event.target.value)}
        onKeyDown={event=>{if(event.key==='Escape'&&query){event.stopPropagation();onChange('')}}}/>
      {query&&<Button type="button" size="icon" variant="ghost" className="size-11" aria-label="검색어 지우기"
        onClick={()=>{onChange('');input.current?.focus()}}><X aria-hidden/></Button>}
    </div>
    {onPriority&&<Button type="button" variant="ghost" aria-pressed={priority}
      className="min-h-12 gap-1.5 px-2 text-[13px] aria-pressed:bg-primary/10 aria-pressed:text-[var(--share-blue-deep)]" onClick={()=>onPriority(!priority)}><ArrowUpNarrowWide aria-hidden/>미기록 먼저</Button>}
    {query.trim()&&<span role="status" className="w-full text-sm text-muted-foreground">검색 결과 {count}명</span>}
  </div>
}
