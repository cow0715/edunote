'use client'
import { ActionControl } from '@/components/ui/interaction'

import {RosterSearch,searchRoster} from '@/components/attendance/roster-search'
import {NoticeChoice} from '@/components/attendance/manual-notice'
import {QrArrival,noticeKind,type Arrival} from '@/components/attendance/qr-arrival'
import {useContext,useRef,useState,type ReactNode} from 'react'
import {useSearchParams} from 'next/navigation'
import Link from 'next/link'

import {courseAction} from '@/app/course/actions'
import {Button} from '@/components/ui/button'
import {SettingsEditContext,useSettingsEditState,useSettingsPanels} from '@/components/grade/settings-edit-state'
import {UnsavedChangesGuard} from '@/components/grade/unsaved-changes-guard'
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs'

export function AssistantRosterLink({classId,weekId}:{classId:string;weekId?:string}){
  const search=useSearchParams()
  const target=new URLSearchParams({role:'assistant',tab:'roster',classId})
  if(weekId)target.set('weekId',weekId)
  target.set('fromTab',search?.get('tab')??'work')
  target.set('record',search?.get('record')??'attendance')
  return <Link aria-label="학생 관리 및 알림 확인" title="학생 관리 및 알림 확인" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl bg-muted px-2 sm:px-4 text-sm font-semibold hover:bg-accent" href={'/course/manage?'+target}>
    학생 관리 · 알림
  </Link>
}

export function AssistantTabs({records,children,hasWeek,questions}:{
  records?:ReactNode;hasWeek:boolean;children:ReactNode;questions:number
}){
  const search=useSearchParams()
  const tab=search?.get('tab')
  const record=search?.get('record')??''
  const exam=hasWeek&&(tab==='mock'||tab==='vocab')
  const current=exam?tab:['questions','add','history',...(hasWeek?['attendance','sheets']:[])].includes(record)?record:hasWeek?'attendance':'questions'
  function change(next:string){
    const url=new URL(window.location.href)
    if(next==='mock'||next==='vocab')url.searchParams.set('tab',next)
    else {
      url.searchParams.set('tab','work')
      url.searchParams.set('record',next)
    }
    window.history.replaceState(null,'',url)
  }
  return <AssistantEditBoundary>
    <Tabs value={exam?tab:'work'} onValueChange={next=>change(next==='work'?(record||'attendance'):next)} className="min-w-0 gap-3 text-sm">
      <TabsList aria-label="수업 운영" className="grid w-full max-w-full grid-cols-3 sm:w-fit group-data-[orientation=horizontal]/tabs:h-13 [&_button]:min-h-11">
        {hasWeek&&<><TabsTrigger value="vocab">단어시험</TabsTrigger><TabsTrigger value="mock">모의고사</TabsTrigger></>}
        <TabsTrigger value="work">수업 기록</TabsTrigger>
      </TabsList>
      {children}
      <TabsContent value="work" forceMount className="data-[state=inactive]:hidden">
        <Tabs value={exam?(record||'attendance'):current} onValueChange={change}>
        <TabsList aria-label="수업 기록" className={'grid h-auto w-full gap-1 group-data-[orientation=horizontal]/tabs:h-auto [&_button]:min-h-11 [&_button]:min-w-0 [&_button]:whitespace-normal [&_button]:px-1 '+(hasWeek?'grid-cols-6 sm:grid-cols-5 max-sm:[&_button]:col-span-2 max-sm:[&_button:nth-last-child(-n+2)]:col-span-3':'grid-cols-3')}>
        {hasWeek&&<><TabsTrigger value="attendance">출결</TabsTrigger><TabsTrigger value="sheets">과제 확인</TabsTrigger></>}
        <TabsTrigger value="questions">질문 답변 {questions}</TabsTrigger>
        <TabsTrigger value="add">자료·보강</TabsTrigger>
        <TabsTrigger value="history">등록 내역</TabsTrigger>
      </TabsList>
        {records}
        </Tabs>
      </TabsContent>
    </Tabs>
  </AssistantEditBoundary>
}

