'use client'

import { schoolLabel, schoolSearchText } from '@/lib/school-directory'
import hoverStyles from '@/components/ui/backoffice-interactions.module.css'

import { useRef, useState } from 'react'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Check, ChevronLeft, ChevronRight, ScanLine, Search, Settings2, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useClinic, useClinicAttendance, useSaveClinicAttendance, useSaveClinicEnrollment, useSaveClinicSlots } from '@/hooks/use-clinic'
import { ClinicEnrollment, ClinicSlot, ClinicStudent, ClinicWeekday } from '@/lib/types'

const WEEKDAYS: { key: ClinicWeekday; label: string; full: string }[] = [
  { key: 'mon', label: '월', full: '월요일' },
  { key: 'tue', label: '화', full: '화요일' },
  { key: 'wed', label: '수', full: '수요일' },
  { key: 'thu', label: '목', full: '목요일' },
  { key: 'fri', label: '금', full: '금요일' },
  { key: 'sat', label: '토', full: '토요일' },
  { key: 'sun', label: '일', full: '일요일' },
]

const WEEKDAY_BY_INDEX: ClinicWeekday[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
const WEEKDAY_ORDER = new Map(WEEKDAYS.map((day, index) => [day.key, index]))

type SlotDraft = {
  weekday: ClinicWeekday
  starts_at: string
  ends_at: string
  is_active: boolean
}

function todayStr() {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date())
}

function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function weekdayFromDate(date: string): ClinicWeekday {
  return WEEKDAY_BY_INDEX[new Date(`${date}T00:00:00`).getDay()]
}

function formatDate(date: string) {
  const d = new Date(`${date}T00:00:00`)
  const day = WEEKDAYS.find((item) => item.key === weekdayFromDate(date))?.label ?? ''
  return `${d.getMonth() + 1}/${d.getDate()} (${day})`
}

function formatTime(value: string | null | undefined) {
  return (value ?? '').slice(0, 5)
}

function buildDefaultSlots(slots: ClinicSlot[]): SlotDraft[] {
  const byDay = new Map(slots.map((slot) => [slot.weekday, slot]))
  return WEEKDAYS.map(({ key }) => {
    const slot = byDay.get(key)
    return {
      weekday: key,
      starts_at: formatTime(slot?.starts_at) || '18:00',
      ends_at: formatTime(slot?.ends_at) || '19:00',
      is_active: !!slot?.is_active,
    }
  })
}

function sortedSlots(slots: ClinicSlot[]) {
  return [...slots].sort((a, b) => (WEEKDAY_ORDER.get(a.weekday) ?? 0) - (WEEKDAY_ORDER.get(b.weekday) ?? 0))
}

function isEnrollmentEffectiveOn(enrollment: ClinicEnrollment, date: string) {
  return enrollment.start_date <= date && (!enrollment.end_date || enrollment.end_date > date)
}

function enrollmentForSlot(enrollments: ClinicEnrollment[], slotId: string) {
  return enrollments
    .filter((enrollment) => enrollment.clinic_slot_id === slotId)
    .sort((a, b) => b.start_date.localeCompare(a.start_date))[0] ?? null
}

function findClinicDate(baseDate: string, direction: 1 | -1, activeWeekdays: Set<ClinicWeekday>) {
  for (let offset = 1; offset <= 70; offset += 1) {
    const candidate = addDays(baseDate, offset * direction)
    if (activeWeekdays.has(weekdayFromDate(candidate))) return candidate
  }
  return baseDate
}

type Panel = 'settings'|'assign'|'attendance'
const titles = {settings:'운영 설정',assign:'학생 배정',attendance:'출석 관리'}
const common = 'common'
const dayName = (day:ClinicWeekday)=>WEEKDAYS.find(d=>d.key===day)!.label
const timeRange = (slot:ClinicSlot)=>formatTime(slot.starts_at)+' – '+formatTime(slot.ends_at)
const choice = 'min-h-11 rounded-xl px-3 text-sm font-semibold transition-colors disabled:opacity-50 aria-pressed:bg-blue-600 aria-pressed:text-white bg-muted text-muted-foreground hover:bg-accent'
const selectStyle = 'h-11 min-w-0 max-w-full rounded-xl border border-input bg-card px-3 text-sm font-semibold'
const scanTime = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})

