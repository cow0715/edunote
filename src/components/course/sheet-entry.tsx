'use client'
import { ActionControl, AlertMessage, ChoiceInput } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react'
import { SettingsEditContext, useSettingsEditState } from '@/components/grade/settings-edit-state'
import { toast } from '@/components/ui/feedback'
import { courseAction } from '@/app/course/actions'
import { Input } from '@/components/ui/input'
import { usePanelRefresh } from './course-panel'
import { LearningLogFields } from './learning-log'

const NextSheet = createContext<((studentId: string, status: string) => void) | null>(null)
type SheetRow = { id: string; name: string; heading: ReactNode; record: ReactNode; group: string }

export function StudentList({rows:source}:{rows:SheetRow[]}) {
  const [receipts,mark]=useState<Record<string,string>>({})
  const processed=Object.keys(receipts)
  const rows=source.map(row=>{
    const status=receipts[row.id]
    return status && row.group==='미접수' ? {...row,group:status,heading:row.name+' · '+status} : row
  })
  const refresh=usePanelRefresh()
  const timer=useRef<ReturnType<typeof setTimeout>|null>(null)
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current)},[])
  const [query,setQuery]=useState('')
  const [group,setGroup]=useState('전체')
  const [wide,setWide]=useState(false)
  const [selection,setSelection]=useState<string|null>(()=>typeof window==='undefined'?null:new URLSearchParams(window.location.search).get('sheet'))
  const container=useRef<HTMLDivElement>(null)
  const search=useRef<HTMLInputElement>(null)
  const sheets=useRef(new Map<string,HTMLDetailsElement>())
  const moveTo=useRef<string|null>(null)
  const groups=['전체','미접수','미제출','미완료','완료']
  const waiting=(row:SheetRow)=>row.group==='미접수'&&!processed.includes(row.id)
  const ordered=[...rows.filter(waiting),...rows.filter(r=>!waiting(r))]
  const filtered=ordered.filter(row=>row.name.includes(query.trim())&&(group==='전체'||row.group===group))
  const selected=filtered.find(row=>row.id===selection) ??
    (wide ? filtered.find(waiting) ?? filtered.find(r=>!processed.includes(r.id)||r.group!=='미접수') : undefined)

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

  const selectedId=selected?.id
  // Focus after the new sheet opens, before the browser paints the reordered rows.
  useLayoutEffect(()=>{
    if(!selectedId || moveTo.current!==selectedId)return
    const sheet=sheets.current.get(selectedId)
    const heading=sheet?.querySelector<HTMLElement>(wide?'h3':'summary')
    if(!sheet?.open||sheet.hidden||!heading)return
    moveTo.current=null
    heading.focus({preventScroll:true})
    sheet.scrollIntoView?.({block:'start',behavior:'instant'})
    if(wide)container.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({block:'nearest'})
  },[selectedId,wide])

  function following(id:string){
    const index=rows.findIndex(row=>row.id===id)
    return [...rows.slice(index+1),...rows.slice(0,index)].find(waiting)
  }
  const nextName=selected&&waiting(selected)?following(selected.id)?.name:null
  function advance(id:string,status:string) {
    mark(prev=>({...prev,[id]:status}))
    if(timer.current)clearTimeout(timer.current)
    // Keep the active sheet stable during a burst. The saved forms stay locked until synced.
    if(refresh)timer.current=setTimeout(refresh,following(id)?4000:0)
    const current=sheets.current.get(id)
    // A slow response must not steal focus from another student or a different tab.
    if(!current?.open || current.hidden || current.closest('[data-state="inactive"]'))return
    const next=following(id)
    setQuery('')
    if(!next){
      toast.success('미접수 숙제지가 없습니다.')
      setSelection(null)
      setQuery('')
      search.current?.focus()
      return
    }
    moveTo.current=next.id
    setSelection(next.id)
  }

  return <NextSheet.Provider value={advance}>
    <h2 className="text-[15px] font-bold tabular-nums">숙제 <span className="ml-1 text-[13px] font-medium text-muted-foreground">{rows.filter(r=>!waiting(r)).length}/{rows.length}명 기록</span></h2>
    <div ref={container} className={'grid min-w-0 items-start '+(wide?'grid-cols-[clamp(17rem,34%,20rem)_minmax(0,1fr)] gap-5':'grid-cols-1 gap-2')}>
      <div className={'grid min-w-0 gap-2 '+(wide?'sticky top-4 self-start':'')}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <Input ref={search} type="search" className="min-h-11 min-w-0 text-base" aria-label="학생 이름 검색" placeholder="학생 이름 검색" value={query} onChange={e=>{
          const text=e.target.value
          setQuery(text)
          const matches=rows.filter(r=>r.name.includes(text.trim())&&(group==='전체'||r.group===group))
          if(text.trim()&&matches.length===1)setSelection(matches[0].id)
          }}/>
          <NativeSelect aria-label="숙제 확인 상태" className="min-h-11 rounded-xl border bg-background px-2 text-base font-medium sm:text-sm" value={group} onChange={event=>setGroup(event.target.value)}>
            {groups.map(g=><option key={g} value={g}>{g} {g==='전체'?rows.length:rows.filter(row=>row.group===g).length}</option>)}
          </NativeSelect>
        </div>
        {wide&&filtered.length>0&&<div role="group" aria-label="숙제지 학생 명단" className="grid max-h-[min(58dvh,36rem)] min-w-0 gap-1 overflow-y-auto overscroll-contain">
          {filtered.map(row=><ActionControl treatment="row" key={row.id} type="button" aria-current={selected?.id===row.id} onClick={()=>setSelection(row.id)}
            className="min-h-12 rounded-xl border border-transparent px-3 py-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-muted aria-[current=true]:border-primary aria-[current=true]:bg-muted aria-[current=true]:font-semibold">
            {row.heading}
          </ActionControl>)}
        </div>}
      </div>
      {/* Keep one instance per student so switching rows or rotating a tablet preserves edits. */}
      <div className="grid min-w-0 grid-cols-1 gap-2">
        {!filtered.length&&<p>{rows.length?'조건에 맞는 학생이 없어요.':'먼저 반에 학생을 추가해 주세요.'}</p>}
        {ordered.map(row=>{
          const active=selected?.id===row.id
          return <details key={row.id} open={active} hidden={wide?!active:!filtered.includes(row)}
            ref={el=>{if(el)sheets.current.set(row.id,el);else sheets.current.delete(row.id)}}
            className="motion-safe:open:animate-in motion-safe:open:fade-in duration-150 min-w-0 scroll-mt-4 rounded-xl border px-3 [overflow-wrap:anywhere] open:border-primary">
            <summary hidden={wide} onClick={event=>{event.preventDefault();setSelection(active?null:row.id)}}
              className="min-h-12 cursor-pointer content-center font-semibold">{row.heading}</summary>
            {wide&&<h3 tabIndex={-1} className="border-b py-3 text-base font-semibold">{row.heading}</h3>}
            {active&&nextName&&<p className="mt-2 rounded-lg bg-muted px-3 py-2 text-xs">저장 후 다음 학생 · {nextName}</p>}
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

  const parentGuard=useContext(SettingsEditContext)
  useSettingsEditState('sheet-'+fields.studentId,dirty&&!saved,pending)
  useEffect(()=>{
    if(parentGuard || !dirty || saved)return
    const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[parentGuard,dirty,saved])

  // A resolved form action resets uncontrolled fields even on {ok:false}.
  // Submit a snapshot so a failed save keeps the question, notes and checklist.
  function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    if(pending || saved || !choice)return
    const form=new FormData(event.currentTarget)
    const incomplete=!!event.currentTarget.querySelector('input[name="doneTask"]:not(:checked)') ||
      Array.from(form.entries()).some(([key,value])=>key.startsWith('dayStatus')&&value==='미완료')
    if(refresh)form.set('panelRefresh','yes')
    setError('')
    start(async()=>{
      try {
        const result=await courseAction({ok:false,message:''},form)
        if(!result.ok){setError(result.message);return}
        setSaved(true)
        toast.success(name+' · '+result.message)
        if(!submitted&&advance)advance(fields.studentId,choice==='no'?'미제출':incomplete?'미완료':'완료')
        else refresh?.()
      }catch{
        setError('저장 결과를 확인하지 못했어요. 연결 상태를 확인한 뒤 다시 시도하세요.')
      }
    })
  }

  return <form onSubmit={submit} onChange={()=>setDirty(true)} aria-busy={pending} autoComplete="off" className="grid min-w-0 gap-2 py-2">
    {Object.entries(fields).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
    {dirty&&!saved&&!pending&&<span className="text-xs text-muted-foreground">미저장</span>}
    <fieldset disabled={pending||saved} className="grid min-w-0 gap-3">
      {!submitted&&<fieldset className="grid min-w-0 grid-cols-2 gap-2">
        <legend className="mb-2 font-semibold">{name} 학생이 숙제지를 냈나요?</legend>
        {(fields.revision==='-1'?['yes','no']:['yes']).map(v=><label key={v} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border has-[:checked]:border-primary has-[:checked]:bg-muted">
          <ChoiceInput type="radio" name="submitted" value={v} required checked={choice===v} onChange={()=>setChoice(v)}/> {v==='yes'?'냈어요':'안 냈어요'}
        </label>)}
      </fieldset>}
      {submitted&&<input type="hidden" name="submitted" value="yes"/>}
      <fieldset className="min-w-0" hidden={choice!=='yes'} disabled={choice!=='yes'}>{blank?<LearningLogFields/>:children}</fieldset>
      {choice==='no'&&<p>미제출로 기록하면 학생 알림 대상이 돼요. 나중에 지연 제출을 접수할 수 있어요.</p>}
      <ActionControl treatment="primary" type="submit" disabled={pending||saved||!choice} className="min-h-12 rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground disabled:opacity-50">
        {pending?'저장 중…':saved?'저장 완료':name+' · '+(choice==='no'?'미제출 기록':label)}
      </ActionControl>
    </fieldset>
    {!pending&&error&&<AlertMessage className="text-sm text-destructive">{error}</AlertMessage>}
  </form>
}
