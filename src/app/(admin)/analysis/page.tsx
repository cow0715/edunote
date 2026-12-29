'use client'
import { ActionControl, DataTable } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { schoolLabel } from '@/lib/school-directory'
import {directPortalEnabled} from '@/lib/direct-portal'

import hoverStyles from '@/components/ui/backoffice-interactions.module.css'

import { useState, useRef, useMemo, useCallback, memo, KeyboardEvent, MouseEvent } from 'react'
import { useClasses } from '@/hooks/use-classes'
import { useClassOverview, useTeacherMemos, useCreateMemo, useDeleteMemo } from '@/hooks/use-overview'
import { Student, Week } from '@/lib/types'
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import { Users, Copy, Check, Trash2, Link2, StickyNote, TrendingUp, BookOpen, ChevronUp, ChevronDown, ChevronsUpDown } from 'lucide-react'
import { LineChart, Line, XAxis, ResponsiveContainer, Tooltip } from 'recharts'
import { toast } from '@/components/ui/feedback'
import { cn } from '@/lib/utils'

type SortColumn = 'name' | 'vocab' | 'reading' | 'homework'
type SortDirection = 'asc' | 'desc'

// ── 출결 배지 ──────────────────────────────────────────────
function AttendanceBadge({ status }: { status?: string }) {
  if (!status) return <span className="inline-flex h-6 w-9 items-center justify-center rounded text-[13px] font-medium bg-[var(--share-box)] text-muted-foreground">-</span>
  const map: Record<string, { label: string; cls: string }> = {
    present: { label: '출석', cls: 'bg-[var(--share-blue-bg)] text-[var(--share-blue-deep)]' },
    late:    { label: '지각', cls: 'bg-yellow-50 text-yellow-600' },
    absent:  { label: '결석', cls: 'bg-red-50 text-red-500' },
  }
  const { label, cls } = map[status] ?? { label: status, cls: 'bg-[var(--share-box)] text-[var(--share-muted)]' }
  return <span className={cn('inline-flex h-6 w-9 items-center justify-center rounded text-[13px] font-medium', cls)}>{label}</span>
}

// ── 전화번호 복사 버튼 ─────────────────────────────────────
function CopyPhone({ phone }: { phone: string | null }) {
  const [copied, setCopied] = useState(false)
  if (!phone) return <span className="text-gray-300 text-sm">-</span>
  function handleCopy() {
    navigator.clipboard.writeText(phone!)
    setCopied(true)
    toast.success('복사됨')
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <ActionControl onClick={handleCopy} className="flex items-center gap-1 text-sm text-gray-700 hover:text-[var(--share-blue-deep)] transition-colors group">
      <span>{phone}</span>
      {copied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <Copy className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 text-muted-foreground" />}
    </ActionControl>
  )
}

// ── 스파크라인 ─────────────────────────────────────────────
// Recharts(ResponsiveContainer+LineChart) 대체: 순수 인라인 SVG.
// 크기 80×28, 여백 5(Recharts LineChart 기본 margin), 선 #6366f1 / 1.5px, monotone 보간 유지.
const SPARK_W = 80
const SPARK_H = 28
const SPARK_M = 5

function sign(x: number) { return x < 0 ? -1 : 1 }
function slope3(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) {
  const h0 = x1 - x0, h1 = x2 - x1
  const s0 = (y1 - y0) / (h0 || (h1 < 0 ? -0 : 0))
  const s1 = (y2 - y1) / (h1 || (h0 < 0 ? -0 : 0))
  const p = (s0 * h1 + s1 * h0) / (h0 + h1)
  return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0
}
function slope2(x0: number, y0: number, x1: number, y1: number, t: number) {
  const h = x1 - x0
  return h ? (3 * (y1 - y0) / h - t) / 2 : t
}
// d3 curveMonotoneX 와 동일한 보간 (Recharts type="monotone" 이 사용하는 커브)
function monotonePath(pts: { x: number; y: number }[]) {
  if (pts.length < 2) return ''
  let d = `M${pts[0].x},${pts[0].y}`
  let t0 = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i]
    let t1: number
    if (i === 1) {
      t1 = pts.length > 2 ? slope3(a.x, a.y, b.x, b.y, pts[2].x, pts[2].y) : slope2(a.x, a.y, b.x, b.y, 0)
      t0 = slope2(a.x, a.y, b.x, b.y, t1)
    } else if (i < pts.length - 1) {
      t1 = slope3(a.x, a.y, b.x, b.y, pts[i + 1].x, pts[i + 1].y)
    } else {
      t1 = slope2(a.x, a.y, b.x, b.y, t0)
    }
    const dx = (b.x - a.x) / 3
    d += `C${(a.x + dx).toFixed(2)},${(a.y + dx * t0).toFixed(2)},${(b.x - dx).toFixed(2)},${(b.y - dx * t1).toFixed(2)},${b.x.toFixed(2)},${b.y.toFixed(2)}`
    t0 = t1
  }
  return d
}

