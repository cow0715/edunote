'use client'
import { AlertMessage } from '@/components/ui/interaction'
import { NativeSelect } from '@/components/ui/native-select'

import { useState, useMemo } from 'react'
import { MessageSquare, Search, BookOpen, ChevronRight, ChevronDown, CalendarCheck } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useInfiniteMessageLogs, MessageLog } from '@/hooks/use-message-logs'
import { BroadcastDialog } from '@/components/messages/broadcast-dialog'
import { ClinicSmsSheet } from '@/components/messages/clinic-sms-sheet'
import { SmsSheet } from '@/components/grade/sms-sheet'
import { useQuery } from '@tanstack/react-query'

type TodayWeek = {
  id: string
  week_number: number
  display_label?: string
  start_date: string
  class_id: string
  class: { id: string; name: string; teacher_id: string }
}

type TodayClinicSms = {
  groups: {class_id:string;name:string;time:string}[]
}

function getLocalDate(daysFromToday = 0) {
  const d = new Date()
  d.setDate(d.getDate() + daysFromToday)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function formatRelative(dateStr: string) {
  const now = new Date()
  const d = new Date(dateStr)
  const diffMs = now.getTime() - d.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  const diffHour = Math.floor(diffMs / 3600000)
  const diffDay = Math.floor(diffMs / 86400000)

  if (diffMin < 60) return `${diffMin}분 전`
  if (diffHour < 24) return `${diffHour}시간 전`
  if (diffDay === 1) return '어제'
  if (diffDay < 7) return `${diffDay}일 전`
  return d.toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })
}

function getDateGroupKey(dateStr: string) {
  const now = new Date()
  const d = new Date(dateStr)
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const yesterdayStart = new Date(todayStart.getTime() - 86400000)
  const weekStart = new Date(todayStart.getTime() - todayStart.getDay() * 86400000)
  const lastWeekStart = new Date(weekStart.getTime() - 7 * 86400000)
  const itemDate = new Date(d.getFullYear(), d.getMonth(), d.getDate())

  if (itemDate >= todayStart) return '오늘'
  if (itemDate >= yesterdayStart) return '어제'
  if (itemDate >= weekStart) return '이번 주'
  if (itemDate >= lastWeekStart) return '지난 주'
  return d.toLocaleDateString('ko-KR', { year: 'numeric', month: 'long' })
}

function formatClinicDate(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString('ko-KR', { month: 'numeric', day: 'numeric', weekday: 'short' })
}

