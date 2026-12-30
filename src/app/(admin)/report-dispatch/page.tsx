'use client'
import { WorkflowSheet } from '@/components/ui/workflow-sheet'
import { confirmAction } from '@/components/ui/confirm-action'
import { FilterChoice, ActionControl, ChoiceInput } from '@/components/ui/interaction'

import { schoolLabel, schoolSearchText } from '@/lib/school-directory'
import hoverStyles from '@/components/ui/backoffice-interactions.module.css'

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, FileText, Loader2, MessageSquare, RefreshCw, Search, Send, Users } from 'lucide-react'
import { toast } from '@/components/ui/feedback'
import { errorMessage, runWithLoading } from '@/lib/async-ui'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useClasses } from '@/hooks/use-classes'
import { useMockExams } from '@/hooks/use-mock-exams'
import { cn } from '@/lib/utils'

type DispatchKind = 'monthly' | 'mock'
type RecipientKey = 'mother' | 'father' | 'student'

type DispatchStudent = {
  id: string
  name: string
  phone: string | null
  mother_phone: string | null
  father_phone: string | null
  school: string | null
  grade: string | null
}

type MonthlyItem = {
  student: DispatchStudent
  class: { id: string; name: string; class_type: 'regular' | 'special' }
  report_id: string | null
  report_status: 'missing' | 'draft' | 'published'
  report_url: string | null
  sent_count: number
  recipients: Record<RecipientKey, boolean>
}

type MockItem = {
  result_id: string
  student: DispatchStudent | null
  raw_score: number | null
  grade: number | null
  report_id: string | null
  report_status: 'missing' | 'published'
  report_url: string | null
  sent_count: number
  recipients: Record<RecipientKey, boolean>
}

type PreviewResponse = {
  kind: DispatchKind
  period?: { start: string; end: string; label: string }
  exam?: { id: string; title: string; exam_year: number; exam_month: number; grade: number | null }
  items: (MonthlyItem | MockItem)[]
}

const recipientLabels: Record<RecipientKey, string> = {
  mother: '어머니',
  father: '아버지',
  student: '학생',
}

const monthlyTemplate = '{학생명} 학생 {기간명} {수업명} 성적표입니다.\n{성적표링크}'
const mockTemplate = '[{시험명}] {학생명} 학생 성적표입니다.\n{성적표링크}'

function itemId(kind: DispatchKind, item: MonthlyItem | MockItem) {
  if (kind === 'monthly') {
    const monthly = item as MonthlyItem
    return `${monthly.student.id}:${monthly.class.id}`
  }
  return (item as MockItem).result_id
}

function itemStudent(item: MonthlyItem | MockItem) {
  return 'student' in item ? item.student : null
}

function itemReportStatus(item: MonthlyItem | MockItem) {
  return item.report_status
}

function itemSentCount(item: MonthlyItem | MockItem) {
  return item.sent_count
}

function phoneFor(student: DispatchStudent | null, recipient: RecipientKey) {
  if (!student) return null
  if (recipient === 'mother') return student.mother_phone
  if (recipient === 'father') return student.father_phone
  return student.phone
}

function hasSelectedRecipientPhone(item: MonthlyItem | MockItem, recipients: RecipientKey[]) {
  const student = itemStudent(item)
  return recipients.some((recipient) => !!phoneFor(student, recipient)?.replace(/-/g, '').trim())
}

function canSendItem(item: MonthlyItem | MockItem, recipients: RecipientKey[], includeResend: boolean) {
  return hasSelectedRecipientPhone(item, recipients) && (includeResend || itemSentCount(item) === 0)
}

function currentYearMonth() {
  const now = new Date()
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}