function AssistantEditBoundary({children}:{children:ReactNode}){
  const {reportPanel,dirty,busy}=useSettingsPanels()
  return <SettingsEditContext.Provider value={reportPanel}>
    <UnsavedChangesGuard dirty={dirty} busy={busy}/>
    <div className="grid min-w-0 gap-2">
      {(dirty||busy)&&<p role="status" className="text-sm text-muted-foreground">{busy?'저장 중…':'저장하지 않은 변경이 있습니다.'}</p>}
      {children}
    </div>
  </SettingsEditContext.Provider>
}

type Student={arrival?:Arrival;id:string;name:string;status:string}
const options=[['present','출석'],['late','지각'],['absent','결석']]

export function AssistantAttendance({students,fields,day,historical}:{
  students:Student[];fields:Record<string,string>;day:string;historical:number
}){
  const [query,setQuery]=useState('')
  const [priority,setPriority]=useState(false)
  const [onlyMissing,filter]=useState(false)
  const [drafts,edit]=useState<Record<string,string>>({})
  const [notices,setNotices]=useState<Record<string,boolean>>({})
  const [saved,commit]=useState<Record<string,string>>({})
  const [snapshot,sync]=useState(students)
  if(snapshot!==students){sync(students);commit({})}
  const [pending,setPending]=useState('')
  const lock=useRef(false)
  const [feedback,report]=useState<{ok:boolean;message:string}|null>(null)
  const controls=useRef(new Map<string,HTMLButtonElement>())
  const toggle=useRef<HTMLButtonElement>(null)
  const status=(s:Student)=>saved[s.id]??s.status
  const dirtyCount=students.filter(s=>drafts[s.id]!==undefined&&drafts[s.id]!==status(s)).length
  const parentGuard=useContext(SettingsEditContext)
  useSettingsEditState('attendance',dirtyCount>0,!!pending)
  const missing=students.filter(s=>!status(s))
  const shown=searchRoster(onlyMissing?missing:students,query,s=>s.name,priority&&!onlyMissing?s=>!status(s):undefined)
  const searchable=students.length>=12||!!query
  async function save(student:Student){
    const value=drafts[student.id]
    if(lock.current||!value||value===status(student))return
    lock.current=true
    setPending(student.id)
    report(null)
    const data=new FormData()
    Object.entries({...fields,op:'attendance',studentId:student.id,date:day,attendance:value,expected:status(student),notify:notices[student.id]&&noticeKind(student.arrival)?'yes':'no'}).forEach(([key,v])=>data.set(key,v))
    try{
      const result=await courseAction({ok:false,message:''},data)
      if(!result.ok){report({ok:false,message:student.name+' · '+result.message});return}
      setNotices(prev=>({...prev,[student.id]:false}))
      commit(prev=>({...prev,[student.id]:value}))
      edit(prev=>{const copy={...prev};delete copy[student.id];return copy})
      const position=shown.indexOf(student)
      const next=shown.slice(position+1).find(s=>!status(s))??shown.find(s=>!status(s)&&s.id!==student.id)
      report({ok:true,message:student.name+' 저장 완료'+(next?' · 다음 '+next.name:missing.some(s=>s.id!==student.id)?' · 다른 학생의 미기록이 남아 있어요':' · 미기록 없음')})
      requestAnimationFrame(()=>{if(!lock.current)(next?controls.current.get(next.id):toggle.current)?.focus()})
    }catch{
      report({ok:false,message:student.name+' 저장 결과를 확인하지 못했습니다. 입력은 유지됩니다.'})
    }finally{
      lock.current=false
      setPending('')
    }
  }
  return <section className="min-w-0">
    {!parentGuard&&<UnsavedChangesGuard dirty={dirtyCount>0} busy={!!pending}/>}
    {searchable&&<div className="mb-3"><RosterSearch query={query} count={shown.length} priority={priority}
      onPriority={onlyMissing?undefined:setPriority} onChange={value=>{setQuery(value);report(null)}}/></div>}
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-2 border-b bg-background pb-2">
      <h2 className="mr-auto text-lg font-bold tabular-nums"><span className="sr-only">{day} · </span>출결 {students.length-missing.length}/{students.length}명</h2>
      {!!dirtyCount&&<p className="text-xs">미저장 {dirtyCount}명</p>}
      <Button ref={toggle} disabled={!!pending} size="sm" variant="ghost" className="min-h-11 text-[13px] aria-pressed:bg-muted" aria-pressed={onlyMissing} onClick={()=>{filter(!onlyMissing);report(null)}}>{onlyMissing?'전체 학생 보기':'미기록만 보기'} · {onlyMissing?students.length:missing.length}명</Button>
      {feedback&&<p className="w-full text-sm [overflow-wrap:anywhere]" role={feedback.ok?'status':'alert'}>{feedback.message}</p>}
    </div>
    {historical>0&&<p className="py-2 text-xs text-muted-foreground">현재 입력 명단 외 출결 {historical}건은 별도로 보존됩니다.</p>}
    {!shown.length&&<p className="py-8 text-center text-sm text-muted-foreground">{query.trim()?'조건에 맞는 학생이 없습니다.':students.length?'미기록 학생이 없습니다.':'이 주차에 입력할 학생이 없습니다.'}</p>}
    {shown.map(s=>{
      const value=drafts[s.id]??status(s)
      const dirty=value!==status(s)
      const kind=dirty&&noticeKind(s.arrival)
      return <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b py-3 min-[420px]:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-5">
        <div className="min-w-0 max-[419px]:col-span-full max-[419px]:flex max-[419px]:flex-wrap max-[419px]:items-center max-[419px]:gap-x-2 [overflow-wrap:anywhere]">
          <b className="text-base font-semibold">{s.name}</b><QrArrival row={s.arrival}/>
          {(dirty||!value)&&<span className="block text-xs text-muted-foreground">{dirty?'미저장':'미기록'}</span>}
        </div>
        <div role="group" aria-label={s.name+' 출결'} className="grid grid-cols-3 rounded-[18px] bg-muted p-0.5">
          {options.map(([key,label],index)=><ActionControl key={key} disabled={!!pending} type="button"
            ref={index===0?node=>{if(node)controls.current.set(s.id,node);else controls.current.delete(s.id)}:undefined}
            aria-pressed={value===key} aria-label={s.name+' '+label}
            className={'min-h-12 min-w-11 rounded-xl text-sm text-muted-foreground hover:bg-background aria-pressed:bg-background aria-pressed:font-bold sm:min-w-20 '+(key==='absent'?'aria-pressed:text-destructive':key==='present'?'aria-pressed:text-[var(--share-blue-deep)]':'aria-pressed:text-foreground')}
            onClick={()=>{setNotices(prev=>({...prev,[s.id]:key!==status(s)&&noticeKind(s.arrival)==='출결 정정'}));edit(prev=>({...prev,[s.id]:key}));report(null)}}>{label}</ActionControl>)}
        </div>
        <Button className="min-h-12 min-w-14 px-2 text-sm sm:w-20" variant={dirty?'action':'ghost'} aria-label={s.name+' 출결 저장'} disabled={!!pending||!dirty} onClick={()=>save(s)}>{pending===s.id?'저장 중…':kind&&notices[s.id]?'저장·발송':'저장'}</Button>
        {kind&&<div className="col-span-full rounded-xl bg-muted px-3"><NoticeChoice name={s.name} kind={kind} disabled={!!pending} checked={!!notices[s.id]} onChange={send=>setNotices(prev=>({...prev,[s.id]:send}))}/></div>}
      </div>
    })}
  </section>
}
