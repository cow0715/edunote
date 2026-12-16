'use client'

import { createContext, useContext, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { toast } from 'sonner'
import { courseAction } from '@/app/course/actions'
import { Input } from '@/components/ui/input'
import { usePanelRefresh } from './course-panel'
import { LearningLogFields } from './learning-log'

const NextSheet = createContext<((studentId: string) => void) | null>(null)
type SheetRow = { id: string; name: string; heading: ReactNode; record: ReactNode; group: string }

export function StudentList({rows}:{rows:SheetRow[]}) {
  const [query,setQuery]=useState('')
  const [group,setGroup]=useState('전체')
  const [wide,setWide]=useState(false)
  const [selection,setSelection]=useState<string|null>(null)
  const container=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const sheets=useRef(new Map<string,HTMLDetailsElement>())
  const moveTo=useRef<string|null>(null)
  const groups=['전체','미접수','미제출','미완료','완료']
  const filtered=rows.filter(row=>row.name.includes(query.trim())&&(group==='전체'||row.group===group))
  const selected=filtered.find(row=>row.id===selection) ??
    (wide ? filtered.find(row=>row.group==='미접수') ?? filtered[0] : undefined)

  // The teacher can also open this panel inside a narrow drawer on a large screen.
  useEffect(()=>{
    const host=container.current
    if(!host || typeof ResizeObserver==='undefined' || typeof window.matchMedia==='undefined')return
    const tablet=window.matchMedia('(min-width: 768px)')
    const measure=()=>{
      const next=tablet.matches && host.clientWidth>=600
      if(!next){
        const active=[...sheets.current].find(([,sheet])=>sheet.open&&!sheet.hidden)
        if(active)setSelection(active[0])
      }
      setWide(next)
    }
    const observer=new ResizeObserver(measure)
    observer.observe(host)
    tablet.addEventListener('change',measure)
    return ()=>{observer.disconnect();tablet.removeEventListener('change',measure)}
  },[])

  useEffect(()=>{
    if(!selected || moveTo.current!==selected.id)return
    moveTo.current=null
    const sheet=sheets.current.get(selected.id)
    sheet?.querySelector<HTMLElement>(wide?'h3':'summary')?.focus({preventScroll:true})
    sheet?.scrollIntoView?.({block:'start'})
    if(wide)container.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({block:'nearest'})
  },[selected,wide])

  function advance(id:string) {
    const current=sheets.current.get(id)
    // A slow response must not steal focus from another student or a different tab.
    if(!current?.open || current.hidden || current.closest('[data-state="inactive"]'))return
    const index=filtered.findIndex(row=>row.id===id)
    const next=[...filtered.slice(index+1),...filtered.slice(0,index)].find(row=>row.group==='미접수')
    if(query || !next){
      setSelection(null)
      setQuery('')
      search.current?.focus()
      return
    }
    moveTo.current=next.id
    setSelection(next.id)
  }

  return <NextSheet.Provider value={advance}>
    <div ref={container} className={'grid min-w-0 items-start '+(wide?'grid-cols-[clamp(15rem,34%,20rem)_minmax(0,1fr)] gap-4':'grid-cols-1 gap-2')}>
      <div className={'grid min-w-0 gap-2 '+(wide?'sticky top-4 self-start':'')}>
        <div role="group" aria-label="숙제 확인 상태" className="grid grid-cols-5 gap-1">
          {groups.map(g=><button type="button" key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}
            className="min-h-12 rounded-xl bg-secondary text-xs aria-pressed:bg-primary aria-pressed:text-primary-foreground">
            {g} <b className="block text-sm tabular-nums">{g==='전체'?rows.length:rows.filter(row=>row.group===g).length}</b></button>)}
        </div>
        <Input ref={search} type="search" className="min-h-11 text-base md:text-base" aria-label="학생 이름 검색" placeholder="학생 이름 검색" value={query} onChange={e=>setQuery(e.target.value)}/>
        {wide&&filtered.length>0&&<div role="group" aria-label="숙제지 학생 명단" className="grid max-h-[min(58dvh,36rem)] min-w-0 gap-1 overflow-y-auto overscroll-contain">
          {filtered.map(row=><button key={row.id} type="button" aria-current={selected?.id===row.id} onClick={()=>setSelection(row.id)}
            className="min-h-12 rounded-xl border border-transparent px-3 py-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-muted aria-[current=true]:border-primary aria-[current=true]:bg-muted aria-[current=true]:font-semibold">
            {row.heading}
          </button>)}
        </div>}
      </div>
      {/* Keep one instance per student so switching rows or rotating a tablet preserves edits. */}
      <div className="grid min-w-0 grid-cols-1 gap-2">
        {!filtered.length&&<p>{rows.length?'조건에 맞는 학생이 없어요.':'먼저 반에 학생을 추가해 주세요.'}</p>}
        {rows.map(row=>{
          const active=selected?.id===row.id
          return <details key={row.id} open={active} hidden={wide?!active:!filtered.includes(row)}
            ref={el=>{if(el)sheets.current.set(row.id,el);else sheets.current.delete(row.id)}}
            className="min-w-0 scroll-mt-4 rounded-xl border px-3 [overflow-wrap:anywhere] open:border-primary">
            <summary hidden={wide} onClick={event=>{event.preventDefault();setSelection(active?null:row.id)}}
              className="min-h-12 cursor-pointer content-center font-semibold">{row.heading}</summary>
            {wide&&<h3 tabIndex={-1} className="border-b py-3 text-base font-semibold">{row.heading}</h3>}
            {row.record}
          </details>
        })}
      </div>
    </div>
  </NextSheet.Provider>
}

