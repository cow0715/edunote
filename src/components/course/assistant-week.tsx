'use client'

import {useContext,useRef,useState,type ReactNode} from 'react'
import {useSearchParams} from 'next/navigation'
import Link from 'next/link'

export function AssistantRosterLink({classId,weekId}:{classId:string;weekId?:string}){
  const search=useSearchParams()
  const target=new URLSearchParams({role:'assistant',tab:'roster',classId})
  if(weekId)target.set('weekId',weekId)
  target.set('fromTab',search?.get('tab')??'work')
  target.set('record',search?.get('record')??'attendance')
  return <Link aria-label="학생 관리 및 알림 확인" title="학생 관리 및 알림 확인" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl text-sm font-semibold hover:bg-muted sm:px-3" href={'/course/manage?'+target}>
    학생 관리 · 알림
  </Link>
}

export function AssistantHeader({classId,weekId,children}:{classId:string;weekId?:string;children:ReactNode}){
  return <>
    <div><AssistantRosterLink classId={classId} weekId={weekId}/></div>
    <div className="flex flex-wrap items-end gap-3">{children}</div>
  </>
}
import {courseAction} from '@/app/course/actions'
import {Button} from '@/components/ui/button'
import {SettingsEditContext,useSettingsEditState,useSettingsPanels} from '@/components/grade/settings-edit-state'
import {UnsavedChangesGuard} from '@/components/grade/unsaved-changes-guard'
import {Tabs,TabsContent,TabsList,TabsTrigger} from '@/components/ui/tabs'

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
      <TabsList aria-label="수업 운영" className="max-w-full group-data-[orientation=horizontal]/tabs:h-13 [&_button]:min-h-11">
        {hasWeek&&<><TabsTrigger value="vocab">단어시험</TabsTrigger><TabsTrigger value="mock">모의고사</TabsTrigger></>}
        <TabsTrigger value="work">수업 기록</TabsTrigger>
      </TabsList>
      {children}
      <TabsContent value="work" forceMount className="data-[state=inactive]:hidden">
        <Tabs value={exam?(record||'attendance'):current} onValueChange={change}>
        <TabsList aria-label="수업 기록" className="grid h-auto w-full grid-cols-2 gap-1 group-data-[orientation=horizontal]/tabs:h-auto sm:grid-cols-5 [&_button]:min-h-11">
        {hasWeek&&<><TabsTrigger value="attendance">출결</TabsTrigger><TabsTrigger value="sheets">숙제지 받기</TabsTrigger></>}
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

type Student={id:string;name:string;status:string}
const options=[['present','출석'],['late','지각'],['absent','결석']]

export function AssistantAttendance({students,fields,day,historical}:{
  students:Student[];fields:Record<string,string>;day:string;historical:number
}){
  const [onlyMissing,filter]=useState(false)
  const [drafts,edit]=useState<Record<string,string>>({})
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
  const shown=onlyMissing?missing:students
  async function save(student:Student){
    const value=drafts[student.id]
    if(lock.current||!value||value===status(student))return
    lock.current=true
    setPending(student.id)
    report(null)
    const data=new FormData()
    Object.entries({...fields,op:'attendance',studentId:student.id,date:day,attendance:value}).forEach(([key,v])=>data.set(key,v))
    try{
      const result=await courseAction({ok:false,message:''},data)
      if(!result.ok){report({ok:false,message:student.name+' · '+result.message});return}
      commit(prev=>({...prev,[student.id]:value}))
      edit(prev=>{const copy={...prev};delete copy[student.id];return copy})
      const position=students.indexOf(student)
      const next=students.slice(position+1).find(s=>!status(s))??missing.find(s=>s.id!==student.id)
      report({ok:true,message:student.name+' 저장 완료'+(next?' · 다음 '+next.name:' · 미기록 없음')})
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
    <div className="sticky top-0 z-10 flex flex-wrap items-center gap-x-2 border-b bg-background pb-2">
      <h2 className="mr-auto text-[15px] font-bold tabular-nums"><span className="sr-only">{day} · </span>출결 {students.length-missing.length}/{students.length}명</h2>
      {!!dirtyCount&&<p className="text-xs">미저장 {dirtyCount}명</p>}
      <Button ref={toggle} disabled={!!pending} size="sm" variant="ghost" className="min-h-11 text-[13px] aria-pressed:bg-muted" aria-pressed={onlyMissing} onClick={()=>{filter(!onlyMissing);report(null)}}>{onlyMissing?'전체 학생 보기':'미기록만 보기'} · {onlyMissing?students.length:missing.length}명</Button>
      {feedback&&<p className="w-full text-sm [overflow-wrap:anywhere]" role={feedback.ok?'status':'alert'}>{feedback.message}</p>}
    </div>
    {historical>0&&<p className="py-2 text-xs text-muted-foreground">현재 입력 명단 외 출결 {historical}건은 별도로 보존됩니다.</p>}
    {!shown.length&&<p>{students.length?'미기록 학생이 없습니다.':'이 주차에 입력할 학생이 없습니다.'}</p>}
    {shown.map(s=>{
      const value=drafts[s.id]??status(s)
      const dirty=value!==status(s)
      return <div key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5 border-b py-2 sm:grid-cols-[minmax(9rem,1fr)_auto_auto] sm:gap-5">
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <b className="text-[15px] font-semibold">{s.name}</b>
          {(dirty||!value)&&<span className="block text-xs text-muted-foreground">{dirty?'미저장':'미기록'}</span>}
        </div>
        <div role="group" aria-label={s.name+' 출결'} className="flex rounded-[14px] bg-muted p-0.5">
          {options.map(([key,label],index)=><button key={key} disabled={!!pending} type="button"
            ref={index===0?node=>{if(node)controls.current.set(s.id,node);else controls.current.delete(s.id)}:undefined}
            aria-pressed={value===key} aria-label={s.name+' '+label}
            className={'min-h-11 min-w-11 rounded-xl text-[13px] text-muted-foreground hover:bg-background aria-pressed:bg-background aria-pressed:font-bold sm:min-w-20 '+(key==='absent'?'aria-pressed:text-destructive':key==='present'?'aria-pressed:text-[var(--share-blue-deep)]':'aria-pressed:text-foreground')}
            onClick={()=>{edit(prev=>({...prev,[s.id]:key}));report(null)}}>{label}</button>)}
        </div>
        <Button className="min-h-11 min-w-11 px-2 text-[13px] sm:w-16" variant={dirty?'action':'ghost'} aria-label={s.name+' 출결 저장'} disabled={!!pending||!dirty} onClick={()=>save(s)}>{pending===s.id?'저장 중…':'저장'}</Button>
      </div>
    })}
  </section>
}
