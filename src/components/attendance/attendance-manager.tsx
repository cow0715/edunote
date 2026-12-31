'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'

import { RosterSearch, searchRoster } from './roster-search'
import { NoticeChoice, ManualNotice, todayInKorea, validArrival } from './manual-notice'
import { QrArrival, noticeKind } from './qr-arrival'
import { rosterAtDate } from '@/lib/week-roster'
import { useState } from 'react'
import { runOrReport } from '@/lib/async-ui'
import { useSettingsEditState } from '@/components/grade/settings-edit-state'
import { Check, ListFilter, CheckCheck, LoaderCircle, Bell, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { toast } from '@/components/ui/feedback'
import { ClassStudent } from '@/lib/types'
import { useAttendance, useSaveAttendance } from '@/hooks/use-attendance'

interface Props {
  recordedStudentIds?: string[]
  classId: string
  classStudents: ClassStudent[]
  defaultDate?: string
  scheduledDates?: string[]  // 수업 스케줄 날짜 목록
}

type AttendanceStatus = 'present' | 'late' | 'absent'

const STATUS_LABEL: Record<AttendanceStatus, string> = {
  present: '출석',
  late: '지각',
  absent: '결석',
}

const STATUS_ORDER: AttendanceStatus[] = ['present', 'late', 'absent']

const KO_DAYS = ['일', '월', '화', '수', '목', '금', '토']

function todayStr() {
  return todayInKorea()
}

/** 목록에서 기준일과 가장 가까운 날짜 (순수 — 인자만 본다) */
function closestDate(dates: string[], target: string) {
  return dates.reduce((prev, cur) =>
    Math.abs(new Date(cur).getTime() - new Date(target).getTime()) <
    Math.abs(new Date(prev).getTime() - new Date(target).getTime()) ? cur : prev
  )
}

function getDayLabel(dateStr: string) {
  // "YYYY-MM-DD" → 로컬 요일 (timezone 이슈 방지용 T00:00 추가)
  const d = new Date(dateStr + 'T00:00:00')
  return KO_DAYS[d.getDay()] + '요일'
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr + 'T00:00:00')
  return `${d.getMonth() + 1}/${d.getDate()}`
}

