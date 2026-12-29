'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'

import React, { useState, useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useNowTick } from '@/hooks/use-now-tick'
import { isSchedulePast as isSchedulePastAt } from '@/lib/sms-schedule'
import { MessageSquare, Copy, Check, Send, XCircle, Loader2, X, Sparkles, ChevronDown, ChevronUp, RotateCcw, Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from '@/components/ui/feedback'
import { errorMessage, runOrReport, runWithLoading } from '@/lib/async-ui'
import { usePrompt, useSavePrompt } from '@/hooks/use-prompts'
import { SMS_RULES } from '@/lib/prompts'

const PROMPT_KEY = 'sms_rules'

type SmsMessage = {
  student_id: string
  student_name: string
  phone: string | null
  father_phone: string | null
  mother_phone: string | null
  message: string
  student_data: SmsStudentData | null
}

type RecipientKey = 'mother' | 'father' | 'student'
type SendStatus = 'idle' | 'sending' | 'success' | 'error'

type SmsMeta = {
  class_name: string
  week_label: string
  start_date: string | null
}

type SmsStudentData = {
  is_absent?: boolean
  is_unexamined?: boolean
  vocab: { correct: number; total: number; prev_correct: number | null }
  reading: {
    correct: number
    total: number
    wrong_objective: { question_number: number; concept_category: string; concept_tag: string | null }[]
    wrong_subjective: { question_number: number; concept_category: string; ai_feedback: string }[]
  }
  homework: { done: number; total: number }
  teacher_memo: string | null
  share_url: string
}

const RECIPIENT_LABEL: Record<RecipientKey, string> = { mother: '어머니', father: '아버지', student: '학생' }

const TIME_OPTIONS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2).toString().padStart(2, '0')
  const m = i % 2 === 0 ? '00' : '30'
  return `${h}:${m}`
})

function getNearestSchedule() {
  const now = new Date()
  const nearest = new Date(Math.ceil(now.getTime() / (30 * 60 * 1000)) * (30 * 60 * 1000))
  const yyyy = nearest.getFullYear()
  const mm = String(nearest.getMonth() + 1).padStart(2, '0')
  const dd = String(nearest.getDate()).padStart(2, '0')
  const hh = String(nearest.getHours()).padStart(2, '0')
  const min = String(nearest.getMinutes()).padStart(2, '0')
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${min}` }
}

function formatFeedbackDate(startDate?: string | null) {
  if (!startDate) return ''
  const date = new Date(startDate)
  if (Number.isNaN(date.getTime())) return ''
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${month}/${day}`
}

function normalizeTemplateBody(template: string) {
  const lines = template
    .split('\n')
    .map((line) => line.trim().replace(/^◆\s*/, ''))
    .filter(Boolean)

  const bulletLines = template
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('◆'))

  if (bulletLines.length >= 2) {
    return bulletLines[1].replace(/^◆\s*/, '').replace(/\s+/g, ' ').trim()
  }

  return lines
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function buildMessageFromTemplate(template: string, studentName: string, data: SmsStudentData | null, meta: SmsMeta | null) {
  const body = normalizeTemplateBody(template)
  if (!body) return ''

  const dateLabel = formatFeedbackDate(meta?.start_date)
  const dateText = dateLabel ? `${dateLabel} 일자 ` : ''
  const shareUrl = data?.share_url ?? ''

  return [
    `◆ ${studentName} 학생 및 학부모님 안녕하세요. 미탐 영어 추지혜T입니다. ${dateText}수업피드백 드립니다.`,
    `◆ ${body}`,
    '◆ 아래 링크를 통해 학습현황을 확인하실 수 있습니다.',
    shareUrl,
    '◆ 학업과 관련하여 상담이 필요하신 학부모님은 회신 주시면 연락드리도록 하겠습니다.',
  ].filter(Boolean).join('\n')
}

interface Props {
  weekId: string
  weekNumber: number
  weekLabel?: string
  children?: React.ReactNode
}

