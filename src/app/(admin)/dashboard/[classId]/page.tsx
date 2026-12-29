'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { ViewStatus } from '@/components/ui/view-status'
import { toast } from '@/components/ui/feedback'
import { NativeSelect } from '@/components/ui/native-select'

import {AdminTour} from '@/components/course/admin-tour'
import {directPortalEnabled} from '@/lib/direct-portal'

import { ClassAssistants } from '@/app/(admin)/assistants/assistant-manager'
import { CourseDialog } from '@/components/course/course-panel'
import { ClassQrSettings } from '@/components/course/class-qr-settings'
import { use, useRef, useState } from 'react'
import { errorMessage, runOrReport } from '@/lib/async-ui'
import Link from 'next/link'
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Link as LinkIcon,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  UserMinus,
  UserPlus,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Class, ClassPeriod, ClassStudent, Student, Week } from '@/lib/types'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useClassStudents, useStudents, useAddClassStudent, useRemoveClassStudent } from '@/hooks/use-students'
import { useWeeks, useMoveWeekDate } from '@/hooks/use-weeks'
import {
  useActivateClassPeriod,
  useClassPeriods,
  useCreateClassPeriod,
  useDeleteClassPeriod,
  useExtendWeeks,
  useSyncWeeks,
  useUpdateClassPeriod,
} from '@/hooks/use-classes'
import { ClassPeriodControls } from '@/components/classes/class-period-controls'
import { buildWeekDisplayMap, isWeekInPeriod } from '@/lib/class-periods'

const DAY_LABEL: Record<string, string> = {
  mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토', sun: '일',
}
const DOW = ['일', '월', '화', '수', '목', '금', '토']

async function fetchClass(id: string): Promise<Class> {
  const res = await fetch(`/api/classes/${id}`)
  if (!res.ok) throw new Error('수업 정보를 불러올 수 없습니다')
  return res.json()
}

// 수업일 → weekId 맵 생성
// week.start_date는 수업일 자체 (generateSessionDates가 각 수업일을 별도 주차로 저장)
function buildDateWeekMap(weeks: Week[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const week of weeks) {
    if (week.start_date) map.set(week.start_date, week.id)
  }
  return map
}

function todayLocalStr() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dateKeyToDay(date: string) {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return DOW[d.getDay()]
}

function dateKeyToScheduleDay(date: string) {
  const d = new Date(`${date}T00:00:00`)
  if (Number.isNaN(d.getTime())) return ''
  return ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][d.getDay()]
}

function formatDateWithDay(date?: string | null) {
  if (!date) return ''
  const day = dateKeyToDay(date)
  return day ? `${date} (${day})` : date
}

