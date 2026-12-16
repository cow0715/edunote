'use client'

import { CoursePanel, VocabControls } from '@/components/course/course-panel'
import { use, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Printer, Settings, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useGradeData } from '@/hooks/use-grade'
import { GradeGrid } from '@/components/grade/grade-grid'
import { SmsSheet } from '@/components/grade/sms-sheet'
import { SettingsEditContext, type SettingsEditState } from '@/components/grade/settings-edit-state'
import { UnsavedChangesGuard } from '@/components/grade/unsaved-changes-guard'
import { AttendanceManager } from '@/components/attendance/attendance-manager'
import { AnswerSheetUploader } from '@/components/grade/answer-sheet-uploader'
import { QuestionTypeEditor } from '@/components/grade/question-type-editor'
import { VocabWordSetup } from '@/components/grade/vocab-word-setup'
import { useWeek, useWeeks, useUpdateWeek } from '@/hooks/use-weeks'
import { useClass, useClassPeriods } from '@/hooks/use-classes'
import { useClassStudents } from '@/hooks/use-students'
import { ClassStudent } from '@/lib/types'
import { buildWeekDisplayMap } from '@/lib/class-periods'
import { generateSessionDates } from '@/lib/schedule'

interface WeekFormValues {
  start_date: string
  vocab_total: number
  homework_total: number
}

