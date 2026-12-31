'use client'
import { AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { confirmAction } from '@/components/ui/confirm-action'

import {ActionForm} from '@/components/course/action-form'
import {AssignmentDestination} from '@/components/course/exam-sources'
import {WeekFiles} from '@/components/course/week-files'
import { CoursePanel, VocabControls } from '@/components/course/course-panel'
import { use, useEffect, useRef, useState } from 'react'
import {useSearchParams} from 'next/navigation'
import Link from 'next/link'
import { ChevronRight, Printer, Settings, X } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { HomeworkTaskFields } from '@/components/course/homework-task-fields'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useGradeData } from '@/hooks/use-grade'
import { GradeGrid } from '@/components/grade/grade-grid'
import { SettingsEditContext, useSettingsPanels } from '@/components/grade/settings-edit-state'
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
  const requested = useSearchParams()?.get('tab')
  const recordTabs = ['attendance','sheets','questions','add','history']
  const prepTabs = ['basic','mock','vocab-words','materials']
  const recordTab = requested === 'work' ? 'sheets' : requested
  const prepTab = requested === 'vocab' ? 'vocab-words' : requested
  const recordsView = view === 'records' || requested === 'work' || (view === 'home' && recordTabs.includes(recordTab ?? ''))
  const standalone = view !== 'home' || recordsView || prepTabs.includes(prepTab ?? '')
  const base = '/dashboard/'+classId+'/weeks/'+weekId
  const [settingsOpen, setSettingsOpen] = useState(standalone)
  const { data: week, isLoading, isError, refetch } = useWeek(weekId)
  const { data: weeks = [] } = useWeeks(classId)
  const { data: cls } = useClass(classId)
  const { data: periods = [] } = useClassPeriods(classId)
  const { data: classStudents = [] } = useClassStudents(classId, true)
  const { data: gradeData } = useGradeData(weekId)
  const updateWeek = useUpdateWeek(weekId)

  const [taskText,setTaskText]=useState<string|null>(null)
  const taskList=(w:unknown)=>(w as {course_tasks?:string[]}|undefined)?.course_tasks?.join('\n')??''
  const editedTasks=taskText!==null&&taskText!==taskList(week)
  const legacy = !!cls?.archived_at
  const initialTab = recordsView
    ? recordTabs.find(tab => tab === recordTab) ?? 'attendance'
    : prepTabs.find(tab => tab === prepTab) ?? 'basic'
  const [activeTab,setActiveTab]=useState(initialTab)
  const [previousTab,remember]=useState(initialTab)
  if(previousTab!==initialTab){remember(initialTab);setActiveTab(initialTab)}
  const [materialWeek, setMaterialWeek] = useState<string | null>(null)
  if (activeTab === 'materials' && materialWeek !== weekId) setMaterialWeek(weekId)
  const [mockWeek, setMockWeek] = useState<string | null>(null)
  if (activeTab === 'mock' && mockWeek !== weekId) setMockWeek(weekId)
  const recording = !legacy && recordTabs.includes(activeTab)
  const dialogName = recording ? '수업 기록' : legacy?'설정':'수업 준비'
  const {panelStates, reportPanel, dirty:childDirty, busy:childBusy} = useSettingsPanels()
  const dirtyLabel = (prefix: string) => Object.entries(panelStates).some(([key,state]) => key.startsWith(prefix) && state.dirty) ? ' · 미저장' : ''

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
    if(panelStates.weekTasks?.busy || updateWeek.isPending)return
    setBasicError(null)
    try {
      await updateWeek.mutateAsync({
        start_date: values.start_date,
        vocab_total: week?.vocab_total ?? 0,
        reading_total: week?.reading_total ?? 0,
        homework_total: week && taskList(week) ? week.homework_total : Number(values.homework_total),
      })
      reset(values)
    } catch (error) { setBasicError(error instanceof Error ? error.message : '기본 정보를 저장하지 못했습니다.') }
  }

  function handleTabChange(value: string) {
    if (updateWeek.isPending || childBusy) return
    setActiveTab(value)
    if (standalone && !legacy) {
      const url = new URL(window.location.href)
      if (view === 'settings' && recording) url.pathname = base + '/records'
      url.searchParams.set('tab', value === 'sheets' ? 'work' : value === 'vocab-words' ? 'vocab' : value)
      window.history.replaceState(null, '', url)
    }
    // forceMount keeps each tab's edits intact; only closing discards them.
  }

  async function changeSettingsOpen(open: boolean) {
    if (updateWeek.isPending || childBusy) return
    if (!open && (isDirty || childDirty) && !await confirmAction(dialogName+'에 저장하지 않은 변경이 있습니다. 변경을 버리고 닫을까요?')) return
    if (!open) { reset(); setActiveTab('basic') }
    setSettingsOpen(open)
  }

  if (isLoading) return <div role="status" aria-label="주차 불러오는 중" className="h-8 w-48 motion-safe:animate-pulse rounded bg-muted" />
  if (isError && !week) return <AlertMessage as="div" className="rounded-panel bg-card p-6"><p className="text-sm">주차 정보를 불러오지 못했습니다.</p><Button variant="outline" className="mt-3" onClick={() => void refetch()}>다시 시도</Button></AlertMessage>
  if (!week) return <p className="text-sm text-muted-foreground">주차 정보를 찾을 수 없습니다</p>

  const previousTasks=taskList(weeks.find(w=>w.week_number===week.week_number-1))
  async function copyTasks(){
    if(!previousTasks)return
    if((editedTasks||taskList(week))&&!await confirmAction('현재 숙제 항목을 이전 주차 내용으로 바꿀까요? 저장 전까지는 이번 주에 반영되지 않습니다.'))return
    setTaskText(previousTasks)
    document.getElementById('weekly-tasks')?.focus()
  }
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

  const examTouchTargets = 'max-sm:[&_button]:min-h-11 max-sm:[&_button]:min-w-11 max-sm:[&_select]:min-h-11 max-sm:[&_input[type=number]]:min-h-11'
  const editor = (
          <Tabs value={activeTab} onValueChange={handleTabChange} className="min-h-0 min-w-0 flex-1 gap-0">
            <div className="shrink-0 border-b px-3 pb-3"><TabsList aria-label={dialogName} className="flex group-data-[orientation=horizontal]/tabs:h-auto w-full flex-wrap gap-1 [&_button]:min-h-11 [&_button]:flex-auto [&_button]:px-2 max-sm:[&_button]:basis-[30%] max-sm:[&:not(:has(button:nth-child(5)))_button]:basis-[44%]">
              {recording ? <>
                <TabsTrigger value="attendance" className="flex-1">출결{panelStates.attendance?.dirty ? ' · 미저장' : ''}</TabsTrigger>
                <TabsTrigger value="sheets" className="flex-1">숙제<span className="max-sm:sr-only"> 확인</span>{dirtyLabel('sheet-')}</TabsTrigger>
                <TabsTrigger value="questions" className="flex-1">질문<span className="max-sm:sr-only"> 답변</span>{dirtyLabel('question-')||dirtyLabel('review-')}</TabsTrigger>
                <TabsTrigger value="add" className="flex-1"><span className="max-sm:sr-only">개별 </span>기록{dirtyLabel('activity-')}</TabsTrigger>
                <TabsTrigger value="history" className="flex-1">내역</TabsTrigger>
              </> : <>
              <TabsTrigger value="basic" className="flex-1">기본<span className="max-sm:sr-only"> 정보</span>{isDirty || editedTasks ? ' · 미저장' : ''}</TabsTrigger>
              {legacy && <TabsTrigger value="attendance" className="flex-1">출결{panelStates.attendance?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              {legacy && <TabsTrigger value="answer-sheet" className="flex-1">시험 자료{panelStates.upload?.dirty || panelStates['answer-review']?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              <TabsTrigger value="vocab-words" className="flex-1">단어<span className="max-sm:sr-only"> 시험</span>{panelStates.vocab?.dirty ? ' · 미저장' : ''}</TabsTrigger>
              {legacy && <TabsTrigger value="question-types" className="flex-1">문항·정답{panelStates.questions?.dirty ? ' · 미저장' : ''}</TabsTrigger>}
              <TabsTrigger value="mock" className="flex-1">모의고사{dirtyLabel('exam-')}</TabsTrigger>
              {!legacy&&<TabsTrigger value="materials"><span className="max-sm:sr-only">수업 </span>자료{dirtyLabel('material-')}</TabsTrigger>}
              </>}
            </TabsList></div>
            <div className="min-h-0 min-w-0 flex-1 px-3 py-4 sm:px-5 motion-safe:[&_[role=tabpanel][data-state=active]]:animate-in motion-safe:[&_[role=tabpanel][data-state=active]]:fade-in">
            {recording && <div hidden={activeTab==='attendance'} className="mx-auto max-w-4xl">
              <CoursePanel classId={classId} weekId={weekId} tab="work" />
            </div>}
            {!recording && <TabsContent value="basic" forceMount className="data-[state=inactive]:hidden mx-auto max-w-3xl space-y-2">
              {!legacy&&activeTab==='basic'&&<details className="group border-b py-2 text-sm open:space-y-3 open:pb-5">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-base font-bold [&::-webkit-details-marker]:hidden">이번 주 준비 현황<ChevronRight aria-hidden className="size-5 group-open:rotate-90"/></summary>
                <CoursePanel classId={classId} weekId={weekId} tab="prep"/>
                <p>숙제 · {editedTasks?'변경사항 미저장':taskList(week)?taskList(week).split('\n').length+'개 항목 설정 완료':'기본 5일 기록지'}</p>
                <Button variant="secondary" className="min-h-11" onClick={()=>document.getElementById("weekly-tasks")?.focus()}>숙제 설정</Button>
              </details>}
              <form onSubmit={handleSubmit(onSubmit)}>
                <fieldset className="min-w-0 space-y-3" disabled={updateWeek.isPending}>
                {basicError && <AlertMessage className="text-sm text-[var(--share-red-deep)]">{basicError} · 입력은 유지됩니다.</AlertMessage>}
                <div className="grid min-w-0 grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] gap-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor="start_date">수업일</Label>
                  <Input id="start_date" type="date" className="min-h-11 w-full min-w-0" {...register('start_date')} />
                </div>
                  {legacy&&<><div className="space-y-2">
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
                  </div></>}
                  <div className="space-y-2">
                    <Label htmlFor="homework_total">숙제 총 개수</Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="homework_total" readOnly={!!taskList(week)}
                        type="number"
                        min={0}
                        className="min-h-11 w-0 min-w-0 flex-1"
                        {...register('homework_total', { valueAsNumber: true })}
                      />
                      <span className="text-sm text-muted-foreground">개</span>
                    </div>
                  </div>
                </div>
                {!legacy&&<p className="text-xs text-muted-foreground">숙제 개수는 아래 체크리스트를 저장하면 자동으로 바뀌어요.</p>}
                {(legacy||isDirty||updateWeek.isPending)&&<div className="flex items-center justify-end gap-3 py-1">
                  <p role="status" className="text-xs text-muted-foreground">{isDirty ? '기본 정보 미저장' : '기본 정보 저장됨'}</p>
                  <Button type="submit" variant={isDirty?"action":"secondary"} className="min-h-11" disabled={updateWeek.isPending || panelStates.weekTasks?.busy || !isDirty}>
                    {updateWeek.isPending ? '저장 중...' : '기본 정보 저장'}
                  </Button>
                </div>}
                </fieldset>
              </form>
              {!legacy&&<section className="mt-4 grid gap-3 border-t pt-5 sm:[&_form>button]:min-h-11 sm:[&_form>button]:justify-self-end">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">숙제 체크리스트{editedTasks&&<span className="ml-2 text-sm font-medium text-primary">미저장</span>}</h3>
                {previousTasks&&<Button className="min-h-11" size="sm" variant="outline" disabled={panelStates.weekTasks?.busy || previousTasks===(taskText??taskList(week))} onClick={copyTasks}>이전 주차 불러오기</Button>}</div>
                {editedTasks&&<div className="flex flex-wrap items-center justify-between gap-2"><p role="status" className="text-sm">저장 전 · {taskText?.split('\n').filter(t=>t.trim()).length}개 항목</p><Button className="min-h-11" variant="ghost" disabled={panelStates.weekTasks?.busy} onClick={()=>setTaskText(null)}>저장본으로 되돌리기</Button></div>}
                <p className="text-sm text-muted-foreground">한 칸에 하나씩 최대 20개까지 입력하세요. 학생이 직접 체크해 제출합니다. 모두 비우면 미배정으로 표시됩니다. 제출 후에는 목록을 바꿀 수 없습니다.</p>
                {editedTasks&&isDirty&&<p role="status" className="text-sm text-muted-foreground">기본 정보를 먼저 저장해 주세요. 작성한 숙제는 그대로 유지돼요.</p>}
                <ActionForm fields={{classId,weekId,op:'weekTasks'}} hideSubmit={!editedTasks} disabled={!editedTasks||updateWeek.isPending||isDirty} label="체크리스트 저장" onSaved={()=>{setTaskText(null);void refetch()}}>
                <HomeworkTaskFields value={taskText??taskList(week)} onChange={setTaskText}/>
                </ActionForm>
              </section>}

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

            {!recording && <TabsContent value="vocab-words" forceMount className={`data-[state=inactive]:hidden pt-4 ${examTouchTargets}`}>
              <VocabControls classId={classId} weekId={weekId} visible={week.vocab_list_public} reload={refetch} />
              <VocabWordSetup weekPath={base} weekId={weekId} />
            </TabsContent>}

            {!legacy&&materialWeek===weekId&&<TabsContent value="materials" forceMount className="data-[state=inactive]:hidden grid max-w-3xl gap-5">
              <WeekFiles classId={classId} weekId={weekId}/>
              <details className="border-t pt-2">
                <summary className="min-h-11 cursor-pointer content-center text-[15px] font-semibold">수업 링크 공유</summary>
                <ActionForm fields={{classId,weekId,op:'activity',kind:'material'}} label="반 전체에 공유">
                  <label className="grid gap-1 text-sm">자료 제목<FieldInput name="title" className="min-h-11 rounded-xl border px-3 text-base" maxLength={1000} required/></label>
                  <label className="grid gap-1 text-sm">링크<FieldInput name="url" className="min-h-11 rounded-xl border px-3 text-base" placeholder="https://" type="url" required/></label>
                </ActionForm>
              </details>
              <Link className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:underline" href={base+'/records?tab=history'}>공유 내역 보기 <ChevronRight className="size-4"/></Link>
            </TabsContent>}
            {!recording && mockWeek===weekId && <TabsContent value="mock" forceMount className={`data-[state=inactive]:hidden ${examTouchTargets}`}>
              <AssignmentDestination value={cls?.name?cls.name+' · '+weekDisplay:''}>
                <CoursePanel classId={classId} weekId={weekId} tab="mock" />
              </AssignmentDestination>
            </TabsContent>}

            {legacy && <TabsContent value="question-types" forceMount className="data-[state=inactive]:hidden pt-4">
              <QuestionTypeEditor weekId={weekId} />
            </TabsContent>}

            </div>
          </Tabs>
  )
  if (standalone) return <div className="mx-auto w-full min-w-0 max-w-7xl">
    <UnsavedChangesGuard dirty={isDirty || childDirty || editedTasks} busy={updateWeek.isPending || childBusy} />
    <Link href={base} className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground hover:text-foreground wrap-anywhere">
      <ChevronRight className="size-4 rotate-180" />{cls?.name} · {weekDisplay} 홈
    </Link>
    <div className="mt-2 mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="shrink-0 text-page font-bold">{dialogName}</h1>
      <div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link href={base+(recording?'/settings':'/records')}>{recording?'수업 준비':'수업 기록'}</Link></Button>
        {!legacy&&<Button asChild variant="ghost" className="min-h-11"><Link href={base}>수업 가이드</Link></Button>}
      </div>
    </div>
    <SettingsEditContext.Provider value={reportPanel}>
      <section className="min-w-0 rounded-panel bg-card pt-4">{editor}</section>
    </SettingsEditContext.Provider>
  </div>
  return (
    <div>
      {/* Breadcrumb */}
      <div className="mb-3 flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground wrap-anywhere [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center">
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
          <h1 className="text-page leading-[1.32] font-bold tracking-[-0.025em] text-foreground">{weekDisplay}</h1>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
            {week.start_date && <span>{new Date(week.start_date+'T00:00:00').toLocaleDateString('ko-KR')}</span>}
            {week.vocab_total > 0 && <span>단어 {week.vocab_total}개</span>}
            {week.homework_total > 0 && <span>숙제 {week.homework_total}개</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&_a]:flex-1 [&_a]:min-h-12">
          {!legacy ? <>
            <Button asChild><Link href={base+'/records'}>수업 기록</Link></Button>
            <Button variant="outline" asChild><Link href={base+'/settings'}><Settings className="size-4"/>수업 준비</Link></Button>
          </> : <>
          <Button variant="outline" onClick={() => { reset({ start_date: week.start_date ?? '', vocab_total: week.vocab_total, homework_total: week.homework_total }); setBasicError(null); setSettingsOpen(true) }}>
            <Settings className="mr-2 h-4 w-4" />
            설정
          </Button>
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
            <div className="flex items-center justify-between gap-3"><DialogTitle className="mr-auto">{weekDisplay} {dialogName}</DialogTitle><Button variant="ghost" size="icon" aria-label={dialogName+' 닫기'} disabled={updateWeek.isPending || childBusy} onClick={() => changeSettingsOpen(false)}><X className="size-4" /></Button></div>
            <DialogDescription>{updateWeek.isPending || childBusy ? '처리 중입니다. 완료된 뒤 탭을 옮기거나 닫아 주세요.' : '탭마다 따로 저장합니다. 탭을 옮겨도 입력은 유지됩니다.'}</DialogDescription>
          </DialogHeader>

          {editor}
        </DialogContent>
      </Dialog>
      </SettingsEditContext.Provider>
    </div>
  )
}
