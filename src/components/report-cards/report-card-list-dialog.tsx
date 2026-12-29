'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Plus, Trash2, ExternalLink } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  useReportCards,
  useCreateReportCard,
  useDeleteReportCard,
} from '@/hooks/use-report-cards'
import { useStudentEnrollments } from '@/hooks/use-students'
import {
  getMonthlyPeriod,
  getQuarterlyPeriod,
  getSemesterPeriod,
  type PeriodType,
} from '@/lib/report-card'

interface Props {
  open: boolean
  onClose: () => void
  studentId: string
  studentName: string
}

export function ReportCardListDialog({ open, onClose, studentId, studentName }: Props) {
  const router = useRouter()
  const { data: cards = [], isLoading, isError, refetch } = useReportCards(open ? studentId : undefined)
  const { data: enrollments = [] } = useStudentEnrollments(open ? studentId : undefined)
  const createCard = useCreateReportCard()
  const deleteCard = useDeleteReportCard()

  const classNameById = useMemo(
    () => new Map(enrollments.map((e) => [e.class_id, e.class?.name ?? ''])),
    [enrollments],
  )
  const activeClasses = useMemo(
    () => enrollments
      .filter((e) => !e.left_at && e.class && !e.class.archived_at)
      .map((e) => ({ id: e.class_id, name: e.class!.name, class_type: e.class!.class_type ?? 'regular' }))
      .sort((a, b) => (a.class_type === b.class_type ? a.name.localeCompare(b.name, 'ko') : a.class_type === 'regular' ? -1 : 1)),
    [enrollments],
  )
  const [selectedClassId, setSelectedClassId] = useState<string>('')
  const effectiveClassId = selectedClassId || activeClasses[0]?.id || ''

  const [mode, setMode] = useState<'list' | 'create'>('list')
  const today = new Date()
  const [periodType, setPeriodType] = useState<PeriodType>('monthly')
  const [year, setYear] = useState(today.getFullYear())
  const [month, setMonth] = useState(today.getMonth() + 1) // 1~12
  const [quarter, setQuarter] = useState<1 | 2 | 3 | 4>(Math.ceil((today.getMonth() + 1) / 3) as 1 | 2 | 3 | 4)
  const [semester, setSemester] = useState<1 | 2>(today.getMonth() + 1 >= 3 && today.getMonth() + 1 <= 8 ? 1 : 2)

  const preview = useMemo(() => {
    if (periodType === 'monthly') return getMonthlyPeriod(year, month)
    if (periodType === 'quarterly') return getQuarterlyPeriod(year, quarter)
    return getSemesterPeriod(year, semester)
  }, [periodType, year, month, quarter, semester])

  function handleCreate() {
    if (createCard.isPending) return
    createCard.mutate({
      student_id: studentId,
      class_id: effectiveClassId || null,
      period_type: periodType,
      period_start: preview.start,
      period_end: preview.end,
      period_label: preview.label,
    }, { onSuccess: card => handleOpen(card.id) })
  }

  function handleOpen(cardId: string) {
    onClose()
    router.push(`/students/${studentId}/report-cards/${cardId}`)
  }

  async function handleDelete(cardId: string) {
    const target = cards.find(card => card.id === cardId)
    if (!target || !await confirmAction(studentName + ' 학생의 ' + target.period_label + ' 성적표를 삭제할까요? 되돌릴 수 없습니다.')) return
    deleteCard.mutate({ id: cardId, studentId })
  }

  const currentYear = today.getFullYear()
  const yearOptions = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2]

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !createCard.isPending && onClose()}>
      <DialogContent className="admin-panel sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <FileText className="h-5 w-5" />
            {studentName} 성적표
          </DialogTitle>
        </DialogHeader>

        {mode === 'list' ? (
          <div className="space-y-3 pt-2">
            <Button onClick={() => setMode('create')} className="w-full">
              <Plus className="mr-2 h-4 w-4" />
              새 성적표 발급
            </Button>

            {isError ? (
              <AlertMessage as="div" className="grid gap-2 text-sm">성적표를 불러오지 못했습니다.<Button variant="outline" onClick={() => void refetch()}>다시 불러오기</Button></AlertMessage>
            ) : isLoading ? (
              <div className="space-y-2">
                {[0, 1].map((i) => (
                  <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />
                ))}
              </div>
            ) : cards.length === 0 ? (
              <div className="rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground">
                발급된 성적표가 없습니다
              </div>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {cards.map((c) => (
                  <div
                    key={c.id}
                    className="flex flex-wrap items-center gap-2 justify-between rounded-lg border border-border bg-card px-3 py-2.5 hover:border-primary/40 transition"
                  >
                    <div className="min-w-0 basis-48 grow">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{c.period_label}</span>
                        {c.class_id && (
                          <Badge className="text-xs whitespace-normal bg-muted text-muted-foreground border-border" variant="secondary">
                            {classNameById.get(c.class_id) || '반 정보 없음'}
                          </Badge>
                        )}
                        {c.status === 'published' ? (
                          <Badge className="text-xs whitespace-normal bg-blue-50 text-blue-600 border-blue-200" variant="secondary">
                            발급 완료
                          </Badge>
                        ) : (
                          <Badge className="text-xs whitespace-normal bg-muted text-muted-foreground" variant="secondary">
                            임시저장
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {c.period_start} ~ {c.period_end}
                      </p>
                    </div>
                    <div className="ml-auto flex gap-2">
                      <Button size="sm" variant="outline" className="size-11" aria-label={c.period_label + ' 성적표 열기'} onClick={() => handleOpen(c.id)}>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="size-11 text-destructive" aria-label={c.period_label + ' 성적표 삭제'}
                        disabled={deleteCard.isPending}
                        onClick={() => handleDelete(c.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            {activeClasses.length > 0 && (
              <div className="space-y-2">
                <Label>반</Label>
                <div className="flex flex-wrap gap-2">
                  {activeClasses.map((cls) => (
                    <ActionControl
                      key={cls.id}
                      type="button"
                      aria-pressed={effectiveClassId === cls.id} onClick={() => setSelectedClassId(cls.id)}
                      className={`rounded-xl border px-3 py-2 text-sm transition ${
                        effectiveClassId === cls.id
                          ? 'border-primary bg-primary/5 text-primary font-medium'
                          : 'border-border text-muted-foreground hover:border-gray-300'
                      }`}
                    >
                      {cls.name}{cls.class_type === 'special' ? ' · 특강' : ''}
                    </ActionControl>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <Label>종류</Label>
              <div className="grid grid-cols-3 gap-2">
                {([
                  { v: 'monthly', label: '월간' },
                  { v: 'quarterly', label: '분기' },
                  { v: 'semester', label: '학기' },
                ] as { v: PeriodType; label: string }[]).map((o) => (
                  <ActionControl
                    key={o.v}
                    type="button"
                    aria-pressed={periodType === o.v} onClick={() => setPeriodType(o.v)}
                    className={`rounded-xl border px-3 py-2 text-sm transition ${
                      periodType === o.v
                        ? 'border-primary bg-primary/5 text-primary font-medium'
                        : 'border-border text-muted-foreground hover:border-gray-300'
                    }`}
                  >
                    {o.label}
                  </ActionControl>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>연도</Label>
                <NativeSelect aria-label="연도"
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                  className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>{y}년</option>
                  ))}
                </NativeSelect>
              </div>
              <div className="space-y-2">
                <Label>{periodType === 'monthly' ? '월' : periodType === 'quarterly' ? '분기' : '학기'}</Label>
                {periodType === 'monthly' && (
                  <NativeSelect aria-label="월"
                    value={month}
                    onChange={(e) => setMonth(Number(e.target.value))}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                  >
                    {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                      <option key={m} value={m}>{m}월</option>
                    ))}
                  </NativeSelect>
                )}
                {periodType === 'quarterly' && (
                  <NativeSelect aria-label="분기"
                    value={quarter}
                    onChange={(e) => setQuarter(Number(e.target.value) as 1 | 2 | 3 | 4)}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                  >
                    {[1, 2, 3, 4].map((q) => (
                      <option key={q} value={q}>{q}분기</option>
                    ))}
                  </NativeSelect>
                )}
                {periodType === 'semester' && (
                  <NativeSelect aria-label="학기"
                    value={semester}
                    onChange={(e) => setSemester(Number(e.target.value) as 1 | 2)}
                    className="w-full rounded-xl border border-input bg-card px-3 py-2 text-sm"
                  >
                    <option value={1}>1학기</option>
                    <option value={2}>2학기</option>
                  </NativeSelect>
                )}
              </div>
            </div>

            <div className="rounded-lg bg-muted px-3 py-2.5">
              <p className="text-xs text-muted-foreground">발급 기간</p>
              <p className="text-sm font-medium text-foreground mt-0.5">
                {preview.label}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {preview.start} ~ {preview.end}
              </p>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => setMode('list')} disabled={createCard.isPending}>
                취소
              </Button>
              <Button onClick={handleCreate} disabled={createCard.isPending}>
                {createCard.isPending ? '발급 중...' : '발급'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
