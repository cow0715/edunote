'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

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
const dayName = (day:ClinicWeekday)=>WEEKDAYS.find(d=>d.key===day)!.label
function qrClock(time:string,offset:number){
  const [hour,minute]=time.split(':').map(Number)
  const minutes=Math.min(1439,Math.max(0,hour*60+minute+offset))
  return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':')
}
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
  const [scope,setScope]=useState('')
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
  const inClass=(s:ClinicStudent,id:string)=>s.classes.some(c=>c.id===id)
  const label=(id:string)=>classes.find(c=>c.id===id)?.name??'반 선택'
  const visibleSlots=allSlots.filter((slot):slot is ClinicSlot & {class_id:string} =>
    !!slot.class_id&&slot.is_active&&!slot.use_common&&classes.some(c=>c.id===slot.class_id))
  const groups=visibleSlots.filter(slot=>filter==='all'||slot.class_id===filter)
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
    assigned.get(slot.id)?.has(s.id)&&inClass(s,slot.class_id)
  )]))
  const slots=sortedSlots(allSlots.filter(s=>s.class_id===scope))
  const active=slots.filter(s=>s.is_active)
  const activeDays=new Set(active.map(s=>s.weekday))
  const attendance=useClinicAttendance(panel==='attendance'&&scope?date:'',scope)
  const records=attendance.data
  const slot=records?.slot
  const students=allStudents.filter(s=>inClass(s,scope))
  const targets=students.filter(s=>records?.enrollments.some(e=>e.student_id===s.id))
  const missingTarget=Object.keys(changes).some(id=>!targets.some(s=>s.id===id))
  const defaultSlotDrafts=buildDefaultSlots(slots)
  const slotDrafts=draft??defaultSlotDrafts
  const hasSlotChanges=!!draft&&JSON.stringify(draft)!==JSON.stringify(defaultSlotDrafts)
  const invalidTime=slotDrafts.find(s=>s.is_active&&(!s.starts_at||!s.ends_at||s.starts_at>=s.ends_at))
  const dirty=hasSlotChanges||Object.keys(changes).length>0
  const changedScope=!classes.some(c=>c.id===scope)
  function resetDraft(){
    setDraft(null)
    setChanges({})
    setQuery('')
    setFocusId('')
  }
  function canLeave(){
    return !busy&&(!dirty||confirmAction('저장하지 않은 변경을 버릴까요?'))
  }
  function open(kind:Panel,id=filter,studentId=''){
    opener.current=document.activeElement as HTMLElement
    resetDraft()
    setPanel(kind)
    const first=groups.find(s=>s.weekday===selected)
    setScope(id==='all'?(first?.class_id??classes[0]?.id??''):id)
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
  function saveWeek(){
    if(!scope||!hasSlotChanges||invalidTime)return
    saveSlots.mutate({class_id:scope,slots:slotDrafts},{
      onSuccess:()=>{setFilter(scope);setDay(undefined);close()},
    })
  }
  async function changeDate(value:string){
    if(value&&(!dirty||await canLeave())){setChanges({});setDate(value)}
  }
  const options=classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)
  if(isLoading)return <div role="status">클리닉을 불러오고 있어요.</div>
  if(!data)return <Button variant="outline" onClick={()=>void refetch()}>클리닉 다시 불러오기</Button>
  if(!classes.length)return <section className="rounded-3xl bg-card p-6">
    <h1 className="text-page font-bold">클리닉</h1>
    <p className="mt-3 text-muted-foreground">먼저 수업 관리에서 반을 등록해 주세요.</p>
  </section>
  return <div className="min-w-0 space-y-5 text-foreground">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-page font-bold">클리닉</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="min-h-11" onClick={()=>open('attendance')}><ScanLine/>출석 관리</Button>
        {selected&&<Button variant="outline" className="min-h-11" onClick={()=>open('settings')}><Settings2/>운영 설정</Button>}
      </div>
    </header>
    {isError&&<AlertMessage as="div">명단을 갱신하지 못했어요. <ActionControl className="min-h-11" onClick={()=>void refetch()}>다시 시도</ActionControl></AlertMessage>}
    <section className="min-w-0 space-y-5 rounded-panel bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">신청 명단</h2>
        <NativeSelect aria-label="반 선택" className={selectStyle+' w-full min-[360px]:w-auto min-[360px]:max-w-[62%]'} value={filter} onChange={e=>{setFilter(e.target.value);setDay(undefined);setSearch('')}}>
          <option value="all">전체 반</option>{options}
        </NativeSelect>
      </div>
      {days.size>0&&<div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7" aria-label="운영 요일">
        {WEEKDAYS.map(d=>{
          const count=groups.filter(s=>s.weekday===d.key).reduce((n,s)=>n+(roster.get(s.id)?.length??0),0)
          return <ActionControl key={d.key} disabled={!days.has(d.key)} aria-pressed={selected===d.key}
            className={choice+' flex flex-wrap items-center justify-center gap-1 px-1 py-2'} onClick={()=>setDay(d.key)}>
            {d.label}<span className="text-xs tabular-nums">{days.has(d.key)?count:'–'}</span>
          </ActionControl>
        })}
      </div>}
      {!selected?<div className="space-y-4 py-10 text-center">
        <h3 className="text-lg font-bold">운영 중인 요일이 없어요.</h3><p className="text-sm text-muted-foreground">반별로 요일과 시간을 정하면 학생이 신청할 수 있어요.</p>
        <Button size="lg" onClick={()=>open('settings')}>운영 설정</Button>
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
          const scopeId=item.class_id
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
    <Sheet open={!!panel} onOpenChange={async value=>{if(!value&&!busy&&(!dirty||await canLeave()))close()}}>
      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-[540px]" onCloseAutoFocus={e=>{e.preventDefault();opener.current?.focus()}}>
        <SheetHeader className="pr-12">
          <SheetTitle>{panel&&titles[panel]}</SheetTitle>
          <SheetDescription>{panel==='settings'?'반별로 운영할 요일과 시간을 정하세요.':panel==='assign'?'요일을 누르면 오늘부터 바로 반영됩니다.':'QR 스캔 시각을 확인하고 필요한 학생만 수정하세요.'}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 pb-6">
          <label className="grid shrink-0 gap-2 text-sm font-semibold">적용 반
            <NativeSelect className={selectStyle} value={scope} disabled={busy} onChange={async e=>{
              const value=e.target.value
              if(!dirty||await canLeave()){resetDraft();setScope(value)}
            }}>
              {options}
            </NativeSelect>
          </label>
          {changedScope?<AlertMessage>반 목록이 변경됐습니다. 다른 반을 선택하세요.</AlertMessage>:<>
            {panel==='settings'&&<>
              <p className="text-sm text-muted-foreground">이 반의 재원생만 신청할 수 있어요. 요일을 끄면 기존 배정은 유지되고 신청과 QR 출석은 중지됩니다.</p>
              <fieldset disabled={busy} className="min-w-0 space-y-4">
                <legend className="mb-2 text-sm font-bold">운영 요일</legend>
            <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
              {slotDrafts.map(slot=>{
                const day = WEEKDAYS.find(item=>item.key===slot.weekday)!
                return <ActionControl key={slot.weekday} type="button"
                  aria-label={day.label+' 운영'} aria-pressed={slot.is_active}
                  onClick={()=>updateSlotDraft(slot.weekday,{is_active:!slot.is_active})}
                  className={`${hoverStyles.choice} flex min-h-11 items-center justify-center gap-1 rounded-xl text-sm font-bold transition-colors ${slot.is_active
                    ? 'bg-blue-600 text-white dark:bg-accent dark:text-accent-foreground'
                    : 'bg-muted text-muted-foreground hover:bg-accent'}`}>
                  {slot.is_active && <Check className="size-3.5" aria-hidden/>}{day.label}
                </ActionControl>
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

          {invalidTime && <AlertMessage className="mt-2 text-sm text-destructive">
            {WEEKDAYS.find(day=>day.key===invalidTime.weekday)?.full} 시작 시각과 그보다 늦은 종료 시각을 입력하세요.
          </AlertMessage>}
              </fieldset>
              <section className="grid gap-2 text-sm">
                <h3 className="font-bold">반 QR 출석 가능 시간</h3>
                <p className="text-muted-foreground">신청한 학생만 당일 시작 60분 전부터 종료 30분 후까지 출석할 수 있어요.</p>
                {slotDrafts.filter(s=>s.is_active&&s.starts_at&&s.ends_at&&s.starts_at<s.ends_at).map(s=>
                  <p key={s.weekday} className="flex justify-between tabular-nums"><span>{dayName(s.weekday)}</span>
                    <b>{qrClock(s.starts_at,-60)} – {qrClock(s.ends_at,30)}</b></p>)}
              </section>
            </>}
            {panel==='assign'&&<>
              {!active.length&&<Button variant="outline" onClick={()=>setPanel('settings')}>운영 요일 설정하기</Button>}
              <Input type="search" className="h-11 shrink-0" aria-label="배정할 학생 검색" placeholder="이름, 학교, 반 검색" value={query}
                onChange={e=>{setFocusId('');setQuery(e.target.value)}}/>
              {focusId&&<Button variant="outline" onClick={()=>setFocusId('')}>전체 학생 보기</Button>}
              <div className="divide-y divide-border">
                {!students.some(s=>focusId?s.id===focusId:matches(s,query))&&<p className="text-sm text-muted-foreground">해당 학생이 없습니다.</p>}
                {students.filter(s=>focusId?s.id===focusId:matches(s,query)).map(s=>{
                  return <div key={s.id} className="space-y-2 py-4">
                    <p className="wrap-anywhere font-semibold">{s.name} <span className="text-xs font-normal text-muted-foreground">{details(s)}</span></p>
                    <div className="flex flex-wrap gap-2">
                      {active.map(k=>{
                        const enrollment=enrollmentForSlot(enrollments.filter(e=>e.student_id===s.id),k.id)
                        const checked=assigned.get(k.id)?.has(s.id)??false
                        const pending=enrollment&&enrollment.start_date>today
                        return <ActionControl key={k.id} disabled={busy} className={choice} aria-pressed={checked}
                          aria-label={s.name+' '+dayName(k.weekday)+'요일 '+(checked||pending?'해제':'배정')}
                          onClick={async ()=>{
                            if(pending&&!await confirmAction('기존 신청을 해제할까요?'))return
                            assign.mutate({student_id:s.id,clinic_slot_id:k.id,start_date:today,action:checked||pending?'unenroll':'enroll'})
                          }}>
                          {dayName(k.weekday)} {formatTime(k.starts_at)}
                          {pending?' · '+formatDate(enrollment.start_date)+'부터':enrollment?.end_date?' · '+formatDate(enrollment.end_date)+' 해제':''}
                        </ActionControl>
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
              {attendance.isLoading?<ViewStatus loading role="status">불러오는 중…</ViewStatus>:attendance.isError?
                <Button variant="outline" onClick={()=>void attendance.refetch()}>출석 다시 불러오기</Button>:
                !slot?<p>운영하는 날이 아닙니다.</p>:<>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold">{formatDate(date)} · {timeRange(slot)}</p>
                    <Button variant="ghost" disabled={attendance.isFetching} onClick={()=>void attendance.refetch()}>새로고침</Button>
                  </div>
                  {!targets.length&&<ViewStatus>신청한 학생이 없습니다.</ViewStatus>}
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
                            <ActionControl className={choice} key={value} disabled={busy} aria-pressed={status===value}
                              aria-label={s.name+(value==='present'?' 출석':' 결석')}
                              onClick={()=>{
                                const next={...changes}
                                if(changes[s.id]===value||(!record?.qr_review&&record?.status===value))delete next[s.id]
                                else next[s.id]=value
                                setChanges(next)
                              }}>{value==='present'?'출석':'결석'}</ActionControl>)}
                        </div>
                      </div>
                    })}
                  </div>
                </>}
            </>}
          </>}
        </div>
        {!changedScope&&panel==='settings'&&<SheetFooter>
          <Button className="min-h-12" disabled={busy||!!invalidTime||!hasSlotChanges} onClick={()=>saveWeek()}>
            {busy?'저장 중…':'시간표 저장'}
          </Button>
        </SheetFooter>}
        {!changedScope&&panel==='attendance'&&slot&&<SheetFooter>
          {missingTarget&&<AlertMessage>신청 명단이 바뀌었어요. 출석 관리를 다시 열어 주세요.</AlertMessage>}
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