const Sparkline = memo(function Sparkline({ data }: { data: (number | null)[] }) {
  const values = data.filter((v): v is number => v !== null)
  if (values.length < 2) return <span className="text-xs text-gray-300">-</span>
  const min = Math.min(...values)
  const max = Math.max(...values)
  const innerW = SPARK_W - SPARK_M * 2
  const innerH = SPARK_H - SPARK_M * 2
  const pts = values.map((v, i) => ({
    x: SPARK_M + (i * innerW) / (values.length - 1),
    y: max === min ? SPARK_M + innerH / 2 : SPARK_M + ((max - v) / (max - min)) * innerH,
  }))
  return (
    <svg width={SPARK_W} height={SPARK_H} viewBox={`0 0 ${SPARK_W} ${SPARK_H}`} className="block">
      <title>{`점수: ${values.join(', ')}`}</title>
      <path d={monotonePath(pts)} fill="none" stroke="#6366f1" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
})

// ── 강사 메모 탭 ───────────────────────────────────────────
function MemoTab({ studentId }: { studentId: string }) {
  const [text, setText] = useState('')
  const { data: memos, isLoading } = useTeacherMemos(studentId)
  const { mutate: createMemo, isPending: saving } = useCreateMemo(studentId)
  const { mutate: deleteMemo } = useDeleteMemo(studentId)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // handleSave 를 먼저 선언한다 — 아래에서 위 함수를 호이스팅으로 참조하면
  // React Compiler 가 이 컴포넌트를 최적화에서 제외한다(PruneHoistedContexts).
  function handleSave() {
    if (!text.trim()) return
    createMemo(text.trim(), {
      onSuccess: () => {
        setText('')
        textareaRef.current?.focus()
      },
    })
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault()
      handleSave()
    }
  }

  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex flex-col gap-2">
        <Textarea
          ref={textareaRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="메모 입력... (Ctrl+Enter로 저장)"
          className="resize-none text-sm"
          rows={3}
        />
        <Button size="sm" onClick={handleSave} disabled={!text.trim() || saving} className="self-end">
          저장
        </Button>
      </div>

      {isLoading ? (
        <ViewStatus loading className="text-xs text-muted-foreground text-center py-4">불러오는 중...</ViewStatus>
      ) : !memos?.length ? (
        <p className="text-xs text-muted-foreground text-center py-6">작성된 메모가 없습니다</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {memos.map((memo) => (
            <li key={memo.id} className="group flex items-start gap-2 rounded-lg border bg-[var(--share-box-on-card)] px-3 py-2.5">
              <div className="flex-1 min-w-0">
                <p className="text-xs text-muted-foreground mb-0.5">
                  {new Date(memo.created_at).toLocaleDateString('ko-KR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                </p>
                <p className="text-sm text-gray-800 whitespace-pre-wrap break-words">{memo.content}</p>
              </div>
              <ActionControl
                onClick={() => deleteMemo(memo.id)}
                className="opacity-0 group-hover:opacity-100 mt-0.5 text-gray-300 hover:text-red-400 transition-all shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </ActionControl>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── 학생 상세 Sheet ────────────────────────────────────────
function StudentSheet({
  student,
  weeks,
  scores,
  attendance,
  open,
  onClose,
}: {
  student: Student | null
  weeks: Week[]
  scores: { student_id: string; week_id: string; vocab_correct: number | null; reading_correct: number | null; homework_done: number | null }[]
  attendance: { student_id: string; date: string; status: string }[]
  open: boolean
  onClose: () => void
}) {
  if (!student) return null

  const studentScores = scores.filter((s) => s.student_id === student.id)
  const weekScoreMap = new Map(studentScores.map((s) => [s.week_id, s]))

  const weekAttMap = new Map(
    attendance
      .filter((a) => a.student_id === student.id)
      .map((a) => {
        const week = weeks.find((w) => w.start_date === a.date)
        return week ? [week.id, a.status] : null
      })
      .filter(Boolean) as [string, string][]
  )

  const scoreData = weeks.map((w) => {
    const sc = weekScoreMap.get(w.id)
    if (!sc || sc.reading_correct === null || w.reading_total === 0) return null
    return Math.round(sc.reading_correct / w.reading_total * 100)
  })

  // 주차별 반 평균 (시험)
  const avgData = weeks.map((w) => {
    if (w.reading_total === 0) return null
    const weekScores = scores
      .filter((s) => s.week_id === w.id && s.reading_correct !== null)
      .map((s) => Math.round(s.reading_correct! / w.reading_total * 100))
    return weekScores.length > 0 ? Math.round(weekScores.reduce((a, b) => a + b, 0) / weekScores.length) : null
  })

  // 날짜 레이블 (MM/DD, 없으면 N차)
  const chartData = weeks
    .map((w, i) => ({
      name: w.start_date ? w.start_date.slice(5).replace('-', '/') : `${w.week_number}차`,
      student: scoreData[i],
      avg: avgData[i],
    }))
    .filter((d) => d.student !== null || d.avg !== null)

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-[400px] sm:w-[480px] flex flex-col p-0 gap-0 overflow-hidden">
        <SheetHeader className="px-5 pt-5 pb-4 border-b shrink-0">
          <div className="flex items-start justify-between">
            <div>
              <SheetTitle className="text-lg">{student.name}</SheetTitle>
              <p className="text-sm text-[var(--share-muted)] mt-0.5">
                {[student.grade, schoolLabel(student.school)].filter(Boolean).join(' · ')}
              </p>
            </div>
            {!directPortalEnabled && <a
              href={`/share/${student.share_token}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 text-xs text-[var(--share-muted)] hover:text-[var(--share-blue-deep)] transition-colors border rounded-md px-2.5 py-1.5"
            >
              <Link2 className="h-3.5 w-3.5" />
              공유 링크
            </a>}
          </div>

          <div className="mt-3 flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <span className="w-16 shrink-0 text-muted-foreground text-xs">학생</span>
              <CopyPhone phone={student.phone} />
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <span className="w-16 shrink-0 text-muted-foreground text-xs">부</span>
              <CopyPhone phone={student.father_phone} />
            </div>
            <div className="flex items-center gap-2 text-sm text-gray-600">
              <span className="w-16 shrink-0 text-muted-foreground text-xs">모</span>
              <CopyPhone phone={student.mother_phone} />
            </div>
          </div>
        </SheetHeader>

        <Tabs defaultValue="scores" className="flex-1 flex flex-col min-h-0">
          <TabsList className="shrink-0 w-full">
            <TabsTrigger value="scores" className="text-sm">
              <TrendingUp className="h-3.5 w-3.5 mr-1" />성적 이력
            </TabsTrigger>
            <TabsTrigger value="attendance" className="text-sm">
              <BookOpen className="h-3.5 w-3.5 mr-1" />출결 이력
            </TabsTrigger>
            <TabsTrigger value="memos" className="text-sm">
              <StickyNote className="h-3.5 w-3.5 mr-1" />강사 메모
            </TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-y-auto">
            {/* 성적 이력 */}
            <TabsContent value="scores" className="mt-0 p-4 flex flex-col gap-3">
              {weeks.length === 0 ? (
                <ViewStatus className="text-sm text-muted-foreground text-center py-8">등록된 주차가 없습니다</ViewStatus>
              ) : (
                <>
                  {chartData.length >= 2 && (
                    <div className="rounded-xl border bg-white p-3">
                      <p className="text-xs text-muted-foreground mb-2">시험 점수 추이</p>
                      <ResponsiveContainer width="100%" height={90}>
                        <LineChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                          <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#9ca3af' }} tickLine={false} axisLine={false} />
                          <Tooltip
                            contentStyle={{ fontSize: 11, padding: '4px 8px', borderRadius: 6 }}
                            formatter={(v, name) => [`${v}%`, name === 'student' ? student.name : '반 평균']}
                          />
                          <Line type="monotone" dataKey="avg" stroke="#d1d5db" strokeWidth={1.5} dot={false} strokeDasharray="4 3" connectNulls />
                          <Line type="monotone" dataKey="student" stroke="#6366f1" strokeWidth={2} dot={{ r: 3, fill: '#6366f1' }} connectNulls />
                        </LineChart>
                      </ResponsiveContainer>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="flex items-center gap-1 text-[13px] text-[var(--share-muted)]"><span className="inline-block w-4 h-0.5 bg-blue-500 rounded" />{student.name}</span>
                        <span className="flex items-center gap-1 text-[13px] text-muted-foreground"><span className="inline-block w-4 border-t border-dashed border-gray-300" />반 평균</span>
                      </div>
                    </div>
                  )}
                  <div className="rounded-xl border overflow-hidden">
                    <DataTable className="w-full text-sm">
                      <thead className="bg-[var(--share-box-on-card)] text-xs text-[var(--share-muted)]">
                        <tr>
                          <th className="text-left px-3 py-2">차시</th>
                          <th className="text-center px-3 py-2">시험</th>
                          <th className="text-center px-3 py-2">어휘</th>
                          <th className="text-center px-3 py-2">과제</th>
                        </tr>
                      </thead>
                      <tbody>
                        {[...weeks].reverse().map((week) => {
                          const sc = weekScoreMap.get(week.id)
                          return (
                            <tr key={week.id} className="border-t">
                              <td className="px-3 py-2 text-gray-600 font-medium">{week.week_number}차시</td>
                              <td className="px-3 py-2 text-center">
                                {sc && sc.reading_correct !== null && week.reading_total > 0
                                  ? <span className={cn('font-medium', (sc.reading_correct / week.reading_total) < 0.5 ? 'text-red-500' : 'text-gray-800')}>
                                      {Math.round(sc.reading_correct / week.reading_total * 100)}%
                                    </span>
                                  : <span className="text-gray-300">-</span>}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {sc && sc.vocab_correct !== null && week.vocab_total > 0
                                  ? <span className={cn('font-medium', (sc.vocab_correct / week.vocab_total) < 0.5 ? 'text-red-500' : 'text-gray-800')}>
                                      {Math.round(sc.vocab_correct / week.vocab_total * 100)}%
                                    </span>
                                  : <span className="text-gray-300">-</span>}
                              </td>
                              <td className="px-3 py-2 text-center">
                                {sc?.homework_done !== null && sc?.homework_done !== undefined && week.homework_total > 0
                                  ? <span className={cn('font-medium', (sc.homework_done / week.homework_total) < 0.5 ? 'text-red-500' : 'text-gray-800')}>
                                      {Math.round(sc.homework_done / week.homework_total * 100)}%
                                    </span>
                                  : <span className="text-gray-300">-</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </DataTable>
                  </div>
                </>
              )}
            </TabsContent>

            {/* 출결 이력 */}
            <TabsContent value="attendance" className="mt-0 p-4">
              {weeks.length === 0 ? (
                <ViewStatus className="text-sm text-muted-foreground text-center py-8">등록된 주차가 없습니다</ViewStatus>
              ) : (
                <div className="rounded-xl border overflow-hidden">
                  <DataTable className="w-full text-sm">
                    <thead className="bg-[var(--share-box-on-card)] text-xs text-[var(--share-muted)]">
                      <tr>
                        <th className="text-left px-3 py-2">차시</th>
                        <th className="text-left px-3 py-2">날짜</th>
                        <th className="text-center px-3 py-2">출결</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...weeks].reverse().map((week) => {
                        const status = weekAttMap.get(week.id)
                        return (
                          <tr key={week.id} className="border-t">
                            <td className="px-3 py-2 font-medium text-gray-600">{week.week_number}차시</td>
                            <td className="px-3 py-2 text-[var(--share-muted)]">{week.start_date ?? '-'}</td>
                            <td className="px-3 py-2 text-center">
                              <AttendanceBadge status={status} />
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </DataTable>
                </div>
              )}
            </TabsContent>

            {/* 강사 메모 */}
            <TabsContent value="memos" className="mt-0">
              <MemoTab studentId={student.id} />
            </TabsContent>
          </div>
        </Tabs>
      </SheetContent>
    </Sheet>
  )
}

// ── 정렬 헤더 버튼 ────────────────────────────────────────
function SortHeader({
  label,
  column,
  sortCol,
  sortDir,
  onSort,
  className,
}: {
  label: string
  column: SortColumn
  sortCol: SortColumn
  sortDir: SortDirection
  onSort: (col: SortColumn) => void
  className?: string
}) {
  const active = sortCol === column
  return (
    <ActionControl
      onClick={() => onSort(column)}
      className={cn('flex items-center gap-0.5 hover:text-[var(--share-blue-deep)] transition-colors', active && 'text-[var(--share-blue-deep)]', className)}
    >
      {label}
      {active ? (
        sortDir === 'asc' ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />
      ) : (
        <ChevronsUpDown className="h-3 w-3 opacity-40" />
      )}
    </ActionControl>
  )
}

// ── 학생 행 ──────────────────────────────────────────────
type ScoreRow = { student_id: string; week_id: string; vocab_correct: number | null; reading_correct: number | null; homework_done: number | null }

function PctCell({ value }: { value: number | null }) {
  return (
    <td className="px-3 py-3 text-center">
      {value !== null
        ? <span className={cn('text-xs font-semibold', value < 50 ? 'text-red-500' : value < 70 ? 'text-yellow-600' : 'text-emerald-600')}>
            {value}%
          </span>
        : <span className="text-gray-300 text-xs">-</span>}
    </td>
  )
}

function stopPropagation(e: MouseEvent) { e.stopPropagation() }

const StudentRow = memo(function StudentRow({
  student,
  idx,
  vocab,
  reading,
  homework,
  sparkData,
  weekAttMap,
  weeks,
  selected,
  onSelect,
}: {
  student: Student
  idx: number
  vocab: number | null
  reading: number | null
  homework: number | null
  sparkData: (number | null)[]
  weekAttMap: Map<string, string>
  weeks: Week[]
  selected: boolean
  onSelect: (student: Student) => void
}) {
  return (
    <tr
      className={cn(
        'border-t cursor-pointer transition-colors', hoverStyles.row,
        selected && 'bg-blue-50'
      )}
      aria-selected={selected}
      onClick={() => onSelect(student)}
    >
      <td className="px-4 py-3 text-muted-foreground text-xs">{idx + 1}</td>
      <td className="px-4 py-3 font-medium text-gray-900">{student.name}</td>
      <td className="px-4 py-3">
        <Sparkline data={sparkData} />
      </td>
      <PctCell value={vocab} />
      <PctCell value={reading} />
      <PctCell value={homework} />
      <td className="px-4 py-3" onClick={stopPropagation}>
        <CopyPhone phone={student.father_phone} />
      </td>
      <td className="px-4 py-3" onClick={stopPropagation}>
        <CopyPhone phone={student.mother_phone} />
      </td>
      <td className="px-4 py-3" onClick={stopPropagation}>
        <CopyPhone phone={student.phone} />
      </td>
      {weeks.map((w) => (
        <td key={w.id} className="px-2 py-3 text-center">
          <AttendanceBadge status={weekAttMap.get(w.id)} />
        </td>
      ))}
    </tr>
  )
})

// ── 메인 페이지 ────────────────────────────────────────────
export default function AnalysisPage() {
  const [selectedClassId, setSelectedClassId] = useState<string>('')
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null)
  const [sortCol, setSortCol] = useState<SortColumn>('name')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')

  const { data: classes, isLoading: classesLoading } = useClasses()
  const { data: overview, isLoading: overviewLoading } = useClassOverview(selectedClassId)

  const weeks = useMemo(() => overview?.weeks ?? [], [overview])
  const scores = useMemo(() => overview?.scores ?? [], [overview])
  const attendance = useMemo(() => overview?.attendance ?? [], [overview])

  // 오늘 이하 start_date 중 가장 최근 주차
  const today = new Date().toISOString().slice(0, 10)
  const latestWeek = useMemo(
    () => weeks.filter((w) => w.start_date && w.start_date <= today).at(-1) ?? null,
    [weeks, today]
  )

  const handleSort = useCallback((col: SortColumn) => {
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortCol(col)
      setSortDir('asc')
    }
  }, [sortCol])

  // 학생별 점수/출결을 Map 으로 사전 그룹화 — O(S + A + W)
  const studentsWithLatest = useMemo(() => {
    const rawStudents = (overview?.students ?? []).map((cs) => cs.student)

    const scoreByStudent = new Map<string, Map<string, ScoreRow>>()
    for (const s of scores) {
      let m = scoreByStudent.get(s.student_id)
      if (!m) { m = new Map(); scoreByStudent.set(s.student_id, m) }
      m.set(s.week_id, s)
    }

    // 같은 날짜의 주차가 여러 개면 첫 번째(기존 weeks.find 와 동일)
    const weekIdByDate = new Map<string, string>()
    for (const w of weeks) {
      if (w.start_date && !weekIdByDate.has(w.start_date)) weekIdByDate.set(w.start_date, w.id)
    }

    const attByStudent = new Map<string, Map<string, string>>()
    for (const a of attendance) {
      const weekId = weekIdByDate.get(a.date)
      if (!weekId) continue
      let m = attByStudent.get(a.student_id)
      if (!m) { m = new Map(); attByStudent.set(a.student_id, m) }
      m.set(weekId, a.status)
    }

    const emptyScores = new Map<string, ScoreRow>()
    const emptyAtt = new Map<string, string>()

    return rawStudents.map((student) => {
      const weekScoreMap = scoreByStudent.get(student.id) ?? emptyScores
      const weekAttMap = attByStudent.get(student.id) ?? emptyAtt
      const latestSc = latestWeek ? weekScoreMap.get(latestWeek.id) : undefined

      const vocab = latestSc && latestSc.vocab_correct !== null && latestWeek && latestWeek.vocab_total > 0
        ? Math.round(latestSc.vocab_correct / latestWeek.vocab_total * 100)
        : null
      const reading = latestSc && latestSc.reading_correct !== null && latestWeek && latestWeek.reading_total > 0
        ? Math.round(latestSc.reading_correct / latestWeek.reading_total * 100)
        : null
      const homework = latestSc && latestSc.homework_done !== null && latestWeek && latestWeek.homework_total > 0
        ? Math.round(latestSc.homework_done / latestWeek.homework_total * 100)
        : null

      const sparkData = weeks.map((w) => {
        const sc = weekScoreMap.get(w.id)
        if (!sc || sc.reading_correct === null || w.reading_total === 0) return null
        return Math.round(sc.reading_correct / w.reading_total * 100)
      })

      return { student, vocab, reading, homework, sparkData, weekAttMap }
    })
  }, [overview, scores, attendance, weeks, latestWeek])

  const students = useMemo(() => [...studentsWithLatest].sort((a, b) => {
    if (sortCol === 'name') {
      const cmp = a.student.name.localeCompare(b.student.name, 'ko')
      return sortDir === 'asc' ? cmp : -cmp
    }
    const av = a[sortCol]
    const bv = b[sortCol]
    // null은 항상 뒤로
    if (av === null && bv === null) return 0
    if (av === null) return 1
    if (bv === null) return -1
    return sortDir === 'asc' ? av - bv : bv - av
  }), [studentsWithLatest, sortCol, sortDir])

  const handleSelectStudent = useCallback((student: Student) => setSelectedStudent(student), [])
  const handleCloseSheet = useCallback(() => setSelectedStudent(null), [])

  function handleClassSelect(classId: string) {
    setSelectedClassId(classId)
    setSelectedStudent(null)
  }

  return (
    <div className="flex flex-col h-full">
      {/* 헤더 */}
      <div className="flex items-center gap-2 mb-5">
        <Users className="h-6 w-6 text-[var(--share-blue-deep)]" />
        <div>
          <h1 className="text-page font-bold text-gray-900">학생 현황</h1>
          <p className="mt-0.5 text-sm text-[var(--share-muted)]">반별 학생 누적 성적 및 출결 현황</p>
        </div>
      </div>

      {/* 반 선택 탭 */}
      {classesLoading ? (
        <div className="flex gap-2 mb-4">
          {[1, 2, 3].map((i) => <div key={i} className="h-9 w-24 rounded-lg bg-[var(--share-box)] animate-pulse" />)}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 mb-4">
          {(classes ?? []).map((cls) => (
            <ActionControl
              key={cls.id}
              aria-pressed={selectedClassId === cls.id}
              onClick={() => handleClassSelect(cls.id)}
              className={cn(
                'min-h-11 max-w-full wrap-anywhere px-4 py-2 rounded-xl text-sm font-medium transition-colors border', hoverStyles.choice,
                selectedClassId === cls.id
                  ? 'bg-[var(--control-selected)] font-bold text-foreground border-foreground'
                  : 'bg-muted text-muted-foreground border-transparent hover:border-[var(--share-line-strong)]'
              )}
            >
              {cls.name}
            </ActionControl>
          ))}
        </div>
      )}

      {/* 컨텐츠 */}
      {!selectedClassId ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed py-20 text-center">
          <Users className="mb-3 h-10 w-10 text-gray-300" />
          <p className="text-sm text-[var(--share-muted)]">반을 선택하면 학생 현황이 표시됩니다</p>
        </div>
      ) : overviewLoading ? (
        <div className="flex flex-col gap-2">
          {[1, 2, 3, 4, 5].map((i) => <div key={i} className="h-12 rounded-lg bg-[var(--share-box)] animate-pulse" />)}
        </div>
      ) : students.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center rounded-xl border border-dashed py-20 text-center">
          <Users className="mb-3 h-10 w-10 text-gray-300" />
          <ViewStatus className="text-sm text-[var(--share-muted)]">등록된 학생이 없습니다</ViewStatus>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-white">
          <DataTable className="w-full text-sm">
            <thead>
              <tr className="border-b bg-[var(--share-box-on-card)] text-xs text-[var(--share-muted)]">
                <th className="px-4 py-3 text-left w-10">#</th>
                <th className="px-4 py-3 text-left min-w-[100px]">
                  <SortHeader label="이름" column="name" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} />
                </th>
                <th className="px-4 py-3 text-left w-24">성적 추이</th>
                <th className="px-3 py-3 text-center w-16">
                  <div className="flex flex-col items-center gap-0.5">
                    <SortHeader label="단어" column="vocab" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} className="justify-center" />
                    {latestWeek?.start_date && <span className="text-[13px] text-muted-foreground font-normal">{latestWeek.start_date.slice(5).replace('-', '/')}</span>}
                  </div>
                </th>
                <th className="px-3 py-3 text-center w-16">
                  <div className="flex flex-col items-center gap-0.5">
                    <SortHeader label="시험" column="reading" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} className="justify-center" />
                    {latestWeek?.start_date && <span className="text-[13px] text-muted-foreground font-normal">{latestWeek.start_date.slice(5).replace('-', '/')}</span>}
                  </div>
                </th>
                <th className="px-3 py-3 text-center w-16">
                  <div className="flex flex-col items-center gap-0.5">
                    <SortHeader label="과제율" column="homework" sortCol={sortCol} sortDir={sortDir} onSort={handleSort} className="justify-center" />
                    {latestWeek?.start_date && <span className="text-[13px] text-muted-foreground font-normal">{latestWeek.start_date.slice(5).replace('-', '/')}</span>}
                  </div>
                </th>
                <th className="px-4 py-3 text-left min-w-[130px]">부 전화</th>
                <th className="px-4 py-3 text-left min-w-[130px]">모 전화</th>
                <th className="px-4 py-3 text-left min-w-[130px]">학생 전화</th>
                {weeks.map((w) => (
                  <th key={w.id} className="px-2 py-3 text-center w-14">
                    {w.week_number}차
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {students.map(({ student, vocab, reading, homework, sparkData, weekAttMap }, idx) => (
                <StudentRow
                  key={student.id}
                  student={student}
                  idx={idx}
                  vocab={vocab}
                  reading={reading}
                  homework={homework}
                  sparkData={sparkData}
                  weekAttMap={weekAttMap}
                  weeks={weeks}
                  selected={selectedStudent?.id === student.id}
                  onSelect={handleSelectStudent}
                />
              ))}
            </tbody>
          </DataTable>
        </div>
      )}

      {/* 학생 상세 패널 */}
      <StudentSheet
        student={selectedStudent}
        weeks={weeks}
        scores={scores}
        attendance={attendance}
        open={!!selectedStudent}
        onClose={handleCloseSheet}
      />
    </div>
  )
}