function matches(student:ClinicStudent,query:string) {
  return [student.name,schoolSearchText(student.school),student.grade,...student.classes.map(c=>c.name)]
    .join(' ').toLocaleLowerCase('ko').includes(query.trim().toLocaleLowerCase('ko'))
}
function details(student:ClinicStudent){
  return [schoolLabel(student.school),student.grade,student.classes.map(c=>c.name).join(', ')].filter(Boolean).join(' · ')
}

export default function ClinicPage() {
  const {data,isLoading,isError,refetch}=useClinic()
  const [filter,setFilter]=useState('all')
  const [day,setDay]=useState<ClinicWeekday>()
  const [search,setSearch]=useState('')
  const [panel,setPanel]=useState<Panel>()
  const [scope,setScope]=useState(common)
  const [query,setQuery]=useState('')
  const [focusId,setFocusId]=useState('')
  const [draft,setDraft]=useState<SlotDraft[]|null>(null)
  const [date,setDate]=useState(todayStr)
  const [changes,setChanges]=useState<Record<string,'present'|'absent'>>({})
  const opener=useRef<HTMLElement|null>(null)
  const saveSlots=useSaveClinicSlots()
  const assign=useSaveClinicEnrollment()
  const saveAttendance=useSaveClinicAttendance(date)
  const busy=saveSlots.isPending||assign.isPending||saveAttendance.isPending
  const today=todayStr()
  const classes=data?.classes??[]
  const allSlots=data?.slots??[]
  const allStudents=data?.students??[]
  const enrollments=data?.enrollments??[]
  const custom=new Set(allSlots.filter(s=>s.class_id&&!s.use_common).map(s=>s.class_id))
  const scopeOf=(id:string)=>custom.has(id)?id:common
  const inClass=(s:ClinicStudent,id:string)=>s.classes.some(c=>c.id===id)
  const usesCommon=(s:ClinicStudent)=>s.classes.some(c=>!custom.has(c.id))
  const label=(id:string)=>classes.find(c=>c.id===id)?.name??'공통'
  const visibleSlots=allSlots.filter(slot=>slot.is_active&&!slot.use_common&&
    (!slot.class_id||classes.some(c=>c.id===slot.class_id)))
  const groups=visibleSlots.filter(slot=>filter==='all'||(slot.class_id??common)===scopeOf(filter))
    .sort((a,b)=>a.starts_at.localeCompare(b.starts_at))
  const days=new Set(groups.map(s=>s.weekday))
  const next=Array.from({length:7},(_,i)=>weekdayFromDate(addDays(today,i))).find(d=>days.has(d))
  const selected=day&&days.has(day)?day:next
  const current=enrollments.filter(e=>isEnrollmentEffectiveOn(e,today))
  const assigned=new Map<string,Set<string>>()
  for(const e of current){
    const ids=assigned.get(e.clinic_slot_id)??new Set<string>()
    ids.add(e.student_id)
    assigned.set(e.clinic_slot_id,ids)
  }
  const roster=new Map(groups.map(slot=>[slot.id,allStudents.filter(s=>
    assigned.get(slot.id)?.has(s.id)&&(!slot.class_id||inClass(s,slot.class_id))&&
    (filter==='all'||filter===common||inClass(s,filter))
  )]))
  const activeScope=scopeOf(scope)
  const inherits=scope!==common&&activeScope===common
  const slots=sortedSlots(allSlots.filter(s=>(s.class_id??common)===activeScope))
  const active=slots.filter(s=>s.is_active)
  const activeDays=new Set(active.map(s=>s.weekday))
  const attendance=useClinicAttendance(panel==='attendance'?date:'',activeScope===common?null:activeScope)
  const records=attendance.data
  const slot=records?.slot
  const students=allStudents.filter(s=>scope===common
    ? usesCommon(s)||slots.some(item=>assigned.get(item.id)?.has(s.id))||records?.enrollments.some(e=>e.student_id===s.id)
    : inClass(s,scope))
  const targets=students.filter(s=>records?.enrollments.some(e=>e.student_id===s.id))
  const missingTarget=Object.keys(changes).some(id=>!targets.some(s=>s.id===id))
  const defaultSlotDrafts=buildDefaultSlots(slots)
  const slotDrafts=draft??defaultSlotDrafts
  const hasSlotChanges=!!draft&&JSON.stringify(draft)!==JSON.stringify(defaultSlotDrafts)
  const invalidTime=slotDrafts.find(s=>s.is_active&&(!s.starts_at||!s.ends_at||s.starts_at>=s.ends_at))
  const dirty=hasSlotChanges||Object.keys(changes).length>0
  const changedScope=scope!==common&&!classes.some(c=>c.id===scope)
  function resetDraft(){
    setDraft(null)
    setChanges({})
    setQuery('')
    setFocusId('')
  }
  function canLeave(){
    return !busy&&(!dirty||window.confirm('저장하지 않은 변경을 버릴까요?'))
  }
  function open(kind:Panel,id=filter,studentId=''){
    opener.current=document.activeElement as HTMLElement
    resetDraft()
    setPanel(kind)
    const first=groups.find(s=>s.weekday===selected)
    setScope(id==='all'?(kind==='settings'?common:first?.class_id??common):id)
    setFocusId(studentId)
    setDate(today)
  }
  function close(){
    resetDraft()
    setPanel(undefined)
  }
  function updateSlotDraft(weekday:ClinicWeekday,patch:Partial<SlotDraft>){
    setDraft(slotDrafts.map(s=>{
      if(s.weekday!==weekday)return s
      if(patch.is_active===false&&invalidTime?.weekday===weekday)return {...defaultSlotDrafts.find(d=>d.weekday===weekday)!,is_active:false}
      return {...s,...patch}
    }))
  }
  function saveWeek(use_common=false){
    if(use_common&&!window.confirm('공통 시간표로 돌아갈까요? 개별 배정은 중지되고 같은 요일을 다시 열면 복원됩니다.'))return
    saveSlots.mutate({class_id:scope===common?null:scope,slots:slotDrafts,use_common},{
      onSuccess:()=>{setFilter(scope);setDay(undefined);close()},
    })
  }
  function changeDate(value:string){
    if(value&&canLeave()){setChanges({});setDate(value)}
  }
  const options=classes.map(c=><option key={c.id} value={c.id}>{c.name} · {custom.has(c.id)?'개별':'공통'}</option>)
  if(isLoading)return <div role="status">클리닉을 불러오고 있어요.</div>
  if(!data)return <Button variant="outline" onClick={()=>void refetch()}>클리닉 다시 불러오기</Button>
  return <div className="min-w-0 space-y-5 text-foreground">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">클리닉</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" onClick={()=>open('attendance')}><ScanLine/>출석 관리</Button>
        <Button variant="outline" className="min-h-11" onClick={()=>open('settings')}><Settings2/>운영 설정</Button>
      </div>
    </header>
    {isError&&<button role="alert" onClick={()=>void refetch()}>명단을 갱신하지 못했어요. 다시 시도</button>}
    <section className="min-w-0 space-y-5 rounded-[20px] bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">신청 명단</h2>
        <select aria-label="반 선택" className={selectStyle} value={filter} onChange={e=>{setFilter(e.target.value);setDay(undefined);setSearch('')}}>
          <option value="all">전체 반</option><option value={common}>공통 시간표</option>{options}
        </select>
      </div>
      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" aria-label="운영 요일">
        {WEEKDAYS.map(d=>{
          const count=groups.filter(s=>s.weekday===d.key).reduce((n,s)=>n+(roster.get(s.id)?.length??0),0)
          return <button key={d.key} disabled={!days.has(d.key)} aria-pressed={selected===d.key}
            className={choice+' flex flex-wrap items-center justify-center gap-1 px-1 py-2'} onClick={()=>setDay(d.key)}>
            {d.label}<span className="text-xs tabular-nums">{days.has(d.key)?count:'–'}</span>
          </button>
        })}
      </div>
      {!selected?<div className="space-y-4 py-10 text-center">
        <p className="text-sm text-muted-foreground">운영 중인 요일이 없습니다.</p>
        <Button onClick={()=>open('settings')}>운영 요일 설정하기</Button>
      </div>:<>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-0 flex-1 basis-52 sm:max-w-sm">
            <Search className="absolute left-3 top-3.5 size-4 text-muted-foreground"/>
            <Input aria-label="신청 학생 검색" className="h-11 pl-9" type="search" placeholder="학생 이름, 학교, 반 검색" value={search} onChange={e=>setSearch(e.target.value)}/>
          </div>
          <Button className="min-h-11" onClick={()=>open('assign')}><UserPlus/>학생 배정</Button>
        </div>
        {groups.filter(s=>s.weekday===selected).map(item=>{
          const rows=roster.get(item.id)??[]
          const filtered=rows.filter(s=>matches(s,search))
          const scopeId=filter==='all'?item.class_id??common:filter
          return <section key={item.id}>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted px-3 py-3">
              <h3 className="min-w-0 wrap-anywhere text-sm font-bold">{label(scopeId)} · {dayName(item.weekday)}요일 <span className="inline-block tabular-nums">{timeRange(item)}</span></h3>
              <span className="text-xs font-semibold">{rows.length}명 신청</span>
            </div>
            {!filtered.length&&<p className="py-7 text-center text-sm text-muted-foreground">{rows.length?'검색 결과가 없습니다.':'신청한 학생이 없습니다.'}</p>}
            <ul className="divide-y divide-border">
              {filtered.map(s=><li key={s.id} className="flex flex-wrap items-center gap-3 px-1 py-3 sm:px-3">
                <div className="min-w-0 flex-1 basis-28 wrap-anywhere">
                  <p className="text-sm font-bold">{s.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{details(s)}</p>
                </div>
                <div className="flex max-w-full flex-wrap items-center gap-1">
                  {WEEKDAYS.filter(d=>visibleSlots.some(k=>k.class_id===item.class_id&&k.weekday===d.key&&assigned.get(k.id)?.has(s.id))).map(d=>
                    <span key={d.key} className="rounded-lg bg-muted px-2 py-1 text-xs font-semibold">{d.label}</span>)}
                </div>
                <Button variant="ghost" className="min-h-11" aria-label={s.name+' 배정 변경'} onClick={()=>open('assign',scopeId,s.id)}>변경<ChevronRight/></Button>
              </li>)}
            </ul>
          </section>
        })}
      </>}
    </section>
    <Sheet open={!!panel} onOpenChange={value=>{if(!value&&canLeave())close()}}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[540px]" onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus()}}>
        <SheetHeader className="pr-12">
          <SheetTitle>{panel&&titles[panel]}</SheetTitle>
          <SheetDescription>{panel==='settings'?'반별로 운영할 요일과 시간을 정하세요.':panel==='assign'?'요일을 누르면 오늘부터 바로 반영됩니다.':'QR 스캔 시각을 확인하고 필요한 학생만 수정하세요.'}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6">
          <label className="grid shrink-0 gap-2 text-sm font-semibold">적용 반
            <select className={selectStyle} value={scope} disabled={busy} onChange={e=>{
              if(canLeave()){resetDraft();setScope(e.target.value)}
            }}>
              <option value={common}>공통 시간표</option>{options}
            </select>
          </label>
          {changedScope?<p role="alert">반 목록이 변경됐습니다. 다른 반을 선택하세요.</p>:<>
            {panel==='settings'&&<>
              <p className="text-sm text-muted-foreground">{scope===common?'개별 시간표가 없는 반에 적용됩니다.':inherits?
                '현재 공통 시간표를 사용합니다. 저장하면 이 반만 별도로 운영하며 기존 공통 신청은 유지됩니다.':
                '요일을 끄면 배정은 유지되고 해당 요일의 신청과 QR 출석이 중지됩니다.'}</p>
              <fieldset disabled={busy} className="min-w-0 space-y-4">
                <legend className="mb-2 text-sm font-bold">운영 요일</legend>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {slotDrafts.map(slot=>{
                const day = WEEKDAYS.find(item=>item.key===slot.weekday)!
                return <button key={slot.weekday} type="button"
                  aria-label={day.label+' 운영'} aria-pressed={slot.is_active}
                  onClick={()=>updateSlotDraft(slot.weekday,{is_active:!slot.is_active})}
                  className={`${hoverStyles.choice} flex min-h-11 items-center justify-center gap-1 rounded-xl text-sm font-bold transition-colors ${slot.is_active
                    ? 'bg-blue-600 text-white dark:bg-accent dark:text-accent-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-accent'}`}>
                  {slot.is_active && <Check className="size-3.5" aria-hidden/>}{day.label}
                </button>
              })}
            </div>
            <div className="mt-3 grid gap-3">
              {slotDrafts.filter(slot=>slot.is_active).map(slot=>{
                const day = WEEKDAYS.find(item=>item.key===slot.weekday)!
                return <div key={slot.weekday} className="grid min-w-0 grid-cols-2 items-end gap-2 rounded-xl bg-muted/50 p-2 sm:grid-cols-[auto_1fr_1fr]">
                  <span className="col-span-2 self-center px-1 text-sm font-bold sm:col-span-1">{day.full}</span>
                  {(['starts_at','ends_at'] as const).map(key=>{
                    const label=key==='starts_at'?'시작':'종료'
                    return <label key={key} className="min-w-0 text-xs text-muted-foreground">{label}
                      <Input type="time" aria-label={day.label+' '+label+' 시각'} value={slot[key]}
                        onChange={e=>updateSlotDraft(slot.weekday,{[key]:e.target.value})}
                        className="mt-1 h-11 bg-background px-1 text-[13px] text-foreground dark:[color-scheme:dark]"/>
                    </label>
                  })}
                </div>
              })}
            </div>

          {invalidTime && <p role="alert" className="mt-2 text-sm text-destructive">
            {WEEKDAYS.find(day=>day.key===invalidTime.weekday)?.full} 시작 시각과 그보다 늦은 종료 시각을 입력하세요.
          </p>}
              </fieldset>
              {!inherits&&scope!==common&&!hasSlotChanges&&<Button variant="outline" disabled={busy} onClick={()=>saveWeek(true)}>공통으로 복귀</Button>}
              <p className="text-sm leading-relaxed text-muted-foreground">기존 반별 고정 QR로 신청 학생만 출석할 수 있습니다. 시작 60분 전부터 종료 30분 후까지, 당일에만 가능합니다.</p>
            </>}
            {panel==='assign'&&<>
              {!active.length&&<Button variant="outline" onClick={()=>setPanel('settings')}>운영 요일 설정하기</Button>}
              <Input type="search" className="h-11 shrink-0" aria-label="배정할 학생 검색" placeholder="이름, 학교, 반 검색" value={query}
                onChange={e=>{setFocusId('');setQuery(e.target.value)}}/>
              {focusId&&<Button variant="outline" onClick={()=>setFocusId('')}>전체 학생 보기</Button>}
              <div className="divide-y divide-border">
                {!students.some(s=>focusId?s.id===focusId:matches(s,query))&&<p className="text-sm text-muted-foreground">해당 학생이 없습니다.</p>}
                {students.filter(s=>focusId?s.id===focusId:matches(s,query)).map(s=>{
                  const legacy=scope===common&&!usesCommon(s)
                  return <div key={s.id} className="space-y-2 py-4">
                    <p className="wrap-anywhere font-semibold">{s.name} <span className="text-xs font-normal text-muted-foreground">{details(s)}</span></p>
                    {legacy&&<p className="text-xs text-muted-foreground">기존 공통 신청은 해제만 가능합니다.</p>}
                    <div className="flex flex-wrap gap-2">
                      {active.map(k=>{
                        const enrollment=enrollmentForSlot(enrollments.filter(e=>e.student_id===s.id),k.id)
                        const checked=assigned.get(k.id)?.has(s.id)??false
                        const pending=enrollment&&enrollment.start_date>today
                        if(legacy&&!enrollment)return null
                        return <button key={k.id} disabled={busy} className={choice} aria-pressed={checked}
                          aria-label={s.name+' '+dayName(k.weekday)+'요일 '+(checked||pending?'해제':'배정')}
                          onClick={()=>{
                            if((pending||legacy)&&!window.confirm('기존 신청을 해제할까요?'))return
                            assign.mutate({student_id:s.id,clinic_slot_id:k.id,start_date:today,action:checked||pending?'unenroll':'enroll'})
                          }}>
                          {dayName(k.weekday)} {formatTime(k.starts_at)}
                          {pending?' · '+formatDate(enrollment.start_date)+'부터':enrollment?.end_date?' · '+formatDate(enrollment.end_date)+' 해제':''}
                        </button>
                      })}
                    </div>
                    {assign.isPending&&assign.variables?.student_id===s.id&&<p role="status" className="text-xs">저장 중…</p>}
                  </div>
                })}
              </div>
            </>}
            {panel==='attendance'&&<>
              <div className="flex shrink-0 items-center justify-between gap-1">
                <Button variant="ghost" size="icon" aria-label="이전 운영일" disabled={busy||!active.length} onClick={()=>changeDate(findClinicDate(date,-1,activeDays))}><ChevronLeft/></Button>
                <Input type="date" aria-label="출석 날짜" className="h-11 min-w-0 max-w-44 dark:[color-scheme:dark]" value={date} onChange={e=>changeDate(e.target.value)}/>
                <Button variant="ghost" size="icon" aria-label="다음 운영일" disabled={busy||!active.length} onClick={()=>changeDate(findClinicDate(date,1,activeDays))}><ChevronRight/></Button>
              </div>
              {attendance.isLoading?<p role="status">불러오는 중…</p>:attendance.isError?
                <Button variant="outline" onClick={()=>void attendance.refetch()}>출석 다시 불러오기</Button>:
                !slot?<p>운영하는 날이 아닙니다.</p>:<>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold">{formatDate(date)} · {timeRange(slot)}</p>
                    <Button variant="ghost" disabled={attendance.isFetching} onClick={()=>void attendance.refetch()}>새로고침</Button>
                  </div>
                  {!targets.length&&<p>신청한 학생이 없습니다.</p>}
                  <div className="divide-y divide-border">
                    {targets.map(s=>{
                      const record=records?.attendance.find(a=>a.student_id===s.id)
                      const status=changes[s.id]??record?.status
                      return <div key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1 basis-28 wrap-anywhere">
                          <p className="font-bold">{s.name}</p>
                          <p className="text-xs text-muted-foreground">{record?.scanned_at?'QR '+scanTime.format(new Date(record.scanned_at)):record?'수동 입력':'미출석'}</p>
                          {record?.qr_review&&<p className="text-xs font-bold text-amber-700 dark:text-amber-300">결석 후 스캔 · 확인 필요</p>}
                        </div>
                        <div className="flex gap-1">
                          {(['present','absent'] as const).map(value=>
                            <button className={choice} key={value} disabled={busy} aria-pressed={status===value}
                              aria-label={s.name+(value==='present'?' 출석':' 결석')}
                              onClick={()=>{
                                const next={...changes}
                                if(changes[s.id]===value||(!record?.qr_review&&record?.status===value))delete next[s.id]
                                else next[s.id]=value
                                setChanges(next)
                              }}>{value==='present'?'출석':'결석'}</button>)}
                        </div>
                      </div>
                    })}
                  </div>
                </>}
            </>}
          </>}
        </div>
        {!changedScope&&panel==='settings'&&<SheetFooter>
          <Button className="min-h-12" disabled={busy||!!invalidTime||(!inherits&&!hasSlotChanges)} onClick={()=>saveWeek()}>
            {busy?'저장 중…':inherits?'이 반만 저장':'시간표 저장'}
          </Button>
        </SheetFooter>}
        {!changedScope&&panel==='attendance'&&slot&&<SheetFooter>
          {missingTarget&&<p role="alert">신청 명단이 바뀌었어요. 출석 관리를 다시 열어 주세요.</p>}
          <Button className="min-h-12" disabled={busy||!dirty||attendance.isError||missingTarget}
            onClick={()=>saveAttendance.mutate({date,clinic_slot_id:slot.id,
              records:Object.entries(changes).map(([student_id,status])=>({student_id,status})),
            },{onSuccess:()=>setChanges({})})}>
            {busy?'저장 중…':dirty?Object.keys(changes).length+'명 변경 저장':'변경 저장'}
          </Button>
        </SheetFooter>}
      </SheetContent>
    </Sheet>
  </div>
}