export function SheetEntry({fields,name,submitted,blank,label,children}:{
  fields:Record<string,string>;name:string;submitted:boolean;blank:boolean;label:string;children:ReactNode
}){
  const [choice,setChoice]=useState(submitted?'yes':'')
  const [pending,start]=useTransition()
  const [saved,setSaved]=useState(false)
  const [dirty,setDirty]=useState(false)
  const [error,setError]=useState('')
  const advance=useContext(NextSheet)
  const refresh=usePanelRefresh()

  useEffect(()=>{
    if(!dirty || saved)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[dirty,saved])

  // A resolved form action resets uncontrolled fields even on {ok:false}.
  // Submit a snapshot so a failed save keeps the question, notes and checklist.
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(pending || saved || !choice)return
    const form=new FormData(event.currentTarget)
    setError('')
    start(async()=>{
      try {
        const result=await courseAction({ok:false,message:''},form)
        if(!result.ok){setError(result.message);return}
        setSaved(true)
        toast.success(name+' · '+result.message)
        if(!submitted)advance?.(fields.studentId)
        refresh?.()
      }catch{
        setError('저장 결과를 확인하지 못했어요. 연결 상태를 확인한 뒤 다시 시도하세요.')
      }
    })
  }

  return <form onSubmit={submit} onChange={()=>setDirty(true)} aria-busy={pending} autoComplete="off" className="grid min-w-0 gap-2 py-2">
    {Object.entries(fields).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
    <fieldset disabled={pending||saved} className="grid min-w-0 gap-3">
      {!submitted&&<fieldset className="grid min-w-0 grid-cols-2 gap-2">
        <legend className="mb-2 font-semibold">{name} 학생이 숙제지를 냈나요?</legend>
        {['yes','no'].map(v=><label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border has-[:checked]:border-primary has-[:checked]:bg-muted">
          <input type="radio" name="submitted" value={v} required checked={choice===v} onChange={()=>setChoice(v)}/> {v==='yes'?'냈어요':'안 냈어요'}
        </label>)}
      </fieldset>}
      {submitted&&<input type="hidden" name="submitted" value="yes"/>}
      <fieldset className="min-w-0" hidden={choice!=='yes'} disabled={choice!=='yes'}>{blank?<LearningLogFields/>:children}</fieldset>
      {choice==='no'&&<p>미제출로 마감하면 추가 접수할 수 없어요. 알림 대상에 포함됩니다.</p>}
      <button type="submit" disabled={pending||saved||!choice} className="min-h-12 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
        {pending?'저장 중…':saved?'저장 완료':name+' · '+(choice==='no'?'미제출 마감':label)}
      </button>
    </fieldset>
    {!pending&&error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  </form>
}