function previousDate(date: string) {
  const d = new Date(`${date}T00:00:00`)
  d.setDate(d.getDate() - 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}



type PeriodDraft = {
  periodId: string
  semester: string
  examType: ClassPeriod['exam_type']
  label: string
  startDate: string
  endDate: string
  isCurrent: boolean
}

type ClassVocabExportWord = {
  id: string
  week_id: string
  number: number
  passage_label: string | null
  english_word: string
  part_of_speech: string | null
  correct_answer: string | null
  synonyms: string[] | null
  antonyms: string[] | null
  derivatives: string | null
  example_sentence: string | null
  example_translation: string | null
}

type ClassVocabExportData = {
  weeks: Pick<Week, 'id' | 'class_id' | 'week_number' | 'start_date'>[]
  words: ClassVocabExportWord[]
}

function csvEscape(value: unknown) {
  const text = Array.isArray(value) ? value.join(', ') : String(value ?? '')
  return `"${text.replace(/"/g, '""')}"`
}

function sanitizeFileName(value: string) {
  return value.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'vocab'
}

function formatVocabList(values: string[] | null | undefined) {
  return (values ?? []).filter(Boolean).join(', ')
}

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// ── 달력 컴포넌트 (pointer events 드래그) ─────────────────────────────────────
function ClassCalendar({
  classStartDate,
  classEndDate,
  initialDate,
  dateWeekMap,
  weekLabelMap,
  classId,
  onDrop,
}: {
  classStartDate: string
  classEndDate: string
  initialDate?: string
  dateWeekMap: Map<string, string>
  weekLabelMap: Map<string, string>
  classId: string
  onDrop: (weekId: string, newDate: string) => void
}) {
  const [year, setYear] = useState(() => {
    const today = todayLocalStr()
    const s = classStartDate.slice(0, 10)
    const e = classEndDate.slice(0, 10)
    if (today >= s && today <= e) return new Date().getFullYear()
    return parseInt((initialDate ?? classStartDate).slice(0, 4), 10)
  })
  const [month, setMonth] = useState(() => {
    const today = todayLocalStr()
    const s = classStartDate.slice(0, 10)
    const e = classEndDate.slice(0, 10)
    if (today >= s && today <= e) return new Date().getMonth() + 1
    return parseInt((initialDate ?? classStartDate).slice(5, 7), 10)
  })

  const pointer = useRef<{ id: number; weekId: string; x: number; y: number } | null>(null)
  const suppressClick = useRef(false)
  const [draggingWeekId, setDraggingWeekId] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  const minYear = parseInt(classStartDate.slice(0, 4), 10)
  const minMonth = parseInt(classStartDate.slice(5, 7), 10)
  const maxYear = parseInt(classEndDate.slice(0, 4), 10)
  const maxMonth = parseInt(classEndDate.slice(5, 7), 10)

  const canPrev = year > minYear || (year === minYear && month > minMonth)
  const canNext = year < maxYear || (year === maxYear && month < maxMonth)

  function prev() {
    if (month === 1) { setYear(y => y - 1); setMonth(12) }
    else setMonth(m => m - 1)
  }
  function next() {
    if (month === 12) { setYear(y => y + 1); setMonth(1) }
    else setMonth(m => m + 1)
  }

  const daysInMonth = new Date(year, month, 0).getDate()
  const startDow = new Date(year, month - 1, 1).getDay()

  const cells: (number | null)[] = []
  for (let i = 0; i < startDow; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const toDateStr = (d: number) =>
    `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`

  const today = todayLocalStr()
  const rangeStart = classStartDate.slice(0, 10)
  const rangeEnd = classEndDate.slice(0, 10)

  function dropDate(e: React.PointerEvent) {
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-date]')
    return cell?.dataset.date
  }

  function handlePointerMove(e: React.PointerEvent) {
    const start = pointer.current
    if (!start || start.id !== e.pointerId) return
    if (!suppressClick.current) {
      if (Math.hypot(e.clientX - start.x, e.clientY - start.y) < 6) return
      suppressClick.current = true
      setDraggingWeekId(start.weekId)
    }
    setDropTarget(dropDate(e) ?? null)
  }

  function cancelDrag() {
    pointer.current = null
    setDraggingWeekId(null)
    setDropTarget(null)
  }

  function handlePointerUp(e: React.PointerEvent) {
    const start = pointer.current
    if (!start || start.id !== e.pointerId) return
    const date = suppressClick.current && dropDate(e)
    cancelDrag()
    if (date) onDrop(start.weekId, date)
  }

  const hasLessons = cells.some(day => day && dateWeekMap.has(toDateStr(day)))

  return (
    <div className="@container">
      <div className="mb-3 flex items-center justify-between">
        <Button size="icon" variant="ghost" className="size-11" aria-label="이전 달" onClick={prev} disabled={!canPrev}>
          <ChevronLeft aria-hidden="true" />
        </Button>
        <p className="text-sm font-semibold" aria-live="polite" aria-atomic="true">{year}년 {month}월</p>
        <Button size="icon" variant="ghost" className="size-11" aria-label="다음 달" onClick={next} disabled={!canNext}>
          <ChevronRight aria-hidden="true" />
        </Button>
      </div>

      {/* 7열에 44px씩 확보할 수 없는 폭에서는 수업일만 목록으로 표시한다. */}
      <div className="flex flex-col gap-y-1 @min-[19.25rem]:grid @min-[19.25rem]:grid-cols-7">
        {DOW.map(day => (
          <div key={day} aria-hidden="true" className="hidden pb-1 text-center text-xs font-medium text-muted-foreground @min-[19.25rem]:block">{day}</div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`empty-${i}`} className="hidden @min-[19.25rem]:block" />
          const date = toDateStr(day)
          const weekId = dateWeekMap.get(date)
          const isToday = date === today
          const inRange = date >= rangeStart && date <= rangeEnd
          if (weekId) {
            const label = weekLabelMap.get(weekId)
            return (
              <Link
                key={weekId}
                href={`/dashboard/${classId}/weeks/${weekId}`}
                data-weekid={weekId}
                title={label}
                aria-label={`${year}년 ${month}월 ${day}일 (${DOW[i % 7]}) ${label} 수업 열기`}
                aria-current={isToday ? 'date' : undefined}
                draggable={false}
                onPointerDown={e => {
                  if (!e.isPrimary || e.button !== 0) return
                  suppressClick.current = false
                  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
                  e.currentTarget.setPointerCapture(e.pointerId)
                  pointer.current = { id: e.pointerId, weekId, x: e.clientX, y: e.clientY }
                }}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={cancelDrag}
                onLostPointerCapture={cancelDrag}
                onClick={e => {
                  // 드롭 직후 합성된 클릭만 막고 Enter로 여는 링크는 유지한다.
                  if (suppressClick.current && e.detail > 0) e.preventDefault()
                }}
                className="flex min-h-11 min-w-11 items-center gap-2 rounded-xl px-2 text-sm font-medium select-none hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring @min-[19.25rem]:touch-none @min-[19.25rem]:justify-center @min-[19.25rem]:px-0"
              >
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground
                  ${draggingWeekId === weekId ? 'opacity-50' : ''}
                  ${isToday ? 'ring-2 ring-primary ring-offset-2 ring-offset-card' : ''}`}>{day}</span>
                <span className="min-w-0 break-words @min-[19.25rem]:hidden">{DOW[i % 7]}요일 · {label}</span>
                <ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground @min-[19.25rem]:hidden" aria-hidden="true" />
              </Link>
            )
          }
          return (
            <div
              key={date}
              data-date={inRange ? date : undefined}
              aria-hidden="true"
              className="hidden min-h-11 items-center justify-center @min-[19.25rem]:flex"
            >
              <span className={`flex size-7 items-center justify-center rounded-full text-xs select-none
                ${dropTarget === date ? 'bg-primary text-primary-foreground' :
                  draggingWeekId && inRange ? 'border border-dashed border-primary text-primary' :
                  isToday ? 'border border-primary font-semibold text-primary' :
                  inRange ? 'text-muted-foreground' : 'text-muted-foreground/50'}`}>{day}</span>
            </div>
          )
        })}
      </div>
      {!hasLessons && <p className="py-3 text-center text-sm text-muted-foreground">이달에는 수업이 없어요.</p>}
      <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
        {draggingWeekId ? `${weekLabelMap.get(draggingWeekId)} 수업을 옮길 날짜에서 놓으세요.` : (
          <>수업일을 누르면 해당 수업이 열려요.<span className="hidden @min-[19.25rem]:inline"> 빈 날짜로 끌어서 수업일을 바꿀 수 있어요.</span></>
        )}
      </p>
    </div>
  )
}

// ── 메인 페이지 ───────────────────────────────────────────────────────────────
export default function ClassDetailPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = use(params)
  const [moveDraft, setMoveDraft] = useState<{ weekId: string; date: string } | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [addStep, setAddStep] = useState<{ studentId: string; name: string; joinedAt: string } | null>(null)
  const [removeTarget, setRemoveTarget] = useState<{ studentId: string; name: string; leftAt: string } | null>(null)
  const [extendCount, setExtendCount] = useState('4')
  const [viewPeriodId, setViewPeriodId] = useState<string | null>(null)
  const [periodWizardOpen, setPeriodWizardOpen] = useState(false)
  const [periodConfirm, setPeriodConfirm] = useState(false)
  const [periodEdit, setPeriodEdit] = useState<PeriodDraft | null>(null)
  const [deletePeriodTarget, setDeletePeriodTarget] = useState<ClassPeriod | null>(null)
  const [activatePeriodTarget, setActivatePeriodTarget] = useState<ClassPeriod | null>(null)
  const [periodForm, setPeriodForm] = useState({
    semester: '1',
    examType: 'other' as 'midterm' | 'final' | 'other',
    label: '수능 과정',
    startDate: todayLocalStr(),
  })

  const { data: cls, isLoading: classLoading } = useQuery({
    queryKey: ['class', classId],
    queryFn: () => fetchClass(classId),
  })
  const { data: classStudents = [],isError:studentsError,isLoading:studentsLoading,refetch:reloadStudents } = useClassStudents(classId)
  const [rosterOpen,setRosterOpen]=useState(false)
  const [rosterName,setRosterName]=useState('')
  const largeRoster=classStudents.length>12
  const rosterTerm=largeRoster?rosterName.replace(/\s/g,'').toLowerCase():''
  const visibleRoster=(classStudents as ClassStudent[]).filter(row=>!rosterTerm||row.student?.name?.replace(/\s/g,'').toLowerCase().includes(rosterTerm))

  const { data: allStudents = [] } = useStudents()
  const { data: weeks = [] } = useWeeks(classId)
  const { data: periods = [], isLoading: periodsLoading, isError: periodsError, refetch: refetchPeriods } = useClassPeriods(classId)
  const addStudent = useAddClassStudent(classId)
  const removeStudent = useRemoveClassStudent(classId)
  const syncWeeks = useSyncWeeks(classId)
  const extendWeeks = useExtendWeeks(classId)
  const moveWeekDate = useMoveWeekDate(classId)
  const createPeriod = useCreateClassPeriod(classId)
  const activatePeriod = useActivateClassPeriod(classId)
  const updatePeriod = useUpdateClassPeriod(classId)
  const deletePeriod = useDeleteClassPeriod(classId)

  const enrolledIds = new Set((classStudents as ClassStudent[]).map((cs) => cs.student_id))
  const unenrolled = (allStudents as Student[]).filter((s) => !enrolledIds.has(s.id))

  function handleRemoveClick(studentId: string, name: string) {
    setRemoveTarget({ studentId, name, leftAt: todayLocalStr() })
  }

  function confirmRemove() {
    if (!removeTarget) return
    removeStudent.mutate({ studentId: removeTarget.studentId, left_at: removeTarget.leftAt }, {
      onSuccess: () => setRemoveTarget(null),
    })
  }

  function confirmAdd() {
    if (!addStep) return
    addStudent.mutate({ student_id: addStep.studentId, joined_at: addStep.joinedAt }, {
      onSuccess: () => {
        setAddStep(null)
        setAddOpen(false)
      },
    })
  }


  if (classLoading) return <div role="status" aria-label="수업 불러오는 중" className="h-8 w-48 rounded bg-[var(--share-box)] motion-safe:animate-pulse" />
  if (!cls) return <p className="text-sm text-muted-foreground">수업을 찾을 수 없습니다</p>

  const className = cls.name
  const scheduleDays = cls.schedule_days ?? []
  const scheduleLabel = scheduleDays.length > 0
    ? `주 ${scheduleDays.length}회 (${scheduleDays.map((d) => DAY_LABEL[d] ?? d).join('·')})`
    : '요일 미설정'

  const dateWeekMap = buildDateWeekMap(weeks as Week[])
  const weekDisplayMap = buildWeekDisplayMap(weeks as Week[], periods)
  const weekLabelMap = new Map<string, string>((weeks as Week[]).map((w) => [
    w.id,
    weekDisplayMap.get(w.id)?.displayLabel ?? `${w.week_number}주차`,
  ]))
  const currentPeriod = periods.find((p) => p.is_current)
  const selectedPeriod = viewPeriodId === 'all' ? undefined : periods.find(p => p.id === viewPeriodId) ?? currentPeriod
  const visibleWeeks = selectedPeriod ? weeks.filter(week => isWeekInPeriod(week, selectedPeriod)) : weeks
  const latestPeriod = [...periods].sort((a, b) => b.start_date.localeCompare(a.start_date))[0]
  const orderedPeriods = [...periods].sort((a, b) => {
    const byDate = a.start_date.localeCompare(b.start_date)
    return byDate !== 0 ? byDate : a.sort_order - b.sort_order
  })
  const sortedClassWeeks = (weeks as Week[])
    .filter((week) => !!week.start_date)
    // `(a ?? '').localeCompare(...) || (숫자)` 처럼 ?? 를 품은 값을 || 의 좌변에 두면
    // React Compiler 가 이 컴포넌트를 통째로 건너뛴다. 중간 변수로 풀어 쓴다.
    .sort((a, b) => {
      const byDate = (a.start_date ?? '').localeCompare(b.start_date ?? '')
      return byDate !== 0 ? byDate : a.week_number - b.week_number
    })

  const calendarStart = (selectedPeriod?.start_date ?? cls.start_date).slice(0, 10)
  const calendarEnd = (selectedPeriod?.end_date ?? (cls.end_date < calendarStart ? calendarStart : cls.end_date)).slice(0, 10)
  const scheduledWeeks = sortedClassWeeks.filter(week => !selectedPeriod || isWeekInPeriod(week, selectedPeriod))
  const moveError = !moveDraft?.date ? '' :
    moveDraft.date < calendarStart || moveDraft.date > calendarEnd ? `${calendarStart} ~ ${calendarEnd} 사이의 날짜를 선택하세요.` :
    dateWeekMap.has(moveDraft.date) ? '이미 수업이 있는 날짜예요. 빈 날짜를 선택하세요.' : ''
  const canMove = !!moveDraft?.date && !moveError && scheduledWeeks.some(week => week.id === moveDraft.weekId)

  function getPeriodImpact(startDate: string) {
    const selectedDayKey = dateKeyToScheduleDay(startDate)
    const isScheduleDay = !selectedDayKey || scheduleDays.length === 0 || scheduleDays.includes(selectedDayKey)
    const firstWeek = sortedClassWeeks.find((week) => (week.start_date ?? '') >= startDate)
    const previousWeek = [...sortedClassWeeks].reverse().find((week) => (week.start_date ?? '') < startDate)
    const includedCount = sortedClassWeeks.filter((week) => (week.start_date ?? '') >= startDate).length

    return {
      dayLabel: dateKeyToDay(startDate),
      isGeneratedLesson: dateWeekMap.has(startDate),
      isScheduleDay,
      firstWeek,
      previousWeek,
      includedCount,
      duplicatePeriod: orderedPeriods.find((period) => period.start_date === startDate),
    }
  }

  function suggestedStartDate() {
    const today = todayLocalStr()
    return sortedClassWeeks.find((week) => (week.start_date ?? '') >= today)?.start_date ?? today
  }

  const periodImpact = getPeriodImpact(periodForm.startDate)
  const periodStartNotAfterLatest = !!latestPeriod && periodForm.startDate <= latestPeriod.start_date
  const quickStartWeeks = sortedClassWeeks.filter((week) => (week.start_date ?? '') >= todayLocalStr()).slice(0, 6)

  function openCreatePeriod() {
    setPeriodForm({
      semester: '1',
      examType: 'other',
      label: '수능 과정 '+(periods.length+1),
      startDate: suggestedStartDate(),
    })
    setPeriodConfirm(false)
    setPeriodWizardOpen(true)
  }

  function openEditPeriod(period: ClassPeriod) {
    setPeriodEdit({
      periodId: period.id,
      semester: String(period.semester),
      examType: period.exam_type,
      label: period.label,
      startDate: period.start_date,
      endDate: period.end_date ?? '',
      isCurrent: period.is_current,
    })
  }

  function createCurrentPeriod() {
    createPeriod.mutate({
      label: periodForm.label,
      semester: periodForm.semester === '2' ? 2 : 1,
      exam_type: periodForm.examType,
      start_date: periodForm.startDate,
      is_current: true,
    }, {
      onSuccess: (period) => { setPeriodWizardOpen(false); setViewPeriodId(period.id) },
    })
  }

  function savePeriodEdit() {
    if (!periodEdit) return
    updatePeriod.mutate({
      periodId: periodEdit.periodId,
      label: periodEdit.label,
      semester: periodEdit.semester === '2' ? 2 : 1,
      exam_type: periodEdit.examType,
      start_date: periodEdit.startDate,
      end_date: periodEdit.endDate || null,
    }, {
      onSuccess: () => setPeriodEdit(null),
    })
  }

  function confirmActivatePeriod() {
    if (!activatePeriodTarget) return
    activatePeriod.mutate(activatePeriodTarget.id, {
      onSuccess: () => setActivatePeriodTarget(null),
    })
  }

  function confirmDeletePeriod() {
    if (!deletePeriodTarget) return
    deletePeriod.mutate(deletePeriodTarget.id, {
      onSuccess: () => setDeletePeriodTarget(null),
    })
  }

  async function loadClassVocabExport() {
    const res = await fetch(`/api/classes/${classId}/vocab-words`)
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? '단어장을 불러올 수 없습니다')
    return res.json() as Promise<ClassVocabExportData>
  }

  function getExportVocabRows(data: ClassVocabExportData) {
    const exportWeekIds = new Set(visibleWeeks.map(week => week.id))
    const weekById = new Map(data.weeks.map((week) => [week.id, week]))
    return data.words
      .filter((word) => exportWeekIds.has(word.week_id))
      .map((word) => {
        const week = weekById.get(word.week_id)
        const display = week ? (weekDisplayMap.get(week.id)?.displayLabel ?? `${week.week_number}주차`) : ''
        return { word, week, display }
      })
      .sort((a, b) => {
        const byDate = (a.week?.start_date ?? '').localeCompare(b.week?.start_date ?? '')
        if (byDate !== 0) return byDate
        const byWeek = (a.week?.week_number ?? 0) - (b.week?.week_number ?? 0)
        return byWeek !== 0 ? byWeek : a.word.number - b.word.number
      })
  }

  async function downloadClassVocabCsv() {
    await runOrReport(async () => {
      const data = await loadClassVocabExport()
      const rows = getExportVocabRows(data)
      if (rows.length === 0) {
        toast.error('다운로드할 단어장이 없습니다.')
        return
      }
      const header = ['주차', '수업일', '지문', '번호', '본문 단어', '품사', '본문 의미', '문맥 동의어', '반의어', '파생어/변형 주의', '예문', '예문 해석']
      const csvRows = rows.map(({ word, week, display }) => [
        display,
        week?.start_date ?? '',
        word.passage_label ?? '',
        word.number,
        word.english_word,
        word.part_of_speech ?? '',
        word.correct_answer ?? '',
        formatVocabList(word.synonyms),
        formatVocabList(word.antonyms),
        word.derivatives ?? '',
        word.example_sentence ?? '',
        word.example_translation ?? '',
      ].map(csvEscape).join(','))
      const csv = ['\uFEFF' + header.map(csvEscape).join(','), ...csvRows].join('\r\n')
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = sanitizeFileName(`${className}_${selectedPeriod?.label ?? '전체'}_단어장`) + '.csv'
      a.click()
      URL.revokeObjectURL(url)
    }, (error) => toast.error(errorMessage(error, '단어장 다운로드에 실패했습니다.')))
  }

  async function printClassVocab() {
    await runOrReport(async () => {
      const data = await loadClassVocabExport()
      const rows = getExportVocabRows(data)
      if (rows.length === 0) {
        toast.error('인쇄할 단어장이 없습니다.')
        return
      }
      const title = `${className} ${selectedPeriod?.label ?? '전체'} 단어장`
      const htmlRows = rows.map(({ word, week, display }) => `
        <tr>
          <td>${escapeHtml(display)}</td>
          <td>${escapeHtml(week?.start_date ?? '')}</td>
          <td>${escapeHtml(word.passage_label ?? '')}</td>
          <td>${escapeHtml(word.number)}</td>
          <td class="word">${escapeHtml(word.english_word)}</td>
          <td>${escapeHtml(word.part_of_speech ?? '')}</td>
          <td>${escapeHtml(word.correct_answer ?? '')}</td>
          <td>${escapeHtml(formatVocabList(word.synonyms))}</td>
          <td>${escapeHtml(formatVocabList(word.antonyms))}</td>
          <td>${escapeHtml(word.derivatives ?? '')}</td>
        </tr>
      `).join('')
      const printWindow = window.open('', '_blank')
      if (!printWindow) {
        toast.error('팝업을 허용한 뒤 다시 시도해 주세요.')
        return
      }
      printWindow.document.write(`
        <!doctype html>
        <html lang="ko">
          <head>
            <meta charset="utf-8" />
            <title>${escapeHtml(title)}</title>
            <style>
              body { font-family: Arial, "Noto Sans KR", sans-serif; margin: 24px; color: #111827; }
              h1 { margin: 0 0 6px; font-size: 22px; }
              p { margin: 0 0 18px; color: #6b7280; font-size: 12px; }
              table { width: 100%; border-collapse: collapse; font-size: 11px; }
              th, td { border: 1px solid #e5e7eb; padding: 6px 7px; vertical-align: top; }
              th { background: #eff6ff; color: #1d4ed8; text-align: left; }
              .word { font-weight: 700; color: #111827; }
              @media print { body { margin: 12mm; } }
            </style>
          </head>
          <body>
            <h1>${escapeHtml(title)}</h1>
            <p>${rows.length}개 단어</p>
            <table>
              <thead>
                <tr>
                  <th>주차</th><th>수업일</th><th>지문</th><th>번호</th><th>본문 단어</th><th>품사</th><th>본문 의미</th><th>문맥 동의어</th><th>반의어</th><th>파생어/변형 주의</th>
                </tr>
              </thead>
              <tbody>${htmlRows}</tbody>
            </table>
          </body>
        </html>
      `)
      printWindow.document.close()
      printWindow.focus()
      printWindow.print()
    }, (error) => toast.error(errorMessage(error, '단어장 인쇄에 실패했습니다.')))
  }

  return (
    <div className="course-workspace [&_[data-slot=select-trigger]]:min-h-11">
      {/* 헤더 */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" className="min-h-11" asChild>
          <Link href="/dashboard">
            <ChevronLeft className="h-4 w-4" />
            수업 목록
          </Link>
        </Button>
        {!cls.archived_at&&<ClassAssistants classId={classId} name={cls.name}/>}
      </div>

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-page font-bold text-foreground">{cls.name}</h1><AdminTour page="classroom"/></div>
          {cls.description && <p className="mt-1 text-sm text-muted-foreground">{cls.description}</p>}
          <p className="mt-1 text-xs text-muted-foreground">
            {new Date(cls.start_date).toLocaleDateString('ko-KR')} ~{' '}
            {new Date(cls.end_date).toLocaleDateString('ko-KR')}
            <span className="ml-2">{scheduleLabel}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2 [&_button]:min-h-11">
          <Button variant="outline" size="sm" disabled={periodsLoading || periodsError} onClick={downloadClassVocabCsv}>
            <Download className="h-4 w-4" />
            {selectedPeriod ? '선택 기간 단어 CSV' : '전체 단어 CSV'}
          </Button>
          <Button variant="outline" size="sm" disabled={periodsLoading || periodsError} onClick={printClassVocab}>
            <Printer className="h-4 w-4" />
            {selectedPeriod ? '선택 기간 단어 인쇄' : '전체 단어 인쇄'}
          </Button>
        </div>
      </div>

      <ClassPeriodControls
        className={className}
        periods={periods}
        weeks={weeks}
        value={selectedPeriod?.id ?? 'all'}
        onValueChange={setViewPeriodId}
        onCreate={openCreatePeriod}
        onEdit={openEditPeriod}
        onSetDefault={setActivatePeriodTarget}
        onDelete={setDeletePeriodTarget}
        loading={periodsLoading}
        error={periodsError}
        onRetry={() => void refetchPeriods()}
      />

      {/* 학생 섹션 */}
      <div className="mb-4 rounded-panel bg-card p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">
            학생 {!studentsLoading&&!studentsError&&<span className="text-sm font-medium text-muted-foreground">{classStudents.length}명</span>}
          </h2>
          <div className="flex flex-wrap gap-2 [&_button]:min-h-11">
            {directPortalEnabled && !cls.archived_at && cls.learning_mode === 'csat' &&
              <ClassQrSettings key={classId} classId={classId} name={cls.name} weeks={sortedClassWeeks} />}
            {!cls.archived_at && <CourseDialog classId={classId} />}
            <Button data-admin-tour="add" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
              <UserPlus aria-hidden="true" />
              학생 추가
            </Button>
          </div>
        </div>

        {studentsError?<AlertMessage as="div" className="flex flex-wrap items-center gap-2 text-sm">수강생 명단을 불러오지 못했어요.<Button variant="outline" onClick={()=>void reloadStudents()}>다시 조회</Button></AlertMessage>
          :studentsLoading?<p role="status" className="py-3 text-sm text-muted-foreground">수강생을 확인하고 있어요…</p>
          :classStudents.length === 0 ? (
          <p className="py-3 text-center text-sm text-muted-foreground">수강 학생이 없어요</p>
        ) : (
          <>
          {largeRoster&&<div className="mb-3 flex flex-wrap items-center gap-2">
            <FieldInput type="search" value={rosterName} onChange={event=>setRosterName(event.target.value)} aria-label="수강생 이름 검색" placeholder="수강생 이름 검색"
              className="min-h-11 min-w-0 flex-1 basis-36 rounded-xl bg-[var(--share-box-on-card)] px-3 text-base sm:max-w-xs sm:text-sm"/>
            {rosterTerm?<span role="status" className="text-sm text-muted-foreground">검색 결과 {visibleRoster.length}명</span>:
              <Button variant="ghost" aria-expanded={rosterOpen} aria-controls="class-members" className="min-h-11 px-3" onClick={()=>setRosterOpen(!rosterOpen)}>
                {rosterOpen?'명단 접기':'전체 명단 보기'}
              </Button>}
          </div>}
          <div id="class-members" className="flex flex-wrap gap-2">
            {(largeRoster&&!rosterTerm&&!rosterOpen?visibleRoster.slice(0,6):visibleRoster).map((cs) => (
              <div key={cs.id} className="flex max-w-full items-center gap-1.5 rounded-xl bg-[var(--share-box-on-card)] pl-2 text-sm">
                <div aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
                  {cs.student?.name[0]}
                </div>
                <span className="min-w-0 font-medium wrap-anywhere">{cs.student?.name || '이름 없음'}</span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-11 rounded-full data-[state=open]:bg-accent"
                      aria-label={`${cs.student?.name || '이름 없음'} 학생 관리`}
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!directPortalEnabled && cs.student?.share_token && (
                      <DropdownMenuItem asChild className="min-h-11 cursor-pointer">
                        <a href={`/share/${cs.student.share_token}`} target="_blank" rel="noreferrer">
                          <LinkIcon aria-hidden="true" />
                          학부모 공유 페이지<span className="sr-only"> (새 창)</span>
                        </a>
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      variant="destructive"
                      className="min-h-11 cursor-pointer"
                      onSelect={() => handleRemoveClick(cs.student_id, cs.student?.name || '이름 없음')}
                    >
                      <UserMinus aria-hidden="true" />
                      퇴원 처리
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ))}
          </div>
          </>
        )}
      </div>

      {/* 달력 섹션 */}
      <div className="rounded-panel bg-card p-4">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 data-admin-tour="calendar" className="mr-auto text-base font-bold">수업 일정</h2>
          {scheduledWeeks.length > 0 && (
            <Dialog
              open={!!moveDraft}
              onOpenChange={open => {
                if (!moveWeekDate.isPending) setMoveDraft(open ? { weekId: '', date: '' } : null)
              }}
            >
              <DialogTrigger asChild>
                <Button variant="outline" size="sm" className="min-h-11">수업일 변경</Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-sm" showCloseButton={false}>
                <DialogHeader>
                  <DialogTitle>수업일 변경</DialogTitle>
                  <DialogDescription>수업일을 바꾸면 날짜순으로 주차가 다시 정렬돼요.</DialogDescription>
                </DialogHeader>
                {moveDraft && (
                  <form
                    className="min-w-0 space-y-4"
                    onSubmit={event => {
                      event.preventDefault()
                      if (!canMove || moveWeekDate.isPending) return
                      moveWeekDate.mutate(moveDraft, { onSuccess: () => setMoveDraft(null) })
                    }}
                  >
                    <div className="space-y-2">
                      <Label htmlFor="move-week">변경할 수업</Label>
                      <NativeSelect
                        id="move-week"
                        required
                        value={moveDraft.weekId}
                        onChange={event => setMoveDraft({ ...moveDraft, weekId: event.target.value })}
                        disabled={moveWeekDate.isPending}
                        className="h-11 w-full rounded-xl border border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-ring sm:text-sm"
                      >
                        <option value="" disabled>수업일 선택</option>
                        {scheduledWeeks.map(week => (
                          <option key={week.id} value={week.id}>{formatDateWithDay(week.start_date)} · {weekLabelMap.get(week.id)}</option>
                        ))}
                      </NativeSelect>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="move-date">새 수업일</Label>
                      <Input
                        id="move-date"
                        type="date"
                        min={calendarStart}
                        max={calendarEnd}
                        required
                        value={moveDraft.date}
                        onChange={event => setMoveDraft({ ...moveDraft, date: event.target.value })}
                        disabled={moveWeekDate.isPending}
                        aria-invalid={!!moveError}
                        aria-describedby="move-help"
                        className="min-h-11 min-w-0 text-base sm:text-sm"
                      />
                      <p id="move-help" aria-live="polite" className={`text-xs ${moveError ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {moveError || `${calendarStart} ~ ${calendarEnd} 중 빈 날짜를 선택하세요.`}
                      </p>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="outline" className="min-h-11" disabled={moveWeekDate.isPending} onClick={() => setMoveDraft(null)}>취소</Button>
                      <Button type="submit" className="min-h-11" disabled={!canMove || moveWeekDate.isPending}>
                        {moveWeekDate.isPending ? '변경 중…' : '변경하기'}
                      </Button>
                    </div>
                  </form>
                )}
              </DialogContent>
            </Dialog>
          )}
          {scheduleDays.length > 0 && weeks.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Select value={extendCount} onValueChange={setExtendCount}>
                <SelectTrigger aria-label="추가할 수업 횟수" size="sm" className="min-h-11 w-[84px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 4, 8, 12, 16].map((n) => (
                    <SelectItem key={n} className="min-h-11" value={String(n)}>{n}회</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                size="sm"
                variant="outline"
                className="min-h-11"
                aria-label={`수업 ${extendCount}회 추가`}
                onClick={() => extendWeeks.mutate(parseInt(extendCount, 10))}
                disabled={extendWeeks.isPending}
              >
                {extendWeeks.isPending
                  ? <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  : <Plus className="mr-1.5 h-3.5 w-3.5" />}
                추가
              </Button>
            </div>
          )}
        </div>

        {weeks.length === 0 ? (
          <div className="py-8 text-center">
            <ViewStatus className="text-sm text-muted-foreground">아직 주차가 없어요</ViewStatus>
            {scheduleDays.length === 0 && (
              <p className="mt-1 text-xs text-muted-foreground">수업 수정에서 요일을 설정하면 자동으로 생성됩니다</p>
            )}
            {scheduleDays.length > 0 && (
              <Button variant="outline" size="sm" className="mt-3 min-h-11" onClick={() => syncWeeks.mutate()} disabled={syncWeeks.isPending}>
                {syncWeeks.isPending && <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                주차 생성하기
              </Button>
            )}
          </div>
        ) : (
          <div className="relative">
            <ClassCalendar
              key={`${selectedPeriod?.id ?? 'all'}:${selectedPeriod?.start_date}:${selectedPeriod?.end_date}`}
              classId={classId}
              classStartDate={calendarStart}
              classEndDate={calendarEnd}
              initialDate={scheduledWeeks[0]?.start_date ?? undefined}
              dateWeekMap={buildDateWeekMap(scheduledWeeks)}
              weekLabelMap={weekLabelMap}
              onDrop={(weekId, date) => setMoveDraft({ weekId, date })}
            />
            {moveWeekDate.isPending && (
              <div className="absolute inset-0 flex flex-col items-center justify-center rounded-lg bg-card/80 backdrop-blur-[2px]">
                <RefreshCw className="h-5 w-5 animate-spin text-primary" />
                <p className="mt-2 text-xs font-medium text-muted-foreground">주차 재정렬 중...</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 새 기간: 입력 다음에 변경 범위를 확인한다. */}
      <Dialog open={periodWizardOpen} onOpenChange={open => { if (!createPeriod.isPending) setPeriodWizardOpen(open) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-md" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{periodConfirm ? '이렇게 시작할까요?' : '새 기간 시작'}</DialogTitle>
            <DialogDescription className="sr-only">기간 이름과 첫 수업 날짜를 정한 뒤 적용 범위를 확인하세요.</DialogDescription>
          </DialogHeader>
          {!periodConfirm ? <div className="space-y-5 pt-2">
            <div className="space-y-2"><Label htmlFor="period-name">기간 이름</Label><Input id="period-name" className="h-12" value={periodForm.label} onChange={e => setPeriodForm(prev => ({ ...prev, label: e.target.value }))} placeholder="예: 겨울 집중반" /></div>
            <div className="space-y-2"><Label htmlFor="period-start">첫 수업 날짜</Label><Input id="period-start" className="h-12" type="date" value={periodForm.startDate} onChange={e => setPeriodForm(prev => ({ ...prev, startDate: e.target.value }))} />
              <div className="flex flex-wrap gap-2">{quickStartWeeks.map(week => <Button key={week.id} variant="outline" className="min-h-11 rounded-full text-xs" onClick={() => setPeriodForm(prev => ({ ...prev, startDate: week.start_date ?? prev.startDate }))}>{formatDateWithDay(week.start_date)}</Button>)}</div>
              {periodForm.startDate && !periodImpact.isScheduleDay && <p className="text-xs leading-5 text-muted-foreground">정해진 수업 요일과 달라요. 시작할 날짜가 맞는지 확인해 주세요.</p>}
              {!periodImpact.isGeneratedLesson && periodImpact.firstWeek && <p className="text-xs leading-5 text-muted-foreground">첫 반영 수업은 {formatDateWithDay(periodImpact.firstWeek.start_date)}이에요.</p>}
              {periodStartNotAfterLatest && <AlertMessage className="text-xs leading-5 text-[var(--share-red-deep)]">가장 최근 기간의 시작일({latestPeriod.start_date}) 이후로 선택해 주세요. 기존 기간의 날짜는 ‘이름·날짜 수정’에서 바꿀 수 있어요.</AlertMessage>}
            </div>

            <div className="flex gap-2">
              <Button className="h-12" variant="outline" onClick={() => setPeriodWizardOpen(false)}>취소</Button>
              <Button className="h-12 flex-1" disabled={!periodForm.label.trim() || !periodForm.startDate || periodStartNotAfterLatest || !!periodImpact.duplicatePeriod} onClick={() => setPeriodConfirm(true)}>다음</Button>
            </div>
          </div> : <div className="space-y-5 pt-2">
            <p className="text-lg font-semibold">{periodForm.label}</p>
            <dl className="space-y-4 rounded-2xl bg-[var(--share-card)] p-5 text-sm">
              <div><dt className="text-muted-foreground">새 기간 시작</dt><dd className="mt-1 font-medium">{formatDateWithDay(periodForm.startDate)}부터 · 수업 {periodImpact.includedCount}회</dd></div>
              {orderedPeriods.filter(p => p.start_date < periodForm.startDate && (!p.end_date || p.end_date >= periodForm.startDate)).map(p => <div key={p.id}><dt className="text-muted-foreground">{p.label} 종료</dt><dd className="mt-1 font-medium">{formatDateWithDay(previousDate(periodForm.startDate))}까지</dd></div>)}
              <div><dt className="text-muted-foreground">학부모 공유 기본</dt><dd className="mt-1 font-medium">{periodForm.label}</dd></div>
            </dl>
            <p className="text-xs leading-5 text-muted-foreground">기존 수업 기록은 그대로 남고, 새 기간의 첫 수업부터 1주차로 표시해요.</p>
            <div className="flex gap-2"><Button variant="outline" className="h-12" disabled={createPeriod.isPending} onClick={() => setPeriodConfirm(false)}>이전</Button><Button className="h-12 flex-1" disabled={createPeriod.isPending || !periodForm.label.trim() || !periodForm.startDate || periodStartNotAfterLatest} onClick={createCurrentPeriod}>{createPeriod.isPending ? '시작 중…' : '새 기간 시작하기'}</Button></div>
          </div>}
        </DialogContent>
      </Dialog>

      {/* 기간 수정 다이얼로그 */}
      <Dialog open={!!periodEdit} onOpenChange={(v) => { if (!v && !updatePeriod.isPending) setPeriodEdit(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl [&_button]:min-h-11 [&_input]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>기간 수정</DialogTitle>
            <DialogDescription className="sr-only">기간 이름과 날짜를 수정한 뒤 첫 수업을 확인하세요.</DialogDescription>
          </DialogHeader>
          {periodEdit && (() => {
            const editImpact = getPeriodImpact(periodEdit.startDate)
            const overlappingPeriods = periods.filter(p => p.id !== periodEdit.periodId && (!p.end_date || p.end_date >= periodEdit.startDate) && (!periodEdit.endDate || p.start_date <= periodEdit.endDate))
            const editFirstWeek = sortedClassWeeks.find(w => w.start_date && w.start_date >= periodEdit.startDate && (!periodEdit.endDate || w.start_date <= periodEdit.endDate))
            return (
              <div className="space-y-4 pt-1">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="edit-period-name">기간 이름</Label>
                    <Input
                      id="edit-period-name"
                      value={periodEdit.label}
                      onChange={(e) => setPeriodEdit((prev) => prev ? { ...prev, label: e.target.value } : prev)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="edit-period-start">시작 날짜</Label>
                    <div className="flex gap-2">
                      <Input
                        type="date"
                        id="edit-period-start"
                        value={periodEdit.startDate}
                        onChange={(e) => setPeriodEdit((prev) => prev ? { ...prev, startDate: e.target.value } : prev)}
                      />
                      <div className="flex h-11 min-w-16 items-center justify-center rounded-md bg-[var(--share-card)] px-3 text-xs font-bold text-[var(--share-body2)]">
                        {editImpact.dayLabel || '요일'}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="edit-period-end">종료 날짜</Label>
                    <Input
                      type="date"
                      id="edit-period-end"
                      value={periodEdit.endDate}
                      onChange={(e) => setPeriodEdit((prev) => prev ? { ...prev, endDate: e.target.value } : prev)}
                    />
                    <p className="text-xs leading-5 text-muted-foreground">진행 중인 기간은 비워두세요. 날짜를 바꾸면 이 기간에 포함되는 수업도 달라져요. 다른 기간의 날짜는 그대로 유지돼요.</p>
                  </div>
                </div>

                <div className="rounded-2xl bg-[var(--share-card)] px-4 py-3">
                  <p className="text-xs font-bold text-[var(--share-body)]">수정 후 표시 미리보기</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {editFirstWeek
                      ? `이 기간에 포함되는 첫 수업은 ${formatDateWithDay(editFirstWeek.start_date)}이에요.`
                      : '이 날짜 이후 생성된 수업이 없어 이 기간에 포함될 주차가 아직 없습니다.'}
                  </p>
                </div>

                {overlappingPeriods.length > 0 && <p role="status" className="text-xs leading-5 text-[var(--share-red-deep)]">{overlappingPeriods.map(p => p.label).join(', ')} 기간과 날짜가 겹쳐요. 공유 리포트에서 같은 수업이 두 기간에 포함될 수 있으니 날짜를 확인해 주세요.</p>}
                {!!periodEdit.endDate && periodEdit.endDate < periodEdit.startDate && <AlertMessage className="text-xs text-[var(--share-red-deep)]">종료일은 시작일보다 빠를 수 없어요.</AlertMessage>}
                <div className="flex justify-end gap-2">
                  <Button variant="outline" disabled={updatePeriod.isPending} onClick={() => setPeriodEdit(null)}>취소</Button>
                  <Button
                    onClick={savePeriodEdit}
                    disabled={!periodEdit.label.trim() || !periodEdit.startDate || (!!periodEdit.endDate && periodEdit.endDate < periodEdit.startDate) || updatePeriod.isPending}
                  >
                    {updatePeriod.isPending ? '저장 중...' : '수정 저장'}
                  </Button>
                </div>
              </div>
            )
          })()}
        </DialogContent>
      </Dialog>

      {/* 기간 전환 확인 다이얼로그 */}
      <Dialog open={!!activatePeriodTarget} onOpenChange={(v) => { if (!v && !activatePeriod.isPending) setActivatePeriodTarget(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-sm [&_button]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>공유 기본 기간으로 지정할까요?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="rounded-2xl bg-[var(--share-blue-bg)] px-4 py-3">
              <p className="text-sm font-bold text-[var(--share-blue-deep)]">{activatePeriodTarget?.label}</p>
              <DialogDescription className="mt-1 text-xs leading-5 text-[var(--share-body2)]">
                학생·학부모가 리포트를 열면 이 기간을 먼저 보여드려요. 각 기간의 시작일·종료일과 수업 기록은 그대로 유지됩니다.
              </DialogDescription>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={activatePeriod.isPending} onClick={() => setActivatePeriodTarget(null)}>취소</Button>
              <Button onClick={confirmActivatePeriod} disabled={activatePeriod.isPending}>
                {activatePeriod.isPending ? '변경 중...' : '공유 기본으로 지정'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 기간 삭제 확인 다이얼로그 */}
      <Dialog open={!!deletePeriodTarget} onOpenChange={(v) => { if (!v && !deletePeriod.isPending) setDeletePeriodTarget(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-sm [&_button]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>기간을 삭제할까요?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="rounded-2xl bg-[var(--share-red-bg)] px-4 py-3">
              <p className="text-sm font-bold text-[var(--share-red-deep)]">{deletePeriodTarget?.label}</p>
              <DialogDescription className="mt-1 text-xs leading-5 text-[var(--share-body2)]">
                기간 기록만 삭제됩니다. 주차, 성적, 오답, 출결 데이터는 삭제되지 않지만 SHARE의 지난 기록 선택에서는 이 기간이 사라집니다.
              </DialogDescription>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={deletePeriod.isPending} onClick={() => setDeletePeriodTarget(null)}>취소</Button>
              <Button variant="destructive" onClick={confirmDeletePeriod} disabled={deletePeriod.isPending}>
                {deletePeriod.isPending ? '삭제 중...' : '삭제'}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 학생 추가 다이얼로그 */}
      <Dialog open={addOpen} onOpenChange={(v) => { if (!addStudent.isPending) { setAddOpen(v); if (!v) setAddStep(null) } }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-sm [&_button]:min-h-11 [&_input]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{addStep ? `${addStep.name} 입원 날짜` : '학생 추가'}</DialogTitle>
          </DialogHeader>
          <DialogDescription className="sr-only">추가할 학생과 입원일을 선택하세요.</DialogDescription>
          {addStep ? (
            <div className="space-y-4 pt-1">
              <div className="space-y-2">
                <Label htmlFor="joined-at">입원일</Label>
                <Input
                  id="joined-at"
                  disabled={addStudent.isPending}
                  type="date"
                  value={addStep.joinedAt}
                  onChange={(e) => setAddStep({ ...addStep, joinedAt: e.target.value })}
                  className="w-full"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" disabled={addStudent.isPending} onClick={() => setAddStep(null)}>이전</Button>
                <Button onClick={confirmAdd} disabled={!addStep.joinedAt || addStudent.isPending}>추가</Button>
              </div>
            </div>
          ) : unenrolled.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              추가할 수 있는 학생이 없어요.
              <br />먼저 학생 관리에서 학생을 등록해주세요.
            </p>
          ) : (
            <div className="max-h-72 space-y-1 overflow-y-auto">
              {unenrolled.map((s) => (
                <ActionControl treatment="row"
                  key={s.id}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-[var(--control-bg)] transition-colors"
                  onClick={() => setAddStep({ studentId: s.id, name: s.name, joinedAt: todayLocalStr() })}
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
                    {s.name[0]}
                  </div>
                  <div>
                    <p className="text-sm font-medium">{s.name}</p>
                    {s.grade && <p className="text-xs text-muted-foreground">{s.grade}</p>}
                  </div>
                </ActionControl>
              ))}
            </div>
          )}
          {!addStep && <Button variant="outline" onClick={() => setAddOpen(false)}>취소</Button>}
        </DialogContent>
      </Dialog>

      {/* 퇴원 확인 다이얼로그 */}
      <Dialog open={!!removeTarget} onOpenChange={(v) => { if (!v && !removeStudent.isPending) setRemoveTarget(null) }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto wrap-anywhere sm:max-w-xs [&_button]:min-h-11 [&_input]:min-h-11" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>{removeTarget?.name} 퇴원 처리</DialogTitle>
            <DialogDescription>퇴원 처리할 학생과 날짜를 확인하세요.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-1">
            <div className="space-y-2">
              <Label htmlFor="left-at">퇴원일</Label>
              <Input
                id="left-at"
                disabled={removeStudent.isPending}
                type="date"
                value={removeTarget?.leftAt ?? ''}
                onChange={(e) => setRemoveTarget((t) => t ? { ...t, leftAt: e.target.value } : null)}
                className="w-full"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={removeStudent.isPending} onClick={() => setRemoveTarget(null)}>취소</Button>
              <Button variant="destructive" onClick={confirmRemove} disabled={!removeTarget?.leftAt || removeStudent.isPending}>
                퇴원
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