export function SmsSheet({ weekId, weekNumber, weekLabel, children }: Props) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [delivered, setDelivered] = useState<Record<string, RecipientKey[]>>({})
  const [loading, setLoading] = useState(false)
  const [messages, setMessages] = useState<SmsMessage[]>([])
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [selectedRecipients, setSelectedRecipients] = useState<Record<string, Set<RecipientKey>>>({})
  const [scheduled, setScheduled] = useState<Record<string, boolean>>({})
  const [sendStatus, setSendStatus] = useState<Record<string, SendStatus>>({})
  const [sendError, setSendError] = useState<Record<string, string>>({})
  const [sendingAll, setSendingAll] = useState(false)
  const [aiGenerating, setAiGenerating] = useState(false)
  const [scheduleEnabled, setScheduleEnabled] = useState(false)
  const [scheduleDate, setScheduleDate] = useState(() => getNearestSchedule().date)
  const [scheduleTime, setScheduleTime] = useState(() => getNearestSchedule().time)
  const [templateMessage, setTemplateMessage] = useState('')
  const [appliedTemplate, setAppliedTemplate] = useState('')
  const [smsMeta, setSmsMeta] = useState<SmsMeta | null>(null)
  const [promptOpen, setPromptOpen] = useState(false)
  const [promptText, setPromptText] = useState(SMS_RULES)
  const { data: savedPrompt } = usePrompt(PROMPT_KEY)
  const savePrompt = useSavePrompt(PROMPT_KEY)
  const activePrompt = savedPrompt ?? SMS_RULES
  const isPromptModified = promptText !== activePrompt
  const sentCount = Object.values(sendStatus).filter((s) => s === 'success').length
  const templateStale = templateMessage.trim() !== appliedTemplate.trim()
  const sendableMessages = messages.filter(message => message.message.trim() && sendStatus[message.student_id] !== 'success' &&
    [...(selectedRecipients[message.student_id] ?? [])].some(key => !!(key === 'mother' ? message.mother_phone : key === 'father' ? message.father_phone : message.phone)))
  const targetCount = sendableMessages.reduce((count, message) => count + [...(selectedRecipients[message.student_id] ?? [])].filter(key => !!(key === 'mother' ? message.mother_phone : key === 'father' ? message.father_phone : message.phone)).length, 0)
  const hasSendableMessage = sendableMessages.length > 0
  const sending = sendingAll || Object.values(sendStatus).some(status => status === 'sending')


  // 서버 프롬프트가 도착/갱신되면 편집창을 맞춘다 — 렌더 중 조정
  // 초기값은 sentinel(null): 쿼리 캐시가 따뜻한 채 재마운트하면 useState(savedPrompt) 는 동기화를 건너뛴다
  const [syncedPrompt, setSyncedPrompt] = useState<string | null | undefined>(null)
  if (syncedPrompt !== savedPrompt) {
    setSyncedPrompt(savedPrompt)
    setPromptText(savedPrompt ?? SMS_RULES)
  }

  async function generate() {
    if (loading || messages.length) return
    setLoadError('')
    await runWithLoading(setLoading, async () => {
      const res = await fetch(`/api/weeks/${weekId}/sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      if (!res.ok) throw new Error((await res.json()).error)
      const data = await res.json()
      setMessages(data.messages)
      setAppliedTemplate('')
      setSmsMeta({ class_name: data.class_name, week_label: data.week_label, start_date: data.start_date })
      const defaults: Record<string, Set<RecipientKey>> = {}
      for (const m of data.messages) {
        const keys = new Set<RecipientKey>()
        if (m.mother_phone) keys.add('mother')
        if (m.phone) keys.add('student')
        if (keys.size === 0 && m.father_phone) keys.add('father')
        defaults[m.student_id] = keys
      }
      setSelectedRecipients(defaults)
      setSendStatus({})
      setSendError({})
    }, (e) => setLoadError(errorMessage(e, '문자 대상자를 불러오지 못했습니다.')))
  }

  function applyTemplate() {
    const text = templateMessage.trim()
    if (!text || sending) return
    setMessages(previous => previous.map(message => sendStatus[message.student_id] === 'success' ? message : {
      ...message, message: buildMessageFromTemplate(text, message.student_name, message.student_data, smsMeta),
    }))
    setAppliedTemplate(text)
  }

  async function generateWithAi() {
    if (sentCount > 0) {
      const ok = await confirmAction(`이미 ${sentCount}명에게 발송되었습니다.\n이미 처리한 학생은 제외하고 남은 학생의 문구를 바꿀까요?`)
      if (!ok) return
    }
    const text = templateMessage.trim()
    if (!text) {
      toast.error('다듬을 공통 문자 내용을 입력해주세요')
      return
    }

    await runWithLoading(setAiGenerating, async () => {
      const res = await fetch('/api/sms/refine-template', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, rules: activePrompt }),
      })
      if (!res.ok) throw new Error((await res.json()).error)
      const data = await res.json()
      const refinedText = data.text || text
      setTemplateMessage(refinedText)
      setAppliedTemplate(refinedText)
      setMessages((prev) => prev.map((m) => (
        sendStatus[m.student_id] === 'success'
          ? m
          : { ...m, message: buildMessageFromTemplate(refinedText, m.student_name, m.student_data, smsMeta) }
      )))
      toast.success('AI로 다듬은 문구를 학생별 문자에 적용했습니다')
    }, (e) => toast.error(errorMessage(e, 'AI 문구 다듬기에 실패했습니다')))
  }

  function handleOpen(v: boolean) {
    setOpen(v)
    if (v && messages.length === 0 && !loading) void generate()
  }

  function buildScheduledDate() {
    if (!scheduleEnabled || !scheduleDate || !scheduleTime) return undefined
    return `${scheduleDate}T${scheduleTime}:00+09:00`
  }

  // 화면 표시용 — 최대 10초 뒤처질 수 있다. 확정 판정은 아래 send 핸들러가 Date.now() 로 다시 한다
  const nowTick = useNowTick()
  const isSchedulePast = scheduleEnabled && isSchedulePastAt(scheduleDate, scheduleTime, nowTick)

  function updateMessage(studentId: string, text: string) {
    setMessages((prev) => prev.map((m) => m.student_id === studentId ? { ...m, message: text } : m))
  }

  function toggleRecipient(studentId: string, key: RecipientKey) {
    setSelectedRecipients((prev) => {
      const next = { ...prev }
      const s = new Set(next[studentId] ?? [])
      if (s.has(key)) s.delete(key)
      else s.add(key)
      next[studentId] = s
      return next
    })
  }

  // 전체 타입별 빠른 선택
  const typeStats = useMemo(() => {
    const stats: Record<RecipientKey, { total: number; selected: number }> = {
      mother: { total: 0, selected: 0 },
      father: { total: 0, selected: 0 },
      student: { total: 0, selected: 0 },
    }
    for (const m of messages) {
      const phoneMap: Record<RecipientKey, string | null> = { mother: m.mother_phone, father: m.father_phone, student: m.phone }
      for (const key of (['mother', 'father', 'student'] as RecipientKey[])) {
        if (sendStatus[m.student_id] === 'success' || delivered[m.student_id]?.includes(key)) continue
        if (phoneMap[key]) {
          stats[key].total++
          if (selectedRecipients[m.student_id]?.has(key)) stats[key].selected++
        }
      }
    }
    return stats
  }, [messages, selectedRecipients, delivered, sendStatus])

  function typeCheckState(key: RecipientKey): boolean | 'indeterminate' {
    const { total, selected } = typeStats[key]
    if (total === 0) return false
    if (selected === 0) return false
    if (selected === total) return true
    return 'indeterminate'
  }

  function toggleType(key: RecipientKey) {
    const allChecked = typeStats[key].selected === typeStats[key].total
    setSelectedRecipients((prev) => {
      const next = { ...prev }
      for (const m of messages) {
        if (sendStatus[m.student_id] === 'success' || delivered[m.student_id]?.includes(key)) continue
        const phone = key === 'mother' ? m.mother_phone : key === 'father' ? m.father_phone : m.phone
        if (!phone) continue
        const s = new Set(next[m.student_id] ?? [])
        if (allChecked) s.delete(key)
        else s.add(key)
        next[m.student_id] = s
      }
      return next
    })
  }

  async function copyMessage(studentId: string, text: string) {
    await navigator.clipboard.writeText(text)
    setCopiedId(studentId)
    setTimeout(() => setCopiedId(null), 2000)
    toast.success('클립보드에 복사됐습니다')
  }

  async function sendOne(m: SmsMessage) {
    // 확정 판정 — 화면 값(nowTick)은 최대 10초 뒤처지므로 보낼 때 다시 잰다
    if (scheduleEnabled && (!scheduleDate || !scheduleTime || isSchedulePastAt(scheduleDate, scheduleTime, Date.now()))) {
      toast.error('예약 시간은 현재 시간 이후로 설정해주세요')
      return
    }
    if (templateStale) { toast.error('공통 문구를 학생별 문자에 적용해 주세요'); return }
    const keys = selectedRecipients[m.student_id] ?? new Set()
    if (!m.message.trim()) {
      toast.error(`${m.student_name}: 문자 내용을 입력해주세요`)
      return
    }
    const targets = (Array.from(keys) as RecipientKey[])
      .map((k) => {
        const phone = k === 'mother' ? m.mother_phone : k === 'father' ? m.father_phone : m.phone
        return phone ? { studentId: m.student_id, studentName: m.student_name, recipientLabel: RECIPIENT_LABEL[k], phone, message: m.message } : null
      })
      .filter(Boolean)

    if (targets.length === 0) {
      toast.error(`${m.student_name}: 수신자를 선택해주세요`)
      return
    }

    setSendStatus((prev) => ({ ...prev, [m.student_id]: 'sending' }))
    setSendError((prev) => { const n = { ...prev }; delete n[m.student_id]; return n })

    await runOrReport(async () => {
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targets, weekId, scheduledDate: buildScheduledDate() }),
      })
      const results = await res.json()
      if (!res.ok || !Array.isArray(results) || results.length !== targets.length ||
          results.some(r => typeof r?.success !== 'boolean')) throw new Error()
      const allSuccess = results.every((r: { success: boolean }) => r.success)

      if (allSuccess) {
        setScheduled(prev => ({...prev,[m.student_id]:scheduleEnabled}))
        setSendStatus((prev) => ({ ...prev, [m.student_id]: 'success' }))
        qc.invalidateQueries({ queryKey: ['message-logs'] })
        qc.invalidateQueries({ queryKey: ['message-logs-infinite'] })
      } else {
        const failedResults = results.filter(r => !r.success)
        const sent = [...keys].filter(key => results.some(r => r.success && r.recipientLabel === RECIPIENT_LABEL[key]))
        if (sent.length) {
          void qc.invalidateQueries({queryKey: ['message-logs']})
          void qc.invalidateQueries({queryKey: ['message-logs-infinite']})
          setDelivered(prev => ({...prev,[m.student_id]:[...(prev[m.student_id] ?? []),...sent]}))
          setSelectedRecipients(prev => ({...prev,[m.student_id]:new Set([...keys].filter(key => !sent.includes(key)))}))
        }
        const errorMsg = failedResults[0]?.error ?? '발송 실패'
        setSendStatus((prev) => ({ ...prev, [m.student_id]: 'error' }))
        setSendError((prev) => ({ ...prev, [m.student_id]: errorMsg }))
      }
    }, () => {
      setSendStatus((prev) => ({ ...prev, [m.student_id]: 'error' }))
      setSendError((prev) => ({ ...prev, [m.student_id]: '처리 결과 미확인 · 재발송 전 문자 내역을 확인하세요.' }))
    })
  }

  async function sendAll() {
    // 확정 판정 — 화면 값(nowTick)은 최대 10초 뒤처지므로 보낼 때 다시 잰다
    if (scheduleEnabled && (!scheduleDate || !scheduleTime || isSchedulePastAt(scheduleDate, scheduleTime, Date.now()))) {
      toast.error('예약 시간은 현재 시간 이후로 설정해주세요')
      return
    }

    if (templateStale) { toast.error('공통 문구를 학생별 문자에 적용해 주세요'); return }
    const pending = sendableMessages
    if (pending.length === 0) return

    const totalTargets = targetCount
    const confirmed = await confirmAction(
      `${pending.length}명 ${totalTargets}건에게 ${scheduleEnabled ? '예약 발송' : '전체 발송'}하시겠습니까?`
    )
    if (!confirmed) return

    setSendingAll(true)
    for (const m of pending) {
      await sendOne(m)
    }
    setSendingAll(false)
  }

  return (
    <Sheet open={open} onOpenChange={value => { if (!value && (sending || aiGenerating)) return; void handleOpen(value) }}>
      <SheetTrigger asChild>
        {children ?? (
          <Button className="min-h-11" variant="outline">
            <MessageSquare className="mr-2 h-4 w-4" />문자 발송
          </Button>
        )}
      </SheetTrigger>

      <SheetContent className="admin-panel w-full sm:max-w-lg flex flex-col gap-0 p-0" showCloseButton={false}>
        {/* ── 헤더: 제목 + 재생성 + 프롬프트 ── */}
        <SheetHeader className="px-5 py-4 border-b shrink-0">
          <div className="flex items-center justify-between">
            <SheetTitle>{weekLabel ?? `${weekNumber}주차`} 문자 발송</SheetTitle>
            <div className="flex items-center gap-2">
              <SheetClose asChild>
                <ActionControl treatment="icon" disabled={sending || aiGenerating} aria-label="문자 발송 닫기" className="grid size-11 place-items-center rounded-xl p-1.5 hover:bg-muted transition-colors text-muted-foreground hover:text-muted-foreground">
                  <X className="h-4 w-4" />
                  <span className="sr-only">닫기</span>
                </ActionControl>
              </SheetClose>
            </div>
          </div>
        </SheetHeader>

        {loadError && <AlertMessage as="div" className="grid gap-3 p-5 text-sm">{loadError}
          <Button variant="outline" onClick={generate}>다시 불러오기</Button>
        </AlertMessage>}
        <fieldset disabled={sending || aiGenerating} className="m-0 min-h-0 min-w-0 flex-1 overflow-y-auto border-0 p-0">
        {messages.length > 0 && !loading && (
          <div className="border-b bg-card px-5 py-4">
            <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">공통 문자 템플릿</p>
                <p className="mt-0.5 text-xs text-muted-foreground">강사 메시지를 먼저 두고, 아래에 학생별 학습 데이터를 붙입니다.</p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={applyTemplate} disabled={sending || !templateMessage.trim()} className="h-8 text-xs">학생별 문자에 적용</Button>
                <Button variant="ghost" size="sm" onClick={generateWithAi} disabled={loading || sendingAll || aiGenerating || !templateMessage.trim()} className="h-8 text-xs">
                  {aiGenerating ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Sparkles className="mr-1.5 h-3.5 w-3.5" />}
                  AI로 다듬어 적용
                </Button>
              </div>
            </div>
            <Textarea
              aria-label="공통 문자 문구"
              value={templateMessage}
              onChange={(e) => setTemplateMessage(e.target.value)}
              placeholder="예) 오늘 수업에서는 지난주보다 문장 해석 흐름을 더 안정적으로 잡는 연습을 했습니다. 아래 개인 결과를 확인하고 부족한 부분만 복습해주세요."
              rows={4}
              className="resize-none text-sm"
            />
            {templateStale && <p role="status" className="mt-2 text-xs text-[var(--share-red)]">공통 문구가 바뀌었습니다. 학생별 문자에 적용한 뒤 발송해 주세요.</p>}
            <div className="mt-1.5 flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <span>적용하면 미발송 학생의 이름·날짜·개인 링크를 넣어 문자를 만듭니다.</span>
              <span style={{whiteSpace: 'nowrap'}} className={templateMessage.length > 90 ? 'text-amber-500' : ''}>{templateMessage.length}자</span>
            </div>

            <div className="mt-3 overflow-hidden rounded-lg border border-gray-200 bg-card">
              <ActionControl treatment="surface"
                type="button"
                onClick={() => setPromptOpen((v) => !v)}
                className="flex w-full items-center justify-between px-3 py-2 text-xs text-muted-foreground transition-colors hover:bg-[var(--control-bg)]"
              >
                <span className="flex flex-wrap items-center gap-1.5">
                  문자 프롬프트 수정
                  {isPromptModified && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">미저장</span>
                  )}
                </span>
                {promptOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </ActionControl>

              {promptOpen && (
                <div className="border-t border-gray-200">
                  <div className="border-b border-gray-100 px-3 py-2">
                    <p className="text-[11px] text-muted-foreground">AI로 다듬기부터 적용됩니다. 저장 후 바로 생성해도 최신 프롬프트를 사용합니다.</p>
                  </div>
                  <Textarea
                    value={promptText}
                    onChange={(e) => setPromptText(e.target.value)}
                    className="min-h-[220px] resize-y rounded-none border-0 bg-muted font-mono text-xs leading-relaxed focus-visible:ring-0"
                    spellCheck={false}
                  />
                  <div className="sticky bottom-0 flex justify-between border-t border-gray-200 bg-card px-3 py-2">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setPromptText(SMS_RULES)}
                      className="h-7 text-xs text-muted-foreground hover:text-muted-foreground"
                    >
                      <RotateCcw className="mr-1 h-3 w-3" />
                      기본값으로 되돌리기
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => savePrompt.mutate(promptText)}
                      disabled={savePrompt.isPending || !isPromptModified}
                      className="h-7 text-xs"
                    >
                      <Save className="mr-1 h-3 w-3" />
                      저장
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── 예약 발송 토글 ── */}
        {messages.length > 0 && !loading && (
          <div className="px-5 py-2.5 border-b bg-card shrink-0 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <Checkbox
                checked={scheduleEnabled}
                onCheckedChange={(v) => setScheduleEnabled(!!v)}
              />
              <span className="text-xs font-medium text-foreground">예약 발송</span>
            </label>
            {scheduleEnabled && (
              <div className="flex flex-wrap gap-2">
                <FieldInput
                  aria-label="예약 날짜" type="date"
                  value={scheduleDate}
                  min={new Date().toISOString().slice(0, 10)}
                  onChange={(e) => setScheduleDate(e.target.value)}
                  className="flex-1 rounded-xl border border-input bg-card px-3 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                />
                <NativeSelect aria-label="예약 시간"
                  value={scheduleTime}
                  onChange={(e) => setScheduleTime(e.target.value)}
                  className="flex-1 rounded-xl border border-input bg-card px-3 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {TIME_OPTIONS.map((t) => <option key={t} value={t}>{t}</option>)}
                </NativeSelect>
              </div>
            )}
            {scheduleEnabled && isSchedulePast && (
              <p className="ml-6 text-xs text-red-500">현재 시간 이후로 설정해주세요</p>
            )}
          </div>
        )}

        {/* ── 빠른 선택 (메시지 있을 때만) ── */}
        {messages.length > 0 && !loading && (
          <div className="flex items-center gap-1.5 px-5 py-2.5 border-b bg-muted shrink-0">
            <span className="text-xs text-muted-foreground mr-1 shrink-0">전체 선택</span>
            {(['mother', 'father', 'student'] as RecipientKey[]).map((key) => {
              const { total } = typeStats[key]
              if (total === 0) return null
              const state = typeCheckState(key)
              return (
                <ActionControl treatment="surface"
                  key={key}
                  onClick={() => toggleType(key)}
                  className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                    state === true ? 'border-primary bg-primary/10 text-primary'
                    : state === 'indeterminate' ? 'border-primary/50 bg-primary/5 text-primary/70'
                    : 'border-gray-200 bg-card text-muted-foreground hover:border-gray-300'
                  }`}
                >
                  <span className={`flex h-3 w-3 items-center justify-center rounded-sm border ${
                    state === true ? 'border-primary bg-primary' : state === 'indeterminate' ? 'border-primary/50 bg-primary/10' : 'border-gray-300'
                  }`}>
                    {state === true && <span className="block h-1.5 w-1.5 rounded-sm bg-card" />}
                    {state === 'indeterminate' && <span className="block h-px w-2 bg-primary/70" />}
                  </span>
                  {RECIPIENT_LABEL[key]}
                  <span className={state ? 'text-primary/60' : 'text-muted-foreground'}>{total}</span>
                </ActionControl>
              )
            })}
          </div>
        )}

        {/* ── 메시지 목록 ── */}
        <div>
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-muted-foreground">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              <p className="text-sm">{aiGenerating ? 'AI가 학생 데이터로 문자를 작성하고 있습니다...' : '학생별 데이터를 불러오고 있습니다...'}</p>
            </div>
          ) : loadError ? null : messages.length === 0 ? (
            <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">채점 완료된 학생이 없습니다</div>
          ) : (
            <div className="divide-y">
              {messages.map((m) => {
                const status = sendStatus[m.student_id] ?? 'idle'
                const error = sendError[m.student_id]
                const keys = selectedRecipients[m.student_id] ?? new Set()
                const PHONES: { key: RecipientKey; phone: string | null }[] = [
                  { key: 'mother', phone: m.mother_phone },
                  { key: 'father', phone: m.father_phone },
                  { key: 'student', phone: m.phone },
                ]
                const available = PHONES.filter((p) => !!p.phone)
                return (
                  <div key={m.student_id} className={`px-5 py-4 space-y-2.5 ${status === 'success' ? 'bg-muted' : status === 'error' ? 'bg-destructive/5' : ''}`}>
                    {/* 학생명 + 발송 상태 + 수신자 선택 */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-2 pt-0.5">
                        <span className="font-medium text-foreground text-sm">{m.student_name}</span>
                        {status === 'success' && (
                          <span className="flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                            <Check className="h-3 w-3" />{scheduled[m.student_id] ? '예약 완료' : '발송 완료'}
                          </span>
                        )}
                        {status === 'error' && (
                          <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-600">
                            <XCircle className="h-3 w-3" />{delivered[m.student_id]?.length ? '일부 실패' : error?.startsWith('처리 결과 미확인') ? '확인 필요' : '발송 실패'}
                          </span>
                        )}
                      </div>
                      {available.length === 0 ? (
                        <span className="text-xs text-red-400">번호 없음</span>
                      ) : (
                        <div className="flex flex-wrap gap-x-3 gap-y-1.5 justify-end">
                          {available.map((p) => (
                            <label key={p.key} className="flex items-center gap-1.5 cursor-pointer select-none">
                              <Checkbox
                                checked={keys.has(p.key)}
                                onCheckedChange={() => toggleRecipient(m.student_id, p.key)}
                                disabled={status === 'success' || delivered[m.student_id]?.includes(p.key)}
                                className="h-3.5 w-3.5"
                              />
                              <span className="text-xs font-medium text-foreground">{RECIPIENT_LABEL[p.key]}</span>
                              <span className="text-xs text-muted-foreground">{p.phone}{delivered[m.student_id]?.includes(p.key) ? ' · 처리 완료' : ''}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    <Textarea
                      aria-label={`${m.student_name} 발송 내용`}
                      value={m.message}
                      onChange={(e) => updateMessage(m.student_id, e.target.value)}
                      rows={5}
                      className="text-sm resize-none"
                      disabled={status === 'success'}
                    />

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`text-xs ${m.message.length > 90 ? 'text-amber-500' : 'text-muted-foreground'}`}>
                        {m.message.length}자{m.message.length > 90 && ' (장문 LMS)'}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {error && <AlertMessage as="span" className="text-xs text-destructive">{error}</AlertMessage>}
                        <Button size="sm" variant="outline" onClick={() => copyMessage(m.student_id, m.message)} className="h-7 text-xs" disabled={status === 'success'}>
                          {copiedId === m.student_id ? <><Check className="mr-1 h-3 w-3 text-green-600" />복사됨</> : <><Copy className="mr-1 h-3 w-3" />복사</>}
                        </Button>
                        <Button
                          size="sm"
                          onClick={async () => {
                            if (await confirmAction(m.student_name + ' 학생 관련 문자 ' + keys.size + '건을 ' + (scheduleEnabled ? scheduleDate + ' ' + scheduleTime + '에 예약' : '지금 발송') + '할까요?')) void sendOne(m)
                          }}
                          variant="action"
                          disabled={templateStale || !m.message.trim() || keys.size === 0 || status === 'sending' || status === 'success' || (scheduleEnabled && (!scheduleDate || !scheduleTime || isSchedulePast))}
                          className={`h-7 text-xs ${status === 'success' ? 'bg-green-500 hover:bg-green-500 text-white' : ''}`}
                        >
                          {status === 'sending' && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                          {status === 'success' && <Check className="mr-1 h-3 w-3" />}
                          {(status === 'idle' || status === 'error') && <Send className="mr-1 h-3 w-3" />}
                          {status === 'sending' ? '처리 중' : status === 'success' ? (scheduled[m.student_id] ? '예약 완료' : '발송 완료') : scheduleEnabled ? '예약' : '발송'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
        </fieldset>
        {messages.length > 0 && <footer aria-label="최종 발송" className="shrink-0 space-y-2 border-t border-border bg-background px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between gap-3">
            <div><p className="text-sm font-semibold">학생 {sendableMessages.length}명 · 수신자 {targetCount}건</p><p className="mt-1 text-xs text-muted-foreground">{scheduleEnabled ? `예약 ${scheduleDate} ${scheduleTime}` : '즉시 발송'}{sentCount > 0 ? ` · 처리 완료 ${sentCount}명 제외` : ''}</p></div>
            <Button variant="action" onClick={sendAll} disabled={templateStale || !hasSendableMessage || loading || sending || aiGenerating || (scheduleEnabled && (!scheduleDate || !scheduleTime || isSchedulePast))}>{sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}{sending ? '발송 중…' : scheduleEnabled ? '예약 발송' : '전체 발송'}</Button>
          </div>
        </footer>}
      </SheetContent>
    </Sheet>
  )
}