function offsetDate(date: string, days: number) {
  const d = new Date(date + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export function AttendanceManager({ classId, classStudents, defaultDate, scheduledDates, recordedStudentIds = [] }: Props) {
  const initDate = defaultDate ?? todayStr()
  const [date, setDate] = useState(initDate)
  const [statusMap, setStatusMap] = useState<Record<string, AttendanceStatus>>({})
  const [manual,setManual]=useState<Record<string,string|undefined>>({})
  const [notify,setNotify]=useState<Record<string,boolean>>({})
  const [individual,setIndividual]=useState<Record<string,boolean>>({})
  const [query,setQuery]=useState('')
  const [priority,setPriority]=useState(true)
  const [missingOnly,setMissingOnly]=useState(false)
  const [savedMap, setSavedMap] = useState<Record<string, AttendanceStatus>>({})

  const { data: records, isLoading, isError, refetch } = useAttendance(classId, date)
  const saveAttendance = useSaveAttendance(classId)

  const activeStudents = rosterAtDate(classStudents, date, [...(records ?? []).map(record => record.student_id), ...(date === defaultDate ? recordedStudentIds : [])])

  const changedStudents = activeStudents.filter(student => statusMap[student.student_id] !== savedMap[student.student_id])
  const dirty = changedStudents.length > 0
  const changedSet=new Set(changedStudents)
  const blocked = saveAttendance.isPending || isLoading || isError || records === undefined
  const recordByStudent = new Map(records?.map(record => [record.student_id, record]))
  const conflicts=changedStudents.filter(cs=>records&&recordByStudent.get(cs.student_id)?.status!==savedMap[cs.student_id])
  const candidates=new Set(date===todayInKorea()&&(!scheduledDates?.length||scheduledDates.includes(date))
    ?changedStudents.filter(cs=>individual[cs.student_id]&&!cs.left_at&&statusMap[cs.student_id]!=='absent'&&!recordByStudent.get(cs.student_id)?.scanned_at)
    :[])
  const noticeControl=(cs:ClassStudent)=><ManualNotice key={cs.student_id} name={cs.student?.name??'학생'}
    time={manual[cs.student_id]} disabled={blocked}
    onChange={time=>setManual(prev=>({...prev,[cs.student_id]:time}))}/>
  const selectedNotice=(cs:ClassStudent)=>candidates.has(cs)?manual[cs.student_id]!==undefined:
    !!notify[cs.student_id]&&!!noticeKind(recordByStudent.get(cs.student_id))
  const recipients=changedStudents.filter(selectedNotice)
  const invalidTime=changedStudents.some(cs=>candidates.has(cs)&&!validArrival(manual[cs.student_id]))
  const missing = activeStudents.filter(student => !student.left_at && !statusMap[student.student_id])
  const missingCount = missing.length
  const filtered = missingOnly ? activeStudents.filter(cs=>(!cs.left_at&&!statusMap[cs.student_id])||candidates.has(cs)||selectedNotice(cs)) : activeStudents
  const large=activeStudents.length>=12
  const visibleStudents=searchRoster(filtered,query,cs=>cs.student?.name??'',
    large&&priority&&!missingOnly?cs=>!cs.left_at&&!savedMap[cs.student_id]:undefined)
  const hiddenChanges=changedStudents.filter(cs=>!visibleStudents.includes(cs)).length
  useSettingsEditState('attendance', dirty, saveAttendance.isPending)
  async function changeDate(next: string) {
    if (saveAttendance.isPending || (dirty && !await confirmAction('출결 변경을 저장하지 않고 날짜를 바꿀까요?'))) return
    setIndividual({}); setManual({}); setNotify({})
    setQuery(''); setMissingOnly(false); setStatusMap({}); setSavedMap({}); setDate(next)
  }

  // 서버 출결이 도착/갱신되면 편집용 맵을 다시 만든다 — 렌더 중 조정.
  // (effect + exhaustive-deps 억제 주석이면 React Compiler 가 이 컴포넌트를 건너뛴다)
  // records 초기값은 sentinel(undefined): 쿼리 캐시가 따뜻한 채 재마운트(설정 닫았다 열기)하면
  // useState({ records, date }) 는 동기화를 건너뛰어 statusMap 이 빈 채로 남는다
  const [syncedRecords, setSyncedRecords] = useState<{ records: typeof records; date: string }>({ records: undefined, date })
  if (syncedRecords.records !== records || syncedRecords.date !== date) {
    setSyncedRecords({ records, date })
    if (records) {
      const map: Record<string, AttendanceStatus> = {}
      records.forEach((r) => { map[r.student_id] = r.status })
      const draft={...map}
      if(dirty&&syncedRecords.date===date){
        // Preserve unsaved choices but accept live check-ins for untouched students.
        for(const {student_id:id} of changedStudents){
          draft[id]=statusMap[id]
          if(savedMap[id])map[id]=savedMap[id]
          else delete map[id]
        }
      }
      setStatusMap(draft)
      setSavedMap(map)
    }
  }

  // 스케줄 기반 prev/next
  function prevDate() {
    if (scheduledDates) {
      const idx = scheduledDates.indexOf(date)
      if (idx > 0) changeDate(scheduledDates[idx - 1])
    } else {
      changeDate(offsetDate(date, -7))
    }
  }

  function nextDate() {
    if (scheduledDates) {
      const idx = scheduledDates.indexOf(date)
      if (idx < scheduledDates.length - 1) changeDate(scheduledDates[idx + 1])
    } else {
      changeDate(offsetDate(date, 7))
    }
  }

  const isFirst = scheduledDates ? scheduledDates.indexOf(date) <= 0 : false
  const isLast = scheduledDates
    ? scheduledDates.indexOf(date) >= scheduledDates.length - 1
    : date >= todayStr()

  // 스케줄 기반일 때 현재 날짜가 목록에 없으면 가장 가까운 날짜로 맞추기
  // 스케줄 목록이 바뀌었는데 현재 날짜가 목록에 없으면 기준일과 가장 가까운 날짜로 맞춘다 — 렌더 중 조정
  // 초기값은 sentinel(undefined): 재마운트 때도 마운트 직후 한 번 검사해 목록 밖 날짜를 보정한다
  const [syncedSchedule, setSyncedSchedule] = useState<typeof scheduledDates>(undefined)
  if (syncedSchedule !== scheduledDates) {
    setSyncedSchedule(scheduledDates)
    if (scheduledDates && scheduledDates.length > 0 && !scheduledDates.includes(date)) {
      setDate(closestDate(scheduledDates, initDate))
    }
  }

  async function handleSave() {
    if (blocked || !dirty || invalidTime || conflicts.length) return
    const saved = { ...statusMap }
    await runOrReport(async () => {
      await saveAttendance.mutateAsync({
        date,
        records: changedStudents.map((cs) => ({
          student_id: cs.student_id,
          status: statusMap[cs.student_id],
          expected:savedMap[cs.student_id]??'',
          ...(candidates.has(cs)&&manual[cs.student_id]!==undefined
            ?{notify:true,arrivalTime:manual[cs.student_id]}
            :{notify:selectedNotice(cs)}),
          note: recordByStudent.get(cs.student_id)?.note ?? null,
        })),
      })
      setIndividual({})
      setNotify({})
      setManual({})
      setSavedMap(saved)
      await refetch()
      toast.success(recipients.length?'출결 저장 완료 · 알림톡 처리 결과는 학생별로 확인해 주세요.':'출결이 저장되었습니다')
    }, () => {
      toast.error('저장 결과를 확인하지 못했어요.')
      void refetch()
    })
  }

  async function retryNotice(cs:ClassStudent){
    const row=recordByStudent.get(cs.student_id)
    if(blocked||dirty||!row||!await confirmAction((cs.student?.name??'학생')+' 학생의 미발송 번호에만 알림톡을 다시 요청할까요?'))return
    saveAttendance.mutate({date,records:[{student_id:cs.student_id,status:row.status,expected:row.status,retry:true}]},{
      onSuccess:()=>toast.success('알림 재시도를 요청했어요. 학생별 결과를 확인해 주세요.')
    })
  }

  const rosterIds=new Set(classStudents.map(s=>s.student_id))
  const unmatched=records?.filter(r=>!rosterIds.has(r.student_id)).length??0
  const counts = { present: 0, late: 0, absent: 0 }
  activeStudents.forEach((cs) => { const status = statusMap[cs.student_id]; if (status) counts[status]++ })

  return (
    <div className="min-w-0 space-y-3">
      {unmatched>0&&<p role="status" className="rounded-xl bg-muted p-3 text-sm">출결 {unmatched}건은 명단에 연결되지 않아 제외했습니다. 반 배정 이력을 확인하세요.</p>}
      {/* 날짜 네비 */}
      <div className="grid gap-2">
        <div className="flex min-w-0 items-center gap-1">
          {scheduledDates ? (
            /* 스케줄 기반: 날짜 + 요일 표시 */
            <div className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
              <span className="text-2xl font-bold tracking-tight text-foreground">{formatDate(date)}</span>
              <span className="text-lg font-semibold">{getDayLabel(date)}</span>
              {records&&<span className="text-sm font-medium text-muted-foreground">{activeStudents.length}명</span>}
            </div>
          ) : (
            /* 자유 선택: date input */
            <FieldInput
              disabled={saveAttendance.isPending || isLoading}
              type="date"
              value={date}
              onChange={(e) => changeDate(e.target.value)}
              aria-label="수업일"
              className="min-h-12 min-w-0 rounded-xl bg-muted px-1 py-1 text-base sm:px-2 focus:outline-none focus:ring-1 focus:ring-primary"
            />
          )}

          <Button variant="ghost" size="sm" className="ml-auto size-12 p-0" onClick={prevDate} aria-label="이전 수업일" disabled={isFirst || saveAttendance.isPending || isLoading}>
            <ChevronLeft className="size-5" />
          </Button>

          <Button variant="ghost" size="sm" className="size-12 p-0" onClick={nextDate} aria-label="다음 수업일" disabled={isLast || saveAttendance.isPending || isLoading}>
            <ChevronRight className="size-5" />
          </Button>
        </div>

        {records&&<dl className="grid grid-cols-4 divide-x pt-1 pb-2 text-center tabular-nums">
          {[...STATUS_ORDER,'missing' as const].map(key=><div key={key}>
            <dt className="text-[13px] font-medium text-muted-foreground">{key==='missing'?'미기록':STATUS_LABEL[key]}</dt>
            <dd className={'mt-0.5 text-2xl font-bold '+(key==='present'?'text-[var(--share-blue-deep)]':key==='absent'&&counts.absent?'text-destructive':'')}>{key==='missing'?missingCount:counts[key]}</dd>
          </div>)}
        </dl>}
      </div>
      {!isLoading&&!isError&&(large||query)&&<RosterSearch query={query} onChange={setQuery} count={visibleStudents.length}
        priority={priority} onPriority={missingOnly?undefined:setPriority}/>}
      {query.trim()&&hiddenChanges>0?<p className="text-sm text-muted-foreground">검색 결과 밖의 변경 {hiddenChanges}명도 함께 저장됩니다.</p>:null}
      {!isLoading && !isError && activeStudents.length > 0 && <div className="flex flex-wrap items-center justify-between gap-1 [&_button]:min-h-11 [&_button]:px-2 [&_button]:text-[13px]">
        <Button id="attendance-filter" size="sm" variant="ghost" className="aria-pressed:bg-primary/10 aria-pressed:text-[var(--share-blue-deep)]" aria-pressed={missingOnly} disabled={blocked||(!missingOnly&&!missingCount)} onClick={()=>setMissingOnly(!missingOnly)}><ListFilter aria-hidden/>{missingOnly?'전체 학생 보기':'미기록만 보기'}</Button>
        {!query.trim()&&<Button size="sm" variant="ghost" disabled={blocked || missingCount === 0} onClick={() => setStatusMap(previous => ({...previous, ...Object.fromEntries(activeStudents.filter(student => !student.left_at && !previous[student.student_id]).map(student => [student.student_id, 'present' as const]))}))}><CheckCheck aria-hidden="true" className="size-4" />미기록 모두 출석</Button>}
      </div>}
      {/* 학생 목록 */}
      {isError&&<AlertMessage as="div" className="rounded-xl border border-destructive/30 p-3 text-sm">
        {records?'최신 출결을 확인할 수 없어 이전 명단을 표시합니다. 다시 조회하면 저장할 수 있어요.':'출결을 불러오지 못했습니다.'}
        <Button className="ml-2 min-h-11" size="sm" variant="outline" onClick={()=>void refetch()}>다시 조회</Button>
      </AlertMessage>}
      {isError&&!records?null:isLoading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-12 motion-safe:animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : activeStudents.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">수강 학생이 없어요</p>
      ) : (
        <div className="divide-y border-t">
          {query.trim()&&!visibleStudents.length?<p className="py-5 text-center text-sm">조건에 맞는 학생이 없습니다.</p>:null}
          {!query.trim()&&missingOnly&&!missingCount&&!candidates.size&&<p role="status" className="py-5 text-center text-sm">{dirty?'모두 입력했습니다. 출결을 저장해 주세요.':'미기록 학생이 없습니다.'}</p>}
          {visibleStudents.map((cs) => {
            const row=recordByStudent.get(cs.student_id)
            const kind=changedSet.has(cs)&&noticeKind(recordByStudent.get(cs.student_id))
            const status = statusMap[cs.student_id]
            return (
              <div key={cs.student_id} className="flex flex-wrap items-center gap-x-2 gap-y-2 py-2.5">
                <div className={'min-w-0 [overflow-wrap:anywhere] '+((cs.student?.name?.length??0)>6?'basis-full sm:flex-1':'flex-1')}>
                  <div className="text-base font-semibold text-foreground">{cs.student?.name}</div>
                  <QrArrival row={recordByStudent.get(cs.student_id)}/>
                  {cs.left_at&&<span className="text-xs text-muted-foreground">이전 수강생</span>}
                  {!status && <span className="text-xs text-muted-foreground">미기록</span>}
                  {recordByStudent.get(cs.student_id)?.note && <p className="mt-0.5 break-words text-xs text-muted-foreground">{recordByStudent.get(cs.student_id)?.note}</p>}
                </div>
                <div role="group" aria-label={(cs.student?.name??'학생')+' 출결'} className={'grid grid-cols-3 gap-0.5 rounded-xl bg-muted p-0.5 '+((cs.student?.name?.length??0)>6?'max-sm:w-full':'')}>
                  {STATUS_ORDER.map((s) => (
                    <ActionControl
                      key={s}
                      aria-label={`${cs.student?.name ?? '학생'} ${STATUS_LABEL[s]}`}
                      aria-pressed={status === s}
                      disabled={blocked}
                      onClick={event => {
                        if(missingOnly&&(s==='absent'||date!==todayInKorea())){
                          const row=event.currentTarget.parentElement?.parentElement
                          const next=row?.nextElementSibling??row?.previousElementSibling
                          const target=next?.querySelector('button')??document.getElementById('attendance-filter')
                          target?.focus({preventScroll:true})
                        }
                        setNotify(prev=>({...prev,[cs.student_id]:s!==savedMap[cs.student_id]&&noticeKind(recordByStudent.get(cs.student_id))==='출결 정정'}))
                        setIndividual(prev=>({...prev,[cs.student_id]:true}))
                        if(s==='absent'||s===savedMap[cs.student_id])setManual(prev=>({...prev,[cs.student_id]:undefined}))
                        setStatusMap((prev) => ({ ...prev, [cs.student_id]: s }))
                      }}
                      className={'flex min-h-12 min-w-12 items-center justify-center gap-0.5 rounded-[10px] px-1 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:min-w-20 '+(status!==s?'text-foreground/70 hover:bg-background': 'bg-background font-bold ring-1 ring-border '+(s==='present'?'text-[var(--share-blue-deep)]':s==='absent'?'text-destructive':'text-foreground'))}
                    >
                      {status===s&&<Check aria-hidden className="size-3.5 stroke-[3]"/>}
                      {STATUS_LABEL[s]}
                    </ActionControl>
                  ))}
                </div>
                {!dirty&&date===todayInKorea()&&['failed','no_phone'].includes(row?.qr_notice??'')&&
                  <ActionControl treatment="surface" type="button" disabled={blocked} className="min-h-12 w-full rounded-xl bg-primary/10 text-sm font-semibold text-[var(--share-blue-deep)] hover:bg-primary/15"
                    aria-label={cs.student?.name+' 알림톡 재시도'} onClick={()=>retryNotice(cs)}>알림톡 재시도</ActionControl>}
                {(candidates.has(cs)||kind)&&<div className="w-full border-l-2 border-primary/30 pl-3 has-[input:checked]:border-primary has-[input:checked]:pb-2">
                  {kind?<NoticeChoice name={cs.student?.name??'학생'} kind={kind} checked={!!notify[cs.student_id]} disabled={blocked}
                    onChange={send=>setNotify(prev=>({...prev,[cs.student_id]:send}))}/>:noticeControl(cs)}
                </div>}
              </div>
            )
          })}
        </div>
      )}

      {conflicts.length>0&&<AlertMessage as="div" className="grid gap-2 rounded-xl bg-muted p-3 text-sm">
        <p>{conflicts.map(cs=>cs.student?.name).join(', ')} 학생의 출결이 다른 곳에서 변경됐어요. 최신 기록을 불러온 후 다시 선택해 주세요.</p>
        <Button variant="outline" className="min-h-12" onClick={()=>{
          const latest={...savedMap},draft={...statusMap}
          for(const {student_id:id} of conflicts){
            const row=recordByStudent.get(id)
            if(row)latest[id]=draft[id]=row.status
            else {delete latest[id];delete draft[id]}
            setManual(prev=>({...prev,[id]:undefined}))
            setNotify(prev=>({...prev,[id]:false}))
          }
          setSavedMap(latest);setStatusMap(draft)
        }}>충돌한 학생만 최신 기록 적용</Button>
      </AlertMessage>}
      {saveAttendance.isError&&!isError&&<AlertMessage className="text-sm text-destructive">저장 결과를 확인하지 못했어요. 입력한 내용은 유지돼요. 최신 출결을 확인하고 다시 시도해 주세요.</AlertMessage>}
      {activeStudents.length > 0 && (
        <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 border-t bg-background pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <p role="status" className="text-[13px] font-medium text-muted-foreground">{isError?'조회 필요':isLoading?'출결 조회 중…':saveAttendance.isPending ? '출결 저장 중…' : dirty ? `${changedStudents.length}명 변경 · 미저장` : missingCount > 0 ? `미기록 ${missingCount}명` : '출결 저장됨'}</p>
          {!dirty&&!missingCount&&!blocked&&!isLast&&<Button className="min-h-11" size="sm" variant="outline" onClick={nextDate} disabled={isLast}>다음 날짜로</Button>}
          <Button className="min-h-14 flex-1 whitespace-normal rounded-2xl text-[15px] font-semibold sm:flex-none sm:px-8" variant="action" onClick={handleSave} disabled={blocked || !dirty || invalidTime || !!conflicts.length} size="sm">
            {saveAttendance.isPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : recipients.length>0?<Bell aria-hidden className="size-4"/>:null}
            {saveAttendance.isPending ? '저장 중…' : recipients.length?'저장 · 학생 '+recipients.length+'명 알림 요청':'출결 저장'}
          </Button>
        </div>
      )}
    </div>
  )
}