export default function WeekDetailPage({ params, view = 'home' }: { view?: 'home'|'records'|'settings'; params: Promise<{ classId: string; weekId: string }> }) {
  const { classId, weekId } = use(params)
  const requested = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('tab')
  const standalone = view !== 'home' || ['work','mock','vocab'].includes(requested??'')
  const base = '/dashboard/'+classId+'/weeks/'+weekId
  const [settingsOpen, setSettingsOpen] = useState(standalone)
  const { data: week, isLoading, isError, refetch } = useWeek(weekId)
  const { data: weeks = [] } = useWeeks(classId)
  const { data: cls } = useClass(classId)
  const { data: periods = [] } = useClassPeriods(classId)
  const { data: classStudents = [] } = useClassStudents(classId, true)
  const { data: gradeData } = useGradeData(weekId)
  const updateWeek = useUpdateWeek(weekId)

  const legacy = !!cls?.archived_at
  const [activeTab, setActiveTab] = useState(view === 'records' ? 'attendance' : requested === 'work' ? 'sheets' : requested === 'mock' ? 'mock' : requested === 'vocab' ? 'vocab-words' : 'basic')
  const recording = !legacy && ['attendance','sheets','questions','add','history'].includes(activeTab)
  const dialogName = recording ? '수업 기록' : '설정'
  const [panelStates, setPanelStates] = useState<Record<string, SettingsEditState>>({})
  const reportPanel = useCallback((panel: string, state: SettingsEditState) => {
    setPanelStates(previous => previous[panel]?.dirty === state.dirty && previous[panel]?.busy === state.busy ? previous : { ...previous, [panel]: state })
  }, [])
  const childDirty = Object.values(panelStates).some(panel => panel.dirty)
  const childBusy = Object.values(panelStates).some(panel => panel.busy)

  const { register, handleSubmit, reset, formState: { isDirty } } = useForm<WeekFormValues>()

  const seenWeek = useRef<typeof week>(undefined)
  const [basicError, setBasicError] = useState<string | null>(null)
  useEffect(() => {
    if (seenWeek.current === week) return
    seenWeek.current = week
    if (week && !isDirty) {
      reset({
        start_date: week.start_date ?? '',
        vocab_total: week.vocab_total,
        homework_total: week.homework_total,
      })
    }
  }, [week, reset, isDirty])

  async function onSubmit(values: WeekFormValues) {
    setBasicError(null)
    try {
      await updateWeek.mutateAsync({
        start_date: values.start_date,
        vocab_total: week?.vocab_total ?? 0,
        reading_total: week?.reading_total ?? 0,
        homework_total: Number(values.homework_total),
      })
      reset(values)
    } catch (error) { setBasicError(error instanceof Error ? error.message : '기본 정보를 저장하지 못했습니다.') }
  }

  function handleTabChange(value: string) {
    if (!updateWeek.isPending && !childBusy) setActiveTab(value)
    // forceMount keeps each tab's edits intact; only closing discards them.
  }

  function changeSettingsOpen(open: boolean) {
    if (updateWeek.isPending || childBusy) return
    if (!open && (isDirty || childDirty) && !window.confirm(dialogName+'에 저장하지 않은 변경이 있습니다. 변경을 버리고 닫을까요?')) return
    if (!open) { reset(); setActiveTab('basic') }
    setSettingsOpen(open)
  }

  if (isLoading) return <div className="h-8 w-48 animate-pulse rounded bg-gray-100" />
  if (isError && !week) return <div role="alert" className="rounded-[20px] bg-card p-6"><p className="text-sm">주차 정보를 불러오지 못했습니다.</p><Button variant="outline" className="mt-3" onClick={() => void refetch()}>다시 시도</Button></div>
  if (!week) return <p className="text-sm text-gray-500">주차 정보를 찾을 수 없습니다</p>

  const weekDisplaySource = weeks.length > 0 ? weeks : [week]
  const weekDisplay = buildWeekDisplayMap(weekDisplaySource, periods).get(week.id)?.displayLabel ?? `${week.week_number}주차`
  const scheduledDates = cls && (cls.schedule_days?.length ?? 0) > 0
    ? (() => {
        const base = generateSessionDates(cls.start_date, cls.end_date, cls.schedule_days)
        if (week.start_date && !base.includes(week.start_date)) {
          return [...base, week.start_date].sort()
        }
        return base
      })()
    : undefined

  const editor = (
          <Tabs value={activeTab} onValueChange={handleTabChange} className="min-h-0 min-w-0 flex-1 gap-0">
            <div className="shrink-0 overflow-x-auto border-b px-5 pb-3"><TabsList className="w-max min-w-full">
              {recording ? <>
                <TabsTrigger value="attendance" className="flex-1">출결{panelStates.attendance?.dirty ? ' · 미저장' : ''}</TabsTrigger>
                <TabsTrigger value="sheets" className="flex-1">숙제지 받기</TabsTrigger>
                <TabsTrigger value="questions" className="flex-1">질문 답변</TabsTrigger>
                <TabsTrigger value="add" className="flex-1">자료·링크 공유</TabsTrigger>
                <TabsTrigger value="history" className="flex-1">등록 내역</TabsTrigger>
              </> : <>
              <TabsTrigger value="basic" className="flex-1">기본 정보{isDirty ? ' · 미저장' : ''}</TabsTrigger>
              {legacy && <TabsTrigger value="attendance" className="flex-1">출결{panelStates.attendance?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              {legacy && <TabsTrigger value="answer-sheet" className="flex-1">시험 자료{panelStates.upload?.dirty || panelStates['answer-review']?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              <TabsTrigger value="vocab-words" className="flex-1">단어 시험{panelStates.vocab?.dirty ? ' · 미저장' : ''}</TabsTrigger>
              {legacy && <TabsTrigger value="question-types" className="flex-1">문항·정답{panelStates.questions?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              <TabsTrigger value="mock" className="flex-1">모의고사</TabsTrigger>
              </>}
            </TabsList></div>
            <div className="min-h-0 min-w-0 flex-1 overflow-auto overscroll-contain px-3 py-4 sm:px-5">
            {recording && <div hidden={activeTab==='attendance'} className="mx-auto max-w-4xl">
              <CoursePanel classId={classId} weekId={weekId} tab="work" />
            </div>}
            {!recording && <TabsContent value="basic" forceMount className="data-[state=inactive]:hidden mx-auto max-w-4xl space-y-4">
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                {basicError && <p role="alert" className="text-sm text-[var(--share-red)]">{basicError} · 입력은 유지됩니다.</p>}
                <div className="space-y-2">
                  <Label htmlFor="start_date">수업일</Label>
                  <Input id="start_date" type="date" className="w-48" {...register('start_date')} />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>단어 시험</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex h-9 w-24 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
                        {week.vocab_total}
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => handleTabChange('vocab-words')}>단어 시험에서 변경<ChevronRight className="size-3.5" /></Button>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {legacy ? <><Label>진단평가</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex h-9 w-24 items-center justify-center rounded-xl bg-muted text-sm font-semibold text-foreground">
                        {week.reading_total}
                      </div>
                      <Button type="button" variant="ghost" size="sm" onClick={() => handleTabChange('question-types')}>문항·정답 확인<ChevronRight className="size-3.5" /></Button>
                    </div>
</> : <>
                      <Label>모의고사</Label>
                      <Button type="button" variant="outline" size="sm" onClick={() => handleTabChange('mock')}>시험 등록 · 결과 확인<ChevronRight className="size-3.5" /></Button>
                    </>}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="homework_total">숙제 총 개수</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="homework_total"
                        type="number"
                        min={0}
                        className="w-24"
                        {...register('homework_total', { valueAsNumber: true })}
                      />
                      <span className="text-sm text-gray-400">개</span>
                    </div>
                  </div>
                </div>
                <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t bg-background py-3">
                  <p role="status" className="text-xs text-muted-foreground">{isDirty ? '기본 정보 미저장' : '기본 정보 변경 없음'}</p>
                  <Button type="submit" variant="action" disabled={updateWeek.isPending || !isDirty}>
                    {updateWeek.isPending ? '저장 중...' : '기본 정보 저장'}
                  </Button>
                </div>
              </form>

            </TabsContent>}
            {(legacy || recording) && <TabsContent value="attendance" forceMount className="data-[state=inactive]:hidden mx-auto max-w-4xl">
              <div className="border-t border-gray-100 pt-4">
                <div className="mb-3">
                  <h3 className="text-sm font-bold text-gray-900">출결</h3>
                  <p className="mt-0.5 text-xs text-gray-400">수업일 기준 출석/지각/결석을 함께 관리합니다.</p>
                </div>
                <AttendanceManager
                  recordedStudentIds={(gradeData?.classStudents ?? []).map((student: { student_id: string }) => student.student_id)}
                  classId={classId}
                  classStudents={classStudents as ClassStudent[]}
                  defaultDate={week.start_date ?? undefined}
                  scheduledDates={scheduledDates}
                />
              </div>
            </TabsContent>}

            {legacy && <TabsContent value="answer-sheet" forceMount className="data-[state=inactive]:hidden pt-4 space-y-0">
              <AnswerSheetUploader autoAnalyze
                weekId={weekId}
                savedFilePath={week?.answer_sheet_path}
                readingTotal={week?.reading_total}
              />
              <div className="flex justify-end border-t py-3">
                <Button variant="outline" size="sm"
                  type="button"
                  onClick={() => window.open(`/dashboard/${classId}/weeks/${weekId}/answer-sheet/print`, '_blank')}
                >
                  <Printer className="size-4" />답안지 인쇄
                </Button>
              </div>
            </TabsContent>}

            {!recording && <TabsContent value="vocab-words" forceMount className="data-[state=inactive]:hidden pt-4">
              <VocabControls classId={classId} weekId={weekId} visible={week.vocab_list_public} reload={refetch} />
              <VocabWordSetup weekId={weekId} />
            </TabsContent>}

            <TabsContent value="mock" className="pt-4">
              <CoursePanel classId={classId} weekId={weekId} tab="mock" />
            </TabsContent>

            {legacy && <TabsContent value="question-types" forceMount className="data-[state=inactive]:hidden pt-4">
              <QuestionTypeEditor weekId={weekId} />
            </TabsContent>}

            </div>
          </Tabs>
  )
  if (standalone) return <div className="mx-auto w-full min-w-0 max-w-7xl">
    <UnsavedChangesGuard dirty={isDirty || childDirty} busy={updateWeek.isPending || childBusy} />
    <Link href={base} className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
      <ChevronRight className="size-4 rotate-180" />{cls?.name} · {weekDisplay} 홈
    </Link>
    <div className="my-5 flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{dialogName}</h1>
      {recording && <SmsSheet weekId={weekId} weekNumber={week.week_number} weekLabel={weekDisplay}/>}
    </div>
    <SettingsEditContext.Provider value={reportPanel}>
      <section className="min-w-0 rounded-xl border bg-card pt-4">{editor}</section>
    </SettingsEditContext.Provider>
  </div>
  return (
    <div>
      {/* Breadcrumb */}
      <div className="mb-6 flex items-center gap-1 text-sm text-gray-500">
        <Link href="/dashboard" className="hover:text-gray-700 transition-colors">
          수업 목록
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
        <Link href={`/dashboard/${classId}`} className="hover:text-gray-700 transition-colors">
          {cls?.name ?? '수업'}
        </Link>
        <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
        <span className="text-gray-900 font-medium">{weekDisplay}</span>
      </div>

      {/* 헤더 */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[23px] leading-[1.32] font-bold tracking-[-0.025em] text-foreground">{weekDisplay}</h1>
          <div className="mt-1 flex gap-3 text-xs text-gray-400">
            {week.start_date && <span>{new Date(week.start_date).toLocaleDateString('ko-KR')}</span>}
            {week.vocab_total > 0 && <span>단어 {week.vocab_total}개</span>}
            {week.homework_total > 0 && <span>숙제 {week.homework_total}개</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {!legacy ? <>
            <Button asChild><Link href={base+'/records'}>수업 기록</Link></Button>
            <Button variant="outline" asChild><Link href={base+'/settings'}><Settings className="size-4"/>설정</Link></Button>
          </> : <>
          <Button variant="outline" onClick={() => { reset({ start_date: week.start_date ?? '', vocab_total: week.vocab_total, homework_total: week.homework_total }); setBasicError(null); setSettingsOpen(true) }}>
            <Settings className="mr-2 h-4 w-4" />
            설정
          </Button>
          <SmsSheet weekId={weekId} weekNumber={week.week_number} weekLabel={weekDisplay} />
          </>}
        </div>
      </div>

      {/* 해설 미생성 복구 칩 — 업로드 중 끊겨 해설이 비어 있을 때만 나타남 */}

      {legacy ? <GradeGrid
        classId={classId}
        attendanceDate={week.start_date}
        key={weekId}
        weekId={weekId}
        vocabTotal={week.vocab_total}
        readingTotal={week.reading_total}
        homeworkTotal={week.homework_total}
        onOpenAttendance={() => { reset({ start_date: week.start_date ?? '', vocab_total: week.vocab_total, homework_total: week.homework_total }); setBasicError(null); setActiveTab('attendance'); setSettingsOpen(true) }}
      /> : <CoursePanel classId={classId} weekId={weekId} tab="results" />}

      {/* 설정 모달 */}
      <UnsavedChangesGuard dirty={settingsOpen && (isDirty || childDirty)} busy={settingsOpen && (updateWeek.isPending || childBusy)} />
      <SettingsEditContext.Provider value={reportPanel}>
      <Dialog open={settingsOpen} onOpenChange={changeSettingsOpen}>
        <DialogContent
          showCloseButton={false}
          className={`flex max-h-[90dvh] max-w-[95vw] flex-col gap-0 overflow-hidden p-0 ${activeTab === 'basic' ? 'h-auto sm:max-w-3xl' : recording || activeTab === 'attendance' ? 'h-[min(640px,90dvh)] sm:max-w-4xl' : 'h-[min(820px,90dvh)] sm:max-w-[98vw] xl:max-w-7xl'}`}
        >
          <DialogHeader className="shrink-0 px-5 pt-4 pb-3 text-left">
            <div className="flex items-center justify-between gap-3"><DialogTitle className="mr-auto">{weekDisplay} {dialogName}</DialogTitle>{recording && <SmsSheet weekId={weekId} weekNumber={week.week_number} weekLabel={weekDisplay} />}<Button variant="ghost" size="icon" aria-label={dialogName+' 닫기'} disabled={updateWeek.isPending || childBusy} onClick={() => changeSettingsOpen(false)}><X className="size-4" /></Button></div>
            <DialogDescription>{updateWeek.isPending || childBusy ? '처리 중입니다. 완료된 뒤 탭을 옮기거나 닫아 주세요.' : '탭마다 따로 저장합니다. 탭을 옮겨도 입력은 유지됩니다.'}</DialogDescription>
          </DialogHeader>

          {editor}
        </DialogContent>
      </Dialog>
      </SettingsEditContext.Provider>
    </div>
  )
}