function TodayClasses() {
  const { data: weeks = [], isLoading } = useQuery<TodayWeek[]>({
    queryKey: ['weeks-today'],
    queryFn: () => fetch('/api/weeks/today').then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  })

  if (isLoading) return (
    <div className="grid min-w-0 grid-cols-2 gap-2 sm:max-w-[328px]">
      {[1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}
    </div>
  )

  if (weeks.length === 0) return (
    <p className="text-sm text-muted-foreground">오늘은 수업이 없어요.</p>
  )

  return (
    <div className="flex flex-wrap gap-2">
      {weeks.map((w) => (
        <SmsSheet key={w.id} weekId={w.id} weekNumber={w.week_number} weekLabel={w.display_label}>
          <div className="flex items-center gap-3 rounded-xl bg-card border border-border shadow-none px-4 py-3 cursor-pointer hover:bg-[var(--control-bg)] transition-colors">
            <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50">
              <BookOpen className="h-4 w-4 text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-900">{w.class.name}</p>
              <p className="text-xs text-gray-400">{w.display_label ?? `${w.week_number}주차`}</p>
            </div>
          </div>
        </SmsSheet>
      ))}
    </div>
  )
}

function ClinicShortcut({ date, label }: { date: string; label: string }) {
  const { data, isLoading } = useQuery<TodayClinicSms>({
    queryKey: ['clinic-sms', date],
    queryFn: async () => {
      const res = await fetch(`/api/clinic/sms?date=${encodeURIComponent(date)}`)
      if (!res.ok) throw new Error((await res.json()).error ?? '클리닉 문자 대상 조회 실패')
      return res.json()
    },
    staleTime: 5 * 60 * 1000,
  })

  if (isLoading) return <div className="h-16 w-40 animate-pulse rounded-xl bg-gray-100" />
  if (!data?.groups.length) return null

  return data.groups.map(group=>(
    <ClinicSmsSheet key={group.class_id} date={date} classId={group.class_id} classNameLabel={group.name}>
      <div className="flex items-center gap-3 rounded-xl bg-card border border-border shadow-none px-4 py-3 cursor-pointer hover:bg-[var(--control-bg)] transition-colors">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-blue-50">
          <CalendarCheck className="h-4 w-4 text-blue-600" />
        </div>
        <div>
          <p className="text-sm font-semibold text-gray-900">{label} 클리닉 · {group.name}</p>
          <p className="text-xs text-gray-400">
            {formatClinicDate(date)} · {group.time}
          </p>
        </div>
      </div>
    </ClinicSmsSheet>
  ))
}

function ClinicShortcuts() {
  return (
    <>
      <ClinicShortcut date={getLocalDate()} label="오늘" />
      <ClinicShortcut date={getLocalDate(1)} label="내일" />
    </>
  )
}

function MessageItem({ log }: { log: MessageLog }) {
  return (
    <div className="bg-card px-4 py-4 sm:px-5">
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-semibold text-primary">
          {log.student?.name[0]}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="font-medium text-gray-900 text-sm">{log.student?.name}</span>
            {log.week ? (
              <span className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                {log.week.class?.name} {log.week.display_label ?? `${log.week.week_number}주차`}
              </span>
            ) : (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-600">
                {log.message_type==='clinic'?'클리닉':log.message_type==='broadcast'?'공지':log.message_type==='mock_exam_report'?'모의고사':log.message_type==='report_card'?'성적표':'문자'}
              </span>
            )}
            <span className="text-xs text-muted-foreground">{log.recipient_label} · {log.status==='failed'?'요청 실패':log.status==='unknown'?'결과 확인 필요':log.status==='scheduled'?'예약 접수':log.recipient_label?'문자 접수':'기존 기록'}{log.scheduled_at&&' · '+new Date(log.scheduled_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul'})}</span>
            <span className="text-xs text-muted-foreground ml-auto">{formatRelative(log.sent_at)}</span>
          </div>
          <p className="whitespace-pre-wrap wrap-anywhere text-sm text-[var(--share-body2)] leading-relaxed">{log.message}</p>
        </div>
      </div>
    </div>
  )
}

export default function MessagesPage() {
  const { data, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteMessageLogs()
  const [search, setSearch] = useState('')
  const [classFilter, setClassFilter] = useState('')

  const allLogs = useMemo(() => data?.pages.flatMap((p) => p.logs) ?? [], [data?.pages])

  const classNames = useMemo(() => {
    const names = new Set<string>()
    allLogs.forEach((log) => {
      if (log.week?.class?.name) names.add(log.week.class.name)
    })
    return Array.from(names).sort()
  }, [allLogs])

  const filtered = allLogs.filter((log) => {
    if (search) {
      const s = search.toLowerCase()
      if (
        !log.student?.name.toLowerCase().includes(s) &&
        !log.week?.class?.name.toLowerCase().includes(s) &&
        !log.message.toLowerCase().includes(s)
      ) return false
    }
    if (classFilter && log.week?.class?.name !== classFilter) return false
    return true
  })

  const grouped = useMemo(() => {
    const keyOrder: string[] = []
    const groupMap = new Map<string, MessageLog[]>()
    for (const log of filtered) {
      const key = getDateGroupKey(log.sent_at)
      if (!groupMap.has(key)) {
        groupMap.set(key, [])
        keyOrder.push(key)
      }
      groupMap.get(key)!.push(log)
    }
    return keyOrder.map((key) => ({ key, logs: groupMap.get(key)! }))
  }, [filtered])

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-page font-bold text-foreground">메시지</h1><p className="mt-1 text-sm text-muted-foreground">일반·클리닉 문자 내역</p><p><a className="inline-flex min-h-11 items-center text-sm font-semibold text-primary" href="/notifications?view=history">알림 관리 · 발송 이력<ChevronRight className="size-4" aria-hidden/></a></p>

        </div>
        <BroadcastDialog />
      </div>

      {/* 발송 바로가기 */}
      <div className="mb-4 rounded-panel bg-card p-4">
        <p className="mb-2 text-sm font-semibold text-foreground">발송 바로가기</p>
        <div className="flex flex-wrap gap-2">
          <ClinicShortcuts />
          <TodayClasses />
        </div>
      </div>

      {/* 검색 + 필터 */}
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-0 max-w-lg flex-[1_1_16rem]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
          <Input
            aria-label="학생명, 수업명, 내용 검색" placeholder="학생명, 수업명, 내용 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="min-h-12 border-transparent bg-card pl-9"
          />
        </div>
        {classNames.length > 0 && (
          <NativeSelect
            aria-label="메시지 수업 필터"
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="min-h-12 max-w-full rounded-xl bg-muted px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            <option value="">전체 반</option>
            {classNames.map((name) => (
              <option key={name} value={name}>{name}</option>
            ))}
          </NativeSelect>
        )}
      </div>

      {isError&&<AlertMessage as="div" className="mb-4 flex flex-wrap items-center gap-3 text-sm">문자 내역을 불러오지 못했어요.
        <Button variant="outline" onClick={()=>void refetch()}>다시 조회</Button>
      </AlertMessage>}
      {(search||classFilter)&&<div className="mb-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <span role="status">불러온 {allLogs.length}건 중 {filtered.length}건</span>
        <Button variant="ghost" onClick={()=>{setClassFilter('');setSearch('')}}>검색 초기화</Button>
      </div>}
      {isError&&!data?null:isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-gray-100" />
          ))}
        </div>
      ) : filtered.length === 0 && !hasNextPage ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-gray-400">
          <MessageSquare className="h-10 w-10 text-gray-200" />
          <p className="text-sm">{search||classFilter?'조건에 맞는 메시지가 없어요.':'발송된 메시지가 없어요.'}</p>
        </div>
      ) : (
        <div className="space-y-8">
          {grouped.map(({ key, logs }) => (
            <div key={key}>
              <p className="mb-2 text-sm font-semibold text-[var(--share-body2)]">{key}</p>
              <div className="divide-y overflow-hidden rounded-[20px]">
                {logs.map((log) => <MessageItem key={log.id} log={log} />)}
              </div>
            </div>
          ))}

          {hasNextPage && (
            <div className="flex justify-center pt-2 pb-4">
              <Button
                variant="outline"
                onClick={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                className="gap-2"
              >
                <ChevronDown className="h-4 w-4" />
                {isFetchingNextPage ? '불러오는 중…' : filtered.length ? '더 보기' : '이전 내역에서 계속 찾기'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