export default function ReportDispatchPage() {
  const now = currentYearMonth()
  const [kind, setKind] = useState<DispatchKind>('monthly')
  const [year, setYear] = useState(String(now.year))
  const [month, setMonth] = useState(String(now.month))
  const [classId, setClassId] = useState('all')
  const [mockExamId, setMockExamId] = useState('')
  const [preview, setPreview] = useState<PreviewResponse | null>(null)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [recipients, setRecipients] = useState<Record<RecipientKey, boolean>>({ mother: true, father: false, student: true })
  const [includeResend, setIncludeResend] = useState(false)
  const [messageTemplate, setMessageTemplate] = useState(monthlyTemplate)
  const [loading, setLoading] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [sending, setSending] = useState(false)
  const [search, setSearch] = useState('')

  const { data: mockExams = [] } = useMockExams()
  const { data: classes = [] } = useClasses()

  // URL 쿼리 복원은 마운트 시 1회. 렌더 중에 window 를 읽으면 SSR 에서 터지므로 effect 가 맞다 —
  // 캐스케이드 렌더도 첫 마운트 한 번뿐이라 린트만 끈다.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (params.get('kind') === 'mock') {
      setKind('mock')
      setMessageTemplate(mockTemplate)
      setMockExamId(params.get('mockExamId') ?? '')
    }
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */
  const selectedRecipients = useMemo(
    () => (Object.keys(recipients) as RecipientKey[]).filter((key) => recipients[key]),
    [recipients],
  )
  const selectedItems = useMemo(
    () => (preview?.items ?? []).filter((item) => selectedIds.has(itemId(kind, item))),
    [kind, preview?.items, selectedIds],
  )
  const sendableSelectedItems = useMemo(
    () => selectedItems.filter((item) => canSendItem(item, selectedRecipients, includeResend)),
    [includeResend, selectedItems, selectedRecipients],
  )
  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (preview?.items ?? []).filter((item) => {
      const student = itemStudent(item)
      if (!query) return true
      return student?.name.toLowerCase().includes(query) || schoolSearchText(student?.school).toLowerCase().includes(query)
    })
  }, [preview?.items, search])
  const targetCount = useMemo(() => {
    return sendableSelectedItems.reduce((sum, item) => {
      const student = itemStudent(item)
      const phones = new Set(
        selectedRecipients
          .map((recipient) => phoneFor(student, recipient)?.replace(/-/g, '').trim())
          .filter(Boolean),
      )
      return sum + phones.size
    }, 0)
  }, [sendableSelectedItems, selectedRecipients])
  const missingReportCount = sendableSelectedItems.filter((item) => itemReportStatus(item) === 'missing').length
  const sentSelectedCount = selectedItems.filter((item) => itemSentCount(item) > 0).length

  // 수신자·재발송·종류가 바뀌면 더 이상 보낼 수 없게 된 선택을 걷어낸다 — 렌더 중 조정
  const pruneKey = `${kind}|${includeResend}|${selectedRecipients.join(',')}`
  const [syncedPrune, setSyncedPrune] = useState({ preview, key: pruneKey })
  if (syncedPrune.preview !== preview || syncedPrune.key !== pruneKey) {
    setSyncedPrune({ preview, key: pruneKey })
    if (preview) {
      setSelectedIds((prev) => {
        const validIds = new Set(
          preview.items
            .filter((item) => canSendItem(item, selectedRecipients, includeResend))
            .map((item) => itemId(kind, item)),
        )
        const next = new Set([...prev].filter((id) => validIds.has(id)))
        return next.size === prev.size ? prev : next
      })
    }
  }

  function changeKind(nextKind: DispatchKind) {
    setKind(nextKind)
    setPreview(null)
    setSelectedIds(new Set())
    setMessageTemplate(nextKind === 'monthly' ? monthlyTemplate : mockTemplate)
  }

  async function loadPreview() {
    setSelectedIds(new Set())
    await runWithLoading(setLoading, async () => {
      const params = new URLSearchParams({ kind })
      if (kind === 'monthly') {
        params.set('year', year)
        params.set('month', month)
        if (classId !== 'all') params.set('class_id', classId)
      } else {
        if (!mockExamId) {
          toast.error('모의고사를 선택해 주세요')
          return
        }
        params.set('mock_exam_id', mockExamId)
        if (classId !== 'all') params.set('class_id', classId)
      }
      const res = await fetch(`/api/report-dispatch?${params.toString()}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? '대상 조회 실패')
      setPreview(data)
      const selectable = (data.items as (MonthlyItem | MockItem)[])
        .filter((item) => canSendItem(item, selectedRecipients, includeResend))
        .map((item) => itemId(kind, item))
      setSelectedIds(new Set(selectable))
    }, (error) => toast.error(errorMessage(error, '대상 조회 실패')))
  }

  async function generateSelectedReports() {
    if (!preview) return
    if (selectedItems.length === 0) {
      toast.error('성적표를 생성할 학생을 선택해 주세요')
      return
    }
    await runWithLoading(setGenerating, async () => {
      const body = kind === 'monthly'
        ? {
            kind,
            action: 'publish',
            year: Number(year),
            month: Number(month),
            pairs: selectedItems.map((item) => {
              const monthly = item as MonthlyItem
              return { student_id: monthly.student.id, class_id: monthly.class.id }
            }),
          }
        : {
            kind,
            action: 'publish',
            mock_exam_id: mockExamId,
            result_ids: selectedItems.map((item) => (item as MockItem).result_id),
          }
      const res = await fetch('/api/report-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? '성적표 생성 실패')
      toast.success(`성적표 ${data.published_count ?? selectedItems.length}건 생성/확정 완료`)
      await loadPreview()
    }, (error) => toast.error(errorMessage(error, '성적표 생성 실패')))
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleAllVisible() {
    setSelectedIds((prev) => {
      const visibleIds = filteredItems
        .filter((item) => canSendItem(item, selectedRecipients, includeResend))
        .map((item) => itemId(kind, item))
      const allSelected = visibleIds.every((id) => prev.has(id))
      const next = new Set(prev)
      for (const id of visibleIds) {
        if (allSelected) next.delete(id)
        else next.add(id)
      }
      return next
    })
  }

  function validateSend() {
    if (!preview) return
    if (sendableSelectedItems.length === 0) {
      toast.error('전송할 학생을 선택해 주세요')
      return false
    }
    if (selectedRecipients.length === 0) {
      toast.error('수신자를 선택해 주세요')
      return false
    }
    if (!messageTemplate.includes('{성적표링크}')) {
      toast.error('문자 내용에 {성적표링크}를 포함해 주세요')
      return false
    }
    return true
  }

  async function sendSelected() {
    if (!preview) return
    if (!validateSend()) return
    const audience=selectedRecipients.map(key=>recipientLabels[key]).join(', ')
    if (!await confirmAction(audience+' 대상으로 성적표 문자 '+targetCount+'건을 발송할까요?'+(includeResend?' 이미 보낸 성적표도 포함될 수 있어요.':''))) return
    await runWithLoading(setSending, async () => {
      const body = kind === 'monthly'
        ? {
            kind,
            year: Number(year),
            month: Number(month),
            pairs: sendableSelectedItems.map((item) => {
              const monthly = item as MonthlyItem
              return { student_id: monthly.student.id, class_id: monthly.class.id }
            }),
            recipients: selectedRecipients,
            message_template: messageTemplate,
            include_resend: includeResend,
          }
        : {
            kind,
            mock_exam_id: mockExamId,
            result_ids: sendableSelectedItems.map((item) => (item as MockItem).result_id),
            recipients: selectedRecipients,
            message_template: messageTemplate,
            include_resend: includeResend,
          }
      const res = await fetch('/api/report-dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? '성적표 전송 실패')
      toast.success(`전송 완료 ${data.sent_count}건 · 실패 ${data.failed_count}건 · 제외 ${data.skipped?.length ?? 0}건`)
      await loadPreview()
    }, (error) => toast.error(errorMessage(error, '성적표 전송 실패')))
  }

  return (
    <div className="min-w-0">
      <div className="mx-auto max-w-7xl space-y-5">
        <section>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-page font-bold text-foreground">성적표 발송</h1>
              <p className="mt-2 text-sm font-medium text-muted-foreground">
                  대상과 수신자를 정한 다음 발송 명단을 확인해 주세요.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-1 rounded-[18px] bg-muted p-1">
              {[
                { value: 'monthly' as const, label: '월별 성적표' },
                { value: 'mock' as const, label: '모의고사 성적표' },
              ].map((tab) => (
                <ActionControl
                  key={tab.value}
                  type="button"
                  aria-pressed={kind === tab.value}
                  onClick={() => changeKind(tab.value)}
                  className={cn(
                    'min-h-11 rounded-xl px-2 py-2 text-sm font-semibold transition', hoverStyles.choice, hoverStyles.compactChoice,
                    kind === tab.value ? 'bg-background text-foreground dark:bg-accent dark:text-accent-foreground' : 'text-slate-500 hover:text-[var(--share-blue-deep)]',
                  )}
                >
                  {tab.label}
                </ActionControl>
              ))}
            </div>
          </div>
        </section>

        <section className="grid min-w-0 gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <Card className="min-w-0 rounded-[20px] border-0 bg-card">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-[var(--share-blue-deep)]" />
                1. 발송 조건
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {kind === 'monthly' ? (
                <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-[1fr_1fr_2fr] xl:grid-cols-2 [&>div]:min-w-0 [&_button]:w-full">
                  <div className="space-y-2">
                    <Label htmlFor="dispatch-year">연도</Label>
                    <Input id="dispatch-year" value={year} onChange={(event) => setYear(event.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dispatch-month">월</Label>
                    <Select value={month} onValueChange={setMonth}>
                      <SelectTrigger id="dispatch-month"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 12 }, (_, index) => String(index + 1)).map((value) => (
                          <SelectItem key={value} value={value}>{value}월</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="col-span-2 space-y-2 sm:col-span-1 xl:col-span-2">
                    <Label htmlFor="dispatch-class">반</Label>
                    <Select value={classId} onValueChange={setClassId}>
                      <SelectTrigger id="dispatch-class"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">전체 반</SelectItem>
                        {classes.filter((c) => !c.archived_at).map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="dispatch-exam">모의고사</Label>
                    <Select value={mockExamId} onValueChange={setMockExamId}>
                      <SelectTrigger id="dispatch-exam"><SelectValue placeholder="시험 선택" /></SelectTrigger>
                      <SelectContent>
                        {mockExams.map((exam) => (
                          <SelectItem key={exam.id} value={exam.id}>
                            {exam.title}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="dispatch-class">반</Label>
                    <Select value={classId} onValueChange={setClassId}>
                      <SelectTrigger id="dispatch-class"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">전체 반</SelectItem>
                        {classes.filter((c) => !c.archived_at).map((c) => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <span id="dispatch-recipients" className="text-sm font-medium">수신자</span>
                <div role="group" aria-labelledby="dispatch-recipients" className="flex flex-wrap gap-2">
                  {(Object.keys(recipientLabels) as RecipientKey[]).map((recipient) => (
                    <FilterChoice
                      key={recipient}
                      selected={recipients[recipient]}
                      onClick={() => setRecipients((prev) => ({ ...prev, [recipient]: !prev[recipient] }))}
                    >
                      {recipientLabels[recipient]}
                    </FilterChoice>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-2xl bg-slate-50 p-3">
                <div>
                  <p className="text-sm font-bold text-foreground">재전송 포함</p>
                  <p className="text-xs font-medium text-muted-foreground">이미 보낸 성적표도 다시 전송</p>
                </div>
                <Switch aria-label="재전송 포함" checked={includeResend} onCheckedChange={setIncludeResend} />
              </div>

              <div className="grid gap-2">
                <WorkflowSheet trigger="문자 문구 확인·수정" title="발송할 문자" description="수정한 문구는 현재 발송에 바로 반영돼요.">
                <div className="space-y-2">
                <Label htmlFor="dispatch-message">문자 문구</Label>
                <Textarea id="dispatch-message"
                  value={messageTemplate}
                  onChange={(event) => setMessageTemplate(event.target.value)}
                  className="min-h-32 resize-none rounded-xl"
                />
                <p className="text-xs font-medium text-muted-foreground">
                  {'{성적표링크}'}는 발송할 때 학생별 링크로 자동 치환됩니다.
                  {kind === 'monthly' && ' 월간 성적표는 반별로 각각 발송되며 {수업명}이 반 이름으로 치환됩니다.'}
                </p>
                </div>
                </WorkflowSheet>
                <p className="line-clamp-2 break-all text-sm text-muted-foreground">{messageTemplate||'문구를 입력해 주세요.'}</p>
              </div>

              <Button className="min-h-[52px] w-full rounded-xl" onClick={loadPreview} disabled={loading}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                대상 불러오기
              </Button>
            </CardContent>
          </Card>

          <div className="space-y-5">
            {preview&&<Card className="min-w-0 rounded-[20px] border-0 bg-card">
              <CardContent className="p-5">
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                  <div className="rounded-2xl bg-muted p-3">
                    <p className="text-xs font-bold text-muted-foreground">조회 대상</p>
                    <p className="mt-1 text-2xl font-extrabold text-foreground">{preview?.items.length ?? 0}명</p>
                  </div>
                  <div className="rounded-2xl bg-muted p-3">
                    <p className="text-xs font-bold text-muted-foreground">체크한 학생</p>
                    <p className="mt-1 text-2xl font-extrabold">{selectedItems.length}명</p>
                  </div>
                  <div className="rounded-2xl bg-muted p-3">
                    <p className="text-xs font-bold text-muted-foreground">체크 발송 건수</p>
                    <p className="mt-1 text-2xl font-extrabold">{targetCount}건</p>
                  </div>
                  <div className="rounded-2xl bg-muted p-3">
                    <p className="text-xs font-bold text-muted-foreground">생성 필요 / 전송됨</p>
                    <p className="mt-1 text-2xl font-extrabold">{missingReportCount} / {sentSelectedCount}</p>
                  </div>
                </div>
              </CardContent>
            </Card>}

            <Card className="min-w-0 rounded-[20px] border-0 bg-card">
              <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <Users className="h-5 w-5 text-[var(--share-blue-deep)]" />
                    2. 대상 검수와 발송
                  </CardTitle>
                  <p className="mt-1 text-sm font-medium text-muted-foreground">
                    {preview?"선택한 학생 중 발송 가능한 대상에게만 전송돼요.":"대상을 불러오면 발송 명단과 예상 건수를 확인할 수 있어요."}
                  </p>
                </div>
                {preview&&<div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-end">
                  <div className="relative w-full sm:w-48">
                    <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input className="w-full pl-9" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="발송 대상 학생 검색" placeholder="학생 검색" />
                  </div>
                  <Button variant="outline" className="w-full rounded-xl sm:w-auto" onClick={toggleAllVisible} disabled={!preview}>
                    보낼 수 있는 학생 체크
                  </Button>
                  <Button variant="outline" className="w-full rounded-xl sm:w-auto" onClick={generateSelectedReports} disabled={!preview || selectedItems.length === 0 || generating}>
                    {generating ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                    체크 성적표 생성/확정
                  </Button>
                  <Button variant="action" className="w-full rounded-xl bg-[var(--share-blue-solid)] text-white hover:bg-[var(--share-blue-solid)]/90 sm:w-auto" onClick={sendSelected} disabled={!preview || sendableSelectedItems.length === 0 || sending}>
                    {sending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    {targetCount}건 발송 확인
                  </Button>
                </div>}
              </CardHeader>
              <CardContent>
                {!preview ? (
                  <div className="rounded-2xl bg-slate-50 p-10 text-center">
                    <MessageSquare className="mx-auto h-8 w-8 text-slate-300" />
                    <p className="mt-3 text-sm font-medium text-muted-foreground">아직 발송 대상이 없어요.</p>
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="rounded-2xl bg-slate-50 p-10 text-center text-sm font-bold text-slate-500">대상이 없습니다.</div>
                ) : (
                  <div className="overflow-hidden rounded-2xl bg-slate-50">
                    {filteredItems.map((item) => {
                      const student = itemStudent(item)
                      const id = itemId(kind, item)
                      const selected = selectedIds.has(id)
                      const canSend = canSendItem(item, selectedRecipients, includeResend)
                      const phones = selectedRecipients
                        .map((recipient) => ({ recipient, phone: phoneFor(student, recipient) }))
                        .filter((entry) => entry.phone)
                      return (
                        <div
                          key={id}
                          className={cn(
                            'grid gap-3 border-b border-white p-4 last:border-0 lg:grid-cols-[auto_1fr_auto] lg:items-center',
                            selected ? 'bg-blue-50/60' : 'bg-transparent',
                            !canSend && 'opacity-70',
                          )}
                        >
                          <ChoiceInput
                            type="checkbox"
                            checked={selected}
                            disabled={!canSend}
                            onChange={() => toggleSelected(id)}
                            className="mt-1 h-5 w-5 accent-[#2463EB] lg:mt-0"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-extrabold text-foreground">{student?.name ?? '학생 정보 없음'}</span>
                              {kind === 'monthly' && 'class' in item && (
                                <Badge variant="outline" className={item.class.class_type === 'special' ? 'border-violet-200 bg-violet-50 text-violet-700' : ''}>
                                  {item.class.name}{item.class.class_type === 'special' ? ' · 특강' : ''}
                                </Badge>
                              )}
                              <Badge className={itemReportStatus(item) === 'missing' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-[var(--share-blue-deep)]'}>
                                {itemReportStatus(item) === 'missing' ? '생성 필요' : itemReportStatus(item) === 'draft' ? '임시저장' : '발급됨'}
                              </Badge>
                              {itemSentCount(item) > 0 && <Badge variant="outline">전송 {itemSentCount(item)}회</Badge>}
                              {kind === 'mock' && 'raw_score' in item && <Badge variant="outline">{item.raw_score ?? '-'}점</Badge>}
                            </div>
                            <div className="mt-1 flex flex-wrap gap-2 text-xs font-medium text-muted-foreground">
                              <span>{schoolLabel(student?.school) ?? '학교 미입력'}</span>
                              {phones.length > 0 ? phones.map((entry) => (
                                <span key={entry.recipient}>{recipientLabels[entry.recipient]} {entry.phone}</span>
                              )) : <span className="text-[var(--share-red-deep)]">선택한 수신자 연락처 없음</span>}
                              {!includeResend && itemSentCount(item) > 0 && <span className="text-amber-600">이미 전송되어 기본 제외</span>}
                            </div>
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            {item.report_url ? (
                              <span className="max-w-56 truncate text-xs font-bold text-[var(--share-blue-deep)]">{item.report_url}</span>
                            ) : (
                              <span className="text-xs font-bold text-amber-600">전송 시 자동 생성</span>
                            )}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </section>

      </div>
    </div>
  )
}
