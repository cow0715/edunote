'use client'
import { ActionControl } from '@/components/ui/interaction'

// 학생·학부모 공유 리포트의 셸.
// 데이터 로딩 · 공통 상태 · 헤더/탭바/기간 시트만 담당하고, 화면은 tabs/* 가 그린다.
// 파생 데이터 계산은 use-share-model.ts 로 빠져 있다.
//
// 학생·학부모 화면 기준은 docs/design/student-parent.md를 따른다.
// 색상은 공통 라이트/다크 토큰을 따른다.

import { schoolLabel } from '@/lib/school-directory'
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { WeekJump } from '@/components/course/week-jump'
import { WeeklyNavigation } from '@/components/course/weekly-navigation'
import { StudentMenu } from '@/components/course/student-menu'
import { PortalTrendCard } from './tabs/portal-trend-card'
import { portalReport, reportDestination } from './portal-report'
import { pathTab,tabPath } from '@/lib/portal-urls'
import { CourseRecordTarget } from '@/components/course/course-records'
import { BookOpenCheck, CalendarCheck, Menu } from 'lucide-react'
import { LearnerBack } from '@/components/course/learner-back'
import { CourseNoteContext } from '@/components/course/course-wrong-note'
import {usePortalPreview} from '@/components/course/portal-preview'
import { CourseBoard } from '@/components/course/course-board'
import { ParentMetrics, PortalAttendance, RecentAttendance } from './portal-cards'
import { PortalHomeTab, type PortalHomeData } from './tabs/portal-home-tab'
import dynamic from 'next/dynamic'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, History, Home, Languages, PieChart } from 'lucide-react'
import { StudentTaskTour } from '@/components/course/student-task-tour'
import { useStudentTour } from '../student-tour'
import { PortalProfile, PeriodButton } from '../portal-header'
import { ThemeToggle } from '@/components/layout/theme-toggle'
import { shareErrorMessage } from './share-feedback'
import {noticeTab} from '@/lib/notice-links'
import { ShareData, TabId } from './share-types'
import { INITIAL_VOCAB_FILTER, VocabFilterState, VocabStudyMode } from './share-utils'
import { PRESS, T } from './share-tokens'
import { useShareModel } from './use-share-model'
import { DrawerTag, TagDrawer } from './tag-drawer'
import { HomeTab } from './tabs/home-tab'
import { ScoreTab } from './tabs/score-tab'
import { VocabTab } from './tabs/vocab-tab'
import { WrongNoteSubTab, WrongNoteTab } from './tabs/wrongnote-tab'

// Load the chart library when the analysis tab is opened.
const AnalysisTab = dynamic(() => import('./tabs/analysis-tab').then((module) => module.AnalysisTab), {
  ssr: false,
  loading: () => <p role="status" className="px-1.5 py-5 text-[13px] text-[var(--share-muted)]">분석을 준비하고 있어요.</p>,
})

const TABS = [
  { id: 'home' as TabId, label: '홈', Icon: Home },
  { id: 'score' as TabId, label: '기록', Icon: History },
  { id: 'analysis' as TabId, label: '분석', Icon: PieChart },
  { id: 'wrongnote' as TabId, label: '오답', Icon: BookOpen },
  { id: 'vocab' as TabId, label: '단어', Icon: Languages },
]

/** 상태 코드를 살려둬야 "만료된 링크"와 "없는 링크"를 다르게 안내할 수 있다 */
class ShareError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export function useShareData(token: string, periodId: string | null, enabled=true) {
  return useQuery<ShareData, ShareError>({
    enabled,
    queryKey: ['share', token, periodId],
    queryFn: async () => {
      const query = periodId ? `?periodId=${encodeURIComponent(periodId)}` : ''
      const res = await fetch(`/api/share/${token}${query}`)
      if (!res.ok) {
        const body = await res.json().catch(() => null)
        throw new ShareError(res.status, body?.error ?? '데이터를 불러올 수 없습니다')
      }
      return res.json()
    },
    retry: false,
    placeholderData: (previous) => previous,
  })
}

/** Set 토글 — 주차 아코디언용 */
function toggleInSet(set: Set<string>, id: string) {
  const next = new Set(set)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  return next
}

/** "06.28 ~ 진행 중" */
function fmtPeriodRange(start: string, end: string | null) {
  const dot = (d: string) => d.slice(5).replace('-', '.')
  return `${dot(start)} ~ ${end ? dot(end) : '진행 중'}`
}

type PortalProps={
  portalHome?:PortalHomeData
  onResources?:()=>void
  audience?:'student'|'parent';rates?:{homework:number|null;vocab:number|null}}
export default function ShareClient({ report,audience,rates,portalHome,params, coursePanels, courseVocab, courseExam, canSubmit = false }: PortalProps & { report?:ShareData; params: Promise<{ token: string }>; courseVocab?:{count:number;panel:ReactNode;reviewByWord?:Record<string,boolean>}; coursePanels?:Partial<Record<TabId, ReactNode>>; courseExam?:{wrong:number;weekIds:string[];hasResults?:boolean}; canSubmit?:boolean }) {
  const { token } = use(params)
  const preview=usePortalPreview()
  const router = useRouter()
  const searchParams = useSearchParams()
  const selectedPeriodId = searchParams.get('periodId')
  const query = useShareData(token, selectedPeriodId, !report)
  const data = report ?? query.data
  const {isLoading,error,refetch,isFetching,isPlaceholderData}=query
  const [activeTab, setActiveTab] = useState<TabId>(()=>{
    const tab=portalHome?.startTab??searchParams.get('tab')
    if(portalHome?.cleanUrls&&audience&&!searchParams.get('notice')&&tab&&Object.hasOwn({menu:1,home:1,score:1,analysis:1,attendance:1,lessons:1,vocab:1,wrongnote:1},tab)&&tabPath(audience,tab as TabId))return tab as TabId
    if(audience==='student'&&!searchParams.get('notice')&&(tab==='menu'||tab==='lessons'||tab==='score'||tab==='analysis'))return tab
    return noticeTab(searchParams.get('notice'),audience==='parent')
  })
  const clean=portalHome?.cleanUrls&&audience
  const base = (clean&&tabPath(clean,activeTab))||(audience==='student'?'/course':'/share/'+token)
  const navigate=useCallback((tab:TabId)=>{
    const path=clean&&tabPath(clean,tab)
    if(path&&location.pathname!==path){
      const next=new URL(location.href)
      next.pathname=path
      for(const key of ['notice','login','tab','returnTo'])next.searchParams.delete(key)
      next.hash=''
      history.pushState({},'',next)
    }
    setActiveTab(tab)
  },[clean])
  useEffect(()=>{
    if(!clean)return
    function back(){
      if(!clean)return
      const tab=pathTab(clean,location.pathname)
      if(tab)setActiveTab(tab)
    }
    window.addEventListener('popstate',back)
    return ()=>window.removeEventListener('popstate',back)
  },[clean])

  if ((!report && (isLoading || error)) || !data) return (
    <ShareLoadState loading={isLoading} status={error?.status} retry={() => void refetch()} retrying={isFetching} />
  )
  const guardianToken=audience==='parent'?token:undefined
  if (portalHome && searchParams.get('board')==='resources') {
    return <CourseBoard resources backLabel={activeTab==='menu'?'전체로 돌아가기':activeTab==='home'?'홈으로 돌아가기':undefined} readerKey={portalHome.readerKey} guardianToken={guardianToken}
      onBack={()=>{
        if (window.history.state?.courseResources) window.history.back()
        else {
          const url=new URL(window.location.href)
          url.searchParams.delete('board')
          window.history.replaceState(null,'',url)
          window.scrollTo(0,0)
        }
      }}/>
  }
  return (
    <ShareReport audience={audience} rates={rates} portalHome={portalHome}
      onResources={()=>{
        const url=new URL(window.location.href)
        url.searchParams.set('board','resources')
        window.history.pushState({courseResources:true},'',url)
        window.scrollTo(0,0)
      }}
      data={data}
      courseVocab={courseVocab} coursePanels={coursePanels} courseExam={courseExam}
      loading={isPlaceholderData}
      token={token}
      selectedPeriodId={selectedPeriodId}
      activeTab={activeTab}
      onTabChange={navigate}
      onSelectPeriod={id=>{
        if(preview){
          const url=new URL(location.href)
          if(id)url.searchParams.set('periodId',id)
          else url.searchParams.delete('periodId')
          location.assign(url)
          return
        }
        const next=new URLSearchParams()
        if(id)next.set('periodId',id)
        const child=clean==='parent'?searchParams.get('child'):null
        if(child)next.set('child',child)
        if(process.env.NODE_ENV==='development'&&searchParams.get('preview')==='own')next.set('preview','own')
        router.push(base+(next.size?'?'+next:''))
      }}
      onStartRetake={canSubmit ? (weekId) => router.push(`/share/${token}/retake/${weekId}`) : undefined}
    />
  )
}

/** 실제 공유 화면과 개발자 디자인 이력이 함께 쓰는 리포트. */
export function ShareLoadState({ loading, status, retry, retrying }: {
  loading: boolean
  status?: number
  retry: () => void
  retrying: boolean
}) {
  if (loading) return (
    <div role="status" aria-label="리포트 불러오는 중" className="flex min-h-screen items-center justify-center bg-[var(--share-canvas)]">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--share-blue)] border-t-transparent" />
    </div>
  )
  const { title, hint, retryable } = shareErrorMessage(status)
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--share-canvas)] px-8">
      <div className="max-w-xs text-center">
        <p className="text-[16px] font-extrabold text-[var(--share-ink)]">{title}</p>
        <p className="mt-2 text-[13px] leading-relaxed text-[var(--share-muted2)]">{hint}</p>
        {retryable && (
          <ActionControl treatment="surface" type="button" onClick={retry} disabled={retrying}
            className={`${PRESS} mt-4 min-h-11 rounded-full bg-[var(--share-box)] px-5 text-[13px] font-bold text-[var(--share-blue)]`}>
            {retrying ? '불러오는 중…' : '다시 시도'}
          </ActionControl>
        )}
      </div>
    </div>
  )
}

export function ShareReport({ audience,rates,portalHome,onResources,data, token, selectedPeriodId, onSelectPeriod, onStartRetake, initialTab = 'home', activeTab: controlledTab, onTabChange, historyAllData, loading = false, coursePanels, courseVocab, courseExam }: PortalProps & {
  data: ShareData
  token: string
  selectedPeriodId: string | null
  onSelectPeriod: (id: string | null) => void
  onStartRetake?: (weekId: string) => void
  courseExam?: {wrong:number;weekIds:string[];hasResults?:boolean}
  courseVocab?: {count:number;panel:ReactNode;reviewByWord?:Record<string,boolean>}
  coursePanels?: Partial<Record<TabId, ReactNode>>
  initialTab?: TabId
  activeTab?: TabId
  onTabChange?: (tab: TabId) => void
  historyAllData?: ShareData
  /** 조회 중에는 이전 모델로 셸 상태만 유지하고 수치는 표시하지 않는다. */
  loading?: boolean
}) {
  const [localTab, setLocalTab] = useState<TabId>(initialTab)
  const activeTab = controlledTab ?? localTab
  const setActiveTab = onTabChange ?? setLocalTab
  const [periodSheetOpen, setPeriodSheetOpen] = useState(false)
  const [drawerTag, setDrawerTag] = useState<DrawerTag | null>(null)
  const periodTriggerRef = useRef<HTMLButtonElement>(null)
  const periodDialogRef = useRef<HTMLDivElement>(null)
  const pendingWrongScroll = useRef<string | null>(null)
  const pendingRecord = useRef<string | null>(null)
  const preview=usePortalPreview()
  const guide=useStudentTour(!preview&&audience==='student'?portalHome?.readerKey:undefined,!loading && activeTab==='home' && !!portalHome?.allowAuto && !periodSheetOpen)
  const [selectedWeek,setWeek]=useState(portalHome?.focusWeek)
  const [examSelection,setExamSelection]=useState(portalHome?.focusWeek)
  const [recordTarget, setRecordTarget] = useState<string | null>(null)

  // A server-rendered record can arrive after its tab has mounted.
  useEffect(() => {
    const id = pendingRecord.current
    if (!id || loading) return
    const reveal = () => {
      const card = document.getElementById(id)
      if (!card) return false
      pendingRecord.current = null
      if (!card.hasAttribute('tabindex')) card.tabIndex = -1
      card.focus({preventScroll: true})
      card.scrollIntoView({block: 'start'})
      card.dataset.shareArrival = ''
      return true
    }
    if (reveal()) return
    const observer = new MutationObserver(() => { if (reveal()) observer.disconnect() })
    observer.observe(document.body, {childList: true, subtree: true})
    const stop = () => { pendingRecord.current = null; observer.disconnect() }
    const timeout = window.setTimeout(stop, 5000)
    return () => { window.clearTimeout(timeout); stop() }
  }, [activeTab, loading])

  useEffect(() => {
    if (!periodSheetOpen) return

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const dialog = periodDialogRef.current
    const trigger = periodTriggerRef.current
    const getFocusable = () => Array.from(dialog?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
    ) ?? [])
    getFocusable()[0]?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setPeriodSheetOpen(false)
        return
      }
      if (event.key !== 'Tab' || !dialog) return

      const focusable = getFocusable()
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) {
        event.preventDefault()
        dialog.focus()
      } else if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = previousOverflow
      trigger?.focus({ preventScroll: true })
    }
  }, [periodSheetOpen])

  const [wrongNoteTab, setWrongNoteTab] = useState<WrongNoteSubTab>('reading')
  const [expandedWrongWeekIds, setExpandedWrongWeekIds] = useState<Set<string>>(new Set())
  const [expandedVocabWeekIds, setExpandedVocabWeekIds] = useState<Set<string>>(new Set())
  const [vocabFilter, setVocabFilter] = useState<VocabFilterState>(INITIAL_VOCAB_FILTER)

  const reportData = useMemo(() => {
    if (!courseExam?.weekIds.length) return data
    const replaced = new Set(courseExam.weekIds)
    return {...data,
      weeks:data.weeks.map(w=>replaced.has(w.id)?{...w,reading_total:0}:w),
      weekScores:data.weekScores.map(s=>replaced.has(s.week_id)?{...s,reading_correct:0}:s),
      studentAnswers:data.studentAnswers.filter(a=>!(a.exam_question?.exam_type==='reading' && replaced.has(a.exam_question.week_id))),
    }
  },[data,courseExam])
  const model = useShareModel(reportData)
  const { wrongNoteGroups, vocabWrongGroups, studentAnswers, weekNumberByWeekId, weekLabelByWeekId, periodOptions } = model

  // ── 오답노트 최신 주차 자동 펼침 ──────────────────────────────────────────
  // 탭에 들어오자마자 주차 헤더만 보이던 문제. sentinel 로 두고 렌더 중 조정한다
  // (기간을 바꾸면 최신 주차가 달라지므로 그때 한 번 더 펼쳐진다).
  const firstReadingWeekId = wrongNoteGroups[0]?.week.id ?? null
  const [autoExpandedReading, setAutoExpandedReading] = useState<string | null>(null)
  if (firstReadingWeekId && autoExpandedReading !== firstReadingWeekId) {
    setAutoExpandedReading(firstReadingWeekId)
    setExpandedWrongWeekIds((prev) => new Set([...prev, firstReadingWeekId]))
  }
  const firstVocabWeekId = vocabWrongGroups[0]?.week.id ?? null
  const [autoExpandedVocab, setAutoExpandedVocab] = useState<string | null>(null)
  if (firstVocabWeekId && autoExpandedVocab !== firstVocabWeekId) {
    setAutoExpandedVocab(firstVocabWeekId)
    setExpandedVocabWeekIds((prev) => new Set([...prev, firstVocabWeekId]))
  }

  const scrollTo = useCallback((id: string, delay = 0) => {
    const go = () => document.getElementById(id)?.scrollIntoView({
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start',
    })
    if (delay > 0) setTimeout(go, delay)
    else go()
  }, [])

  const openWrongNote = useCallback((kind: WrongNoteSubTab, weekId?: string) => {
    setActiveTab('wrongnote')
    setWrongNoteTab(kind)
    const targetId = weekId ?? (kind === 'reading' ? firstReadingWeekId : firstVocabWeekId)
    if (!targetId) return
    const setExpanded = kind === 'reading' ? setExpandedWrongWeekIds : setExpandedVocabWeekIds
    setExpanded((prev) => new Set([...prev, targetId]))
    scrollTo(`wrongnote-${kind}-${targetId}`, 150)
  }, [firstReadingWeekId, firstVocabWeekId, scrollTo, setActiveTab])

  useEffect(() => {
    if (loading || !pendingWrongScroll.current) return
    const target = document.getElementById(pendingWrongScroll.current)
    if (!target) return
    scrollTo(pendingWrongScroll.current)
    pendingWrongScroll.current = null
  }, [data, loading, scrollTo])

  const openHistoryWrongNote = (kind: WrongNoteSubTab, weekId: string, periodId?: string | null) => {
    if (!model.weeks.some((week) => week.id === weekId) && periodId) {
      pendingWrongScroll.current = `wrongnote-${kind}-${weekId}`
      onSelectPeriod(periodId)
    }
    openWrongNote(kind, weekId)
  }

  /** 오답노트 → 단어장. 목록 탐색은 단어 탭이 전담한다 */
  const openVocabList = useCallback((weekId: string | null, studyMode: VocabStudyMode) => {
    setVocabFilter({ ...INITIAL_VOCAB_FILTER, studyMode, week: weekId ?? 'all', lookupOpen: false })
    setActiveTab('vocab')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [setActiveTab])

  const patchVocabFilter = useCallback((patch: Partial<VocabFilterState>) => {
    setVocabFilter((prev) => ({ ...prev, ...patch }))
  }, [])

  const resetVocabFilters = useCallback(() => {
    setVocabFilter((prev) => ({ ...INITIAL_VOCAB_FILTER, viewMode: prev.viewMode, lookupOpen: prev.lookupOpen }))
  }, [])

  const openDrawerTag = useCallback((id: string, name: string, weekId?: string) => {
    setDrawerTag({ id, name, weekId: weekId ?? null })
  }, [])

  const [noteType, setNoteType] = useState<string | null>(null)
  const [origin, setOrigin] = useState<TabId | null>(null)
  const returnPoint = useRef<{top: number; trigger: HTMLElement | null} | null>(null)
  const returning = useRef(false)
  const [noteToVocab, setNoteToVocab] = useState(false)
  const studentSection = audience === 'student' && (activeTab === 'wrongnote' || activeTab === 'vocab' || activeTab === 'attendance')
  const [noteLimit,setNoteLimit] = useState(4)
  // Keep the drill-down on this history entry only. No answers or account data are persisted.
  useLayoutEffect(() => {
    if (audience !== 'student' || activeTab !== 'wrongnote') return
    const saved = window.history.state?.examNoteReturn
    let frame = 0
    if (saved && saved.period === selectedPeriodId) {
      frame = requestAnimationFrame(() => {
        window.history.replaceState({...window.history.state, examNoteReturn:null}, '')
        setNoteType(saved.type)
        setOrigin(saved.from)
        setNoteLimit(saved.limit)
        requestAnimationFrame(() => {
          if (location.pathname === saved.path) window.scrollTo({top:saved.top,behavior:'instant'})
        })
      })
    }
    function remember(event:MouseEvent) {
      if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      const link = event.target instanceof Element ? event.target.closest('a') : null
      if (!link || !/^\/course\/(review|practice)\//.test(link.pathname)) return
      window.history.replaceState({...window.history.state, examNoteReturn:{
        period:selectedPeriodId, type:noteType, from:origin, top:window.scrollY, path:location.pathname, limit:noteLimit
      }}, '')
    }
    document.addEventListener('click',remember,true)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('click',remember,true)
    }
  },[activeTab,audience,selectedPeriodId,noteType,origin,noteLimit])
  const [examOrigin,setExamOrigin] = useState<TabId>('lessons')
  const originName = origin === 'home' ? '홈' : origin === 'score' ? '시험' : origin === 'lessons' ? '학습' : origin === 'menu' ? '전체' : '기록'

  const restore = useCallback(() => {
    if (noteToVocab) {
      setNoteToVocab(false)
      setActiveTab('wrongnote')
      window.scrollTo(0,0)
      return
    }
    returning.current = true
    setActiveTab(origin ?? (activeTab === 'wrongnote' ? 'analysis' : 'lessons'))
    setOrigin(null)
    setNoteType(null)
  }, [origin, activeTab, setActiveTab, noteToVocab])

  useLayoutEffect(() => {
    if (!returning.current || studentSection) return
    returning.current = false
    const point = returnPoint.current
    returnPoint.current = null
    if (point?.trigger?.isConnected) point.trigger.focus({preventScroll:true})
    window.scrollTo({top:point?.top ?? 0, behavior:'instant'})
  }, [activeTab, studentSection])

  // Native Back (including the Android back gesture) should leave the drill-down first.
  useEffect(() => {
    if (audience !== 'student') return
    const onPop = (event: PopStateEvent) => {
      if (location.pathname !== '/course') return
      if (location.hash === '#course-study') {
        const panel = event.state?.studyPanel
        if (!studentSection && (panel === 'wrongnote' || panel === 'vocab' || panel === 'attendance')) {
          setOrigin(activeTab)
          setActiveTab(panel)
        }
      } else if (studentSection && origin) {
        restore()
      }
    }
    window.addEventListener('popstate',onPop)
    return () => window.removeEventListener('popstate',onPop)
  }, [audience, studentSection, activeTab, origin, restore, setActiveTab])

  const openStudy = (target: 'vocab' | 'wrongnote' | 'attendance', type: string | null = null) => {
    setNoteLimit(4)
    setNoteType(type)
    setOrigin(activeTab)
    returnPoint.current = {top:window.scrollY, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null}
    if (!portalHome?.cleanUrls && audience === 'student' && location.pathname === '/course') {
      window.history.pushState({studyPanel:target}, '', '#course-study')
    }
    if (target === 'wrongnote') {
      const onlyVocab = !type && courseExam?.wrong === 0 && (!!courseVocab?.count || model.wrongNoteSummary.vocabCount > 0)
      if (courseExam) {
        const pickedVocab = activeTab === 'score' && recordTarget?.startsWith('vocab-') && !!courseVocab?.count
        setWrongNoteTab(onlyVocab || pickedVocab ? 'vocab' : 'reading')
        setActiveTab('wrongnote')
      } else openWrongNote('reading')
    } else setActiveTab(target)
    window.scrollTo(0, 0)
  }

  const resetStudy = () => {
    setNoteToVocab(false)
    returnPoint.current = null
    setNoteType(null)
    setOrigin(null)
    if (location.pathname === '/course' && location.hash === '#course-study') {
      window.history.replaceState(null, '', location.pathname + location.search)
    }
  }

  /** 홈 그래프 점 → 기록 탭 해당 회차 */
  const openHistoryWeek = useCallback((weekId: string) => {
    setActiveTab('score')
    scrollTo(`history-${weekId}`, 150)
  }, [scrollTo, setActiveTab])

  const drawerAnswers = useMemo(() => drawerTag
    ? studentAnswers
      .filter((a) =>
        !a.is_correct &&
        a.exam_question?.exam_question_tag.some((t) => t.concept_tag?.id === drawerTag.id) &&
        (drawerTag.weekId ? a.exam_question?.week_id === drawerTag.weekId : true)
      )
      .sort((a, b) => {
        const wa = weekNumberByWeekId.get(a.exam_question?.week_id ?? '') ?? 0
        const wb = weekNumberByWeekId.get(b.exam_question?.week_id ?? '') ?? 0
        return wb - wa
      })
    : [], [drawerTag, studentAnswers, weekNumberByWeekId])

  if (loading) return <ShareLoadState loading retry={() => {}} retrying={false} />

  const { student, currentPeriod } = data
  const selectedPeriod = selectedPeriodId ? periodOptions.find((p) => p.id === selectedPeriodId) : null
  const activePeriodId = selectedPeriod?.id ?? currentPeriod?.id
  const canSwitchPeriod = periodOptions.length > 1 && periodOptions.some(
    period => period.id !== activePeriodId && (period.week_count ?? 0) > 0,
  )
  const periodLabel = selectedPeriod?.label ?? currentPeriod?.label ?? '전체'
  const className = selectedPeriod?.class_name ?? model.classes[0]?.name ?? ''
  const headerLine = [student.grade, schoolLabel(student.school), className].filter(Boolean).join(' · ')
  const parent=audience==='parent'
  const studentMode=audience==='student'
  const courseAnalysis = activeTab === 'analysis' && !!courseExam
  // Keep the source report mounted while a student checks a mistake, including its selected exam.
  const weeks=portalHome?.weeks??[]
  const sourceTab = studentSection ? origin : activeTab
  const examView=studentMode && sourceTab==='score'
  // Portal weeks list started lessons newest first. Homework alone is not an exam result.
  const resultWeeks=new Set(portalHome?.metrics?.filter(row=>row.mock || row.vocab).map(row=>row.weekId))
  const latestResult=weeks.find(w=>resultWeeks.has(w.value))
  const week=weeks.find(w=>w.value===(examView?examSelection:selectedWeek))
    ?? (examView?latestResult:undefined) ?? weeks[0]
  const period=selectedPeriod??currentPeriod
  const dates=[...weeks.map(w=>w.date),...(data.weeks??[]).map(w=>w.start_date)].filter((d):d is string=>!!d).sort()
  const range=period?.start_date
    ? period.start_date+' ~ '+(period.end_date??'현재')
    : dates.length?'수업일 '+dates[0]+(dates.at(-1)!==dates[0]?' ~ '+dates.at(-1):''):'전체 수강 기간'
  const weekly=!!week && ((parent&&activeTab==='score')||(studentMode&&(activeTab==='lessons'||sourceTab==='score')))
  function selectRecord(id:string){
    setRecordTarget(id)
    const row=portalHome?.metrics?.find(r=>id==='mock-'+r.mock?.recordId||id==='vocab-'+r.vocab?.recordId)
    if(row && studentMode)setExamSelection(row.weekId)
    else if(row)setWeek(row.weekId)
    else if(id.startsWith('homework-'))setWeek(id.slice(9))
  }
  const reportTab = studentMode && (sourceTab === 'score' || (sourceTab === 'analysis' && courseExam)) ? sourceTab : null
  const tabs:typeof TABS=parent ? [
    TABS[0],{...TABS[1],label:'주간기록'},{...TABS[2],label:'성적분석'},{id:'attendance',label:'출결',Icon:CalendarCheck}
  ]:studentMode?[
    TABS[0],{id:'lessons',label:'학습',Icon:BookOpen},{...TABS[2],label:'기록'},{id:'menu',label:'전체',Icon:Menu},
  ]:TABS
  const noteTarget = origin === 'score' && recordTarget
    ? recordTarget.replace(/^mock-/, 'note-').replace(/^vocab-/, 'words-') : null
  const section = studentSection && origin ? origin : activeTab === 'wrongnote' ? 'analysis'
    : activeTab === 'vocab' || (studentMode && activeTab === 'attendance') ? 'lessons' : activeTab
  const pageTitle = !audience || activeTab==='home' ? null :
    activeTab==='wrongnote'?'오답노트':activeTab==='vocab'?'단어장':activeTab==='attendance'?'출결':
    studentMode && activeTab==='score'?'시험':tabs.find(tab=>tab.id===activeTab)?.label
  const selectedTab = studentMode && section==='score' ? 'lessons' : audience ? section : activeTab
  const tabIndex = tabs.findIndex(tab => tab.id === selectedTab)
  const latestLesson=weeks.find(w=>!w.upcoming)
  const studentMenu = (view:'home'|'lessons'|'analysis'|'menu') => <StudentMenu view={view}
    homeworkId={latestLesson?.checklist?.remaining?latestLesson.value:undefined}
    questions={portalHome?.cleanUrls?'/questions':'/course/questions'}
    resources={!!onResources} clinic={portalHome?.clinic}
    open={target=>{
      if (target==='resources') return onResources?.()
      if (target==='vocab') {
        setVocabFilter({...INITIAL_VOCAB_FILTER,week:view==='lessons'?week?.value??'all':'all'})
        return openStudy(target)
      }
      if (target==='wrongnote'||target==='attendance') return openStudy(target)
      if(target==='score')setExamOrigin(activeTab)
      resetStudy()
      setRecordTarget(null)
      setActiveTab(target)
      window.scrollTo(0,0)
    }}/>

  const selectPeriod = (id: string | null) => {
    setRecordTarget(null)
    setWeek(undefined)
    setExamSelection(undefined)
    returnPoint.current = null
    onSelectPeriod(id)
    setPeriodSheetOpen(false)
    setNoteType(null)
    // 기간이 바뀌면 펼침 상태·스크롤을 초기화한다 — 회차 목록 자체가 달라지기 때문
    setExpandedWrongWeekIds(new Set())
    setExpandedVocabWeekIds(new Set())
    setAutoExpandedReading(null)
    setAutoExpandedVocab(null)
    setVocabFilter(INITIAL_VOCAB_FILTER)
    setDrawerTag(null)
    window.scrollTo({ top: 0 })
  }

  return (
    <div data-screen={activeTab} data-role={audience} className={'learner-app [&_strong]:font-extrabold [&_strong]:text-[var(--share-ink)] relative mx-auto min-h-screen max-w-[430px] bg-[var(--share-canvas)] pb-[calc(92px+env(safe-area-inset-bottom))] text-[var(--share-ink)]'+(audience?(activeTab==='home'||courseAnalysis?' md:max-w-[980px]':' md:max-w-[720px]'):'')}>

      {/* ── 헤더 ──────────────────────────────────────────────────── */}
      <header className="relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 px-5 pt-[max(22px,env(safe-area-inset-top))] pb-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-[var(--share-muted)]">
            <span className="shrink-0">{parent?'학부모 리포트':studentMode?'내 수업':headerLine || '학습 리포트'}</span>
            {pageTitle && <><span aria-hidden>·</span><span className="truncate">{student.name}</span></>}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h1 className="text-[27px] font-bold leading-[1.32] tracking-[-0.025em] [overflow-wrap:anywhere]">{pageTitle??student.name}</h1>
            {audience && !pageTitle && headerLine && <p className="text-[13px] leading-snug text-[var(--share-muted)] [overflow-wrap:anywhere]">{headerLine}</p>}
          </div>
        {audience&&!loading&&['analysis','attendance','wrongnote'].includes(activeTab)&&
          <p className="mt-1 break-keep text-[13px] font-medium text-[var(--share-body2)]">{!canSwitchPeriod&&period?.label?period.label+' · ':''}{range}</p>}
        </div>
        {preview?null:audience ? <PortalProfile onTour={guide.replay} parent={parent} name={student.name} clean={portalHome?.cleanUrls}
          signedIn={studentMode || portalHome?.authenticatedParent} switchChild={portalHome?.switchChild}/> : <ThemeToggle compact />}

        {canSwitchPeriod && activeTab!=='menu' && <PeriodButton label={periodLabel} trigger={periodTriggerRef} open={() => setPeriodSheetOpen(true)}/>}
      </header>

      {/* ── 탭 콘텐츠 ─────────────────────────────────────────────── */}
      <CourseNoteContext.Provider value={studentMode && courseExam ? {
        limit:noteLimit, more:setNoteLimit, type: noteType, open: type => openStudy('wrongnote', type), clear: () => setNoteType(null),
      } : null}>
      <main className="report-content flex min-w-0 flex-col gap-3 px-4 pt-2">
        {studentMode&&activeTab==='score'&&<LearnerBack
          label={examOrigin==='menu'?'전체로 돌아가기':examOrigin==='home'?'홈으로 돌아가기':examOrigin==='analysis'?'기록으로 돌아가기':'학습으로 돌아가기'}
          onBack={()=>{resetStudy();setActiveTab(examOrigin);window.scrollTo(0,0)}}/>}
        {studentSection && <LearnerBack
          label={(noteToVocab ? '오답노트로' : origin === 'menu' ? '전체로' : (origin ? originName : activeTab === 'wrongnote' ? '기록' : '학습')+'으로')+' 돌아가기'}
          onBack={() => {
          if (!noteToVocab && location.hash === '#course-study' && history.state?.studyPanel) history.back()
          else restore()
        }}/>}

        {activeTab==='attendance'&&<PortalAttendance onPeriod={canSwitchPeriod?()=>setPeriodSheetOpen(true):undefined} key={selectedPeriodId??"current"} data={data} parent={parent}/>}
        {studentMode&&activeTab==='score'&&portalHome?.pendingExams}
        {weekly&&!studentSection&&<WeeklyNavigation metrics={portalHome?.metrics?.find(row=>row.weekId===week.value)} weeks={weeks} week={week} parent={parent}
          exam={studentMode&&activeTab==='score'} pick={id=>{if(examView)setExamSelection(id);else setWeek(id);setRecordTarget(null)}}
          attendance={()=>{if(studentMode)openStudy('attendance');else {setActiveTab('attendance');window.scrollTo(0,0)}}}/>}

        {weekly&&activeTab==='score'&&portalHome?.metrics&&!week.upcoming&&!resultWeeks.has(week.value)&&latestResult&&<div className="learner-surface">
          <p className="font-semibold">{week.examStates?.length?'아직 확정된 성적이 없어요.':'이 주차에 표시할 시험 성적이 없어요.'}</p>
          <ActionControl treatment="row" className="mt-2 min-h-12 w-full text-left font-bold text-[var(--share-blue-deep)]"
            onClick={()=>{
              setRecordTarget(null)
              if(studentMode)setExamSelection(latestResult.value)
              else setWeek(latestResult.value)
            }}>최근 성적 보기</ActionControl>
        </div>}
        {studentMode && (activeTab==='menu'||activeTab==='lessons'||activeTab==='analysis') && studentMenu(activeTab)}
        {studentMode && activeTab==='analysis' && (courseExam ? courseExam.hasResults===false : !model.analysisSummary.weekCount) &&
          <RecentAttendance data={data} onOpen={()=>openStudy('attendance')}/>}
        {studentMode && activeTab==='menu' && portalHome?.readerKey &&
          <CourseBoard readerKey={portalHome.readerKey} allowAuto={false}/>}
        {audience && !loading && activeTab === 'home' && <PortalHomeTab
          key={selectedPeriodId ?? 'current'}
          model={model} periodLabel={periodLabel} home={portalHome}
          tasks={<WeekJump.Provider value={parent?id=>{
            setWeek(id)
            setExamOrigin('home')
            setRecordTarget(null)
            setActiveTab('score')
            window.scrollTo(0,0)
          }:undefined}>{coursePanels?.home}</WeekJump.Provider>} guardianToken={parent ? token : undefined} allowAuto={!periodSheetOpen && !guide.busy}
          onResources={onResources}
          shortcuts={studentMode && studentMenu('home')}
          onWeekly={()=>{setWeek(latestLesson?.value ?? weeks[0]?.value);setExamOrigin('home');setRecordTarget(null);setActiveTab('score');window.scrollTo(0,0)}}
          onAttendance={() => { if (studentMode) openStudy('attendance'); else { setActiveTab('attendance'); window.scrollTo(0,0) } }}
          onRecord={(id, lesson) => {
            setExamOrigin('home')
            pendingRecord.current = id
            selectRecord(id)
            setActiveTab(lesson ? 'lessons' : 'score')
          }}
        />}
        <CourseRecordTarget.Provider value={{id:recordTarget, weekId:weekly?week.value:undefined, hasResources:week?.resources, compact:!!portalHome?.metrics&&!!week&&!week.upcoming, onPick:selectRecord}}>
          {reportTab && <div key={reportTab} hidden={activeTab !== reportTab} className={activeTab === reportTab ? 'contents' : 'hidden'}>
            {coursePanels?.[reportTab]}
          </div>}
          {activeTab !== reportTab && (!audience||activeTab!=='home') && (activeTab!=='home' || !courseExam) && !(courseExam && activeTab==='wrongnote') && coursePanels?.[activeTab]}
        </CourseRecordTarget.Provider>
        {studentMode&&activeTab==='score'&&<ActionControl treatment="surface" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[var(--share-card)] text-sm font-bold text-[var(--share-blue-deep)]" onClick={()=>openStudy('wrongnote')}><BookOpenCheck size={17}/>오답노트</ActionControl>}
        {studentMode&&activeTab==='analysis'&&!!weeks.length&&!!portalHome?.metrics?.length&&<PortalTrendCard metrics={portalHome.metrics} summary={portalReport(model,portalHome.metrics).summary} onSelect={(weekId,field)=>{
          const row=portalHome.metrics?.find(r=>r.weekId===weekId)
          const id=reportDestination(row,field,weekId)
          pendingRecord.current=id
          selectRecord(id)
          if(field==='homework'&&row?.homework)setWeek(weekId)
          else setExamSelection(weekId)
          setExamOrigin('analysis')
          setActiveTab(field==='homework'&&row?.homework?'lessons':'score')
        }}/>}
        {parent && !courseExam && activeTab==='analysis' && (data.attendance.length > 0 || rates?.homework != null || rates?.vocab != null) &&
          <ParentMetrics data={data} rates={rates} onOpen={() => { setActiveTab('attendance'); window.scrollTo(0,0) }}/> }
        {activeTab === 'home' && !audience && (
          <HomeTab
            courseHome={!loading && courseExam ? coursePanels?.home : undefined}
            model={model}
            periodLabel={periodLabel}
            onOpenWrongNote={(kind) => openWrongNote(kind)}
            onGoHistoryWeek={openHistoryWeek}
            onGoHistory={() => { setActiveTab('score'); window.scrollTo({ top: 0 }) }}
          />
        )}

        {activeTab === 'score' && (
          <ScoreTab
            showAttendance={!audience}
            hasCourseRecords={!!courseExam || rates?.vocab != null || (parent && rates?.homework != null)}
            token={token}
            model={model}
            periodLabel={periodLabel}
            selectedPeriodId={selectedPeriodId}
            hasOtherPeriods={canSwitchPeriod}
            onOpenWrongNoteWeek={openHistoryWrongNote}
            allData={historyAllData}
          />
        )}

        {parent&&activeTab==='analysis'&&weeks.length>0&&<ActionControl treatment="surface"
          className="min-h-12 rounded-xl bg-[var(--share-card)] text-sm font-bold text-[var(--share-blue-deep)]"
          onClick={()=>{setRecordTarget(null);setActiveTab('score');window.scrollTo(0,0)}}>주간기록 보기</ActionControl>}
        {activeTab === 'analysis' && !courseExam && (
          <AnalysisTab model={model} periodLabel={periodLabel} onTagClick={openDrawerTag} onOpenWrongNote={() => openWrongNote('reading')} />
        )}

        {!preview && activeTab==='wrongnote' && studentMode && portalHome?.readerKey && !!courseExam?.wrong && (noteType || wrongNoteTab==='reading') && !loading && <StudentTaskTour reader={portalHome.readerKey} lesson="notes"/>}
        {activeTab === 'wrongnote' && studentMode && courseExam && noteType && coursePanels?.wrongnote}
        {activeTab === 'wrongnote' && !(studentMode && courseExam && noteType) && (
          <CourseRecordTarget.Provider value={{id:noteTarget}}>
          <WrongNoteTab loading={loading} courseVocab={loading ? undefined : courseVocab} courseReading={courseExam && {count:courseExam.wrong,panel:!loading && coursePanels?.wrongnote}}
            token={token}
            model={model}
            subTab={wrongNoteTab}
            onSubTabChange={setWrongNoteTab}
            expandedReadingWeekIds={expandedWrongWeekIds}
            onToggleReadingWeek={(id) => setExpandedWrongWeekIds((prev) => toggleInSet(prev, id))}
            expandedVocabWeekIds={expandedVocabWeekIds}
            onToggleVocabWeek={(id) => setExpandedVocabWeekIds((prev) => toggleInSet(prev, id))}
            onOpenVocabList={(week, mode) => { setNoteToVocab(studentMode); openVocabList(week, mode) }}
            onStartRetake={onStartRetake}
          />
          </CourseRecordTarget.Provider>
        )}

        {activeTab === 'vocab' && (
          <VocabTab
            practice={studentMode&&!preview} showHeading={!pageTitle}
            reviewByWord={studentMode ? courseVocab?.reviewByWord : undefined}
            model={model}
            filter={vocabFilter}
            onFilterChange={patchVocabFilter}
            onResetFilters={resetVocabFilters}
          />
        )}
      </main>
      </CourseNoteContext.Provider>

      {/* ── 하단 탭바 ─────────────────────────────────────────────── */}
      {guide.tour}
      <nav aria-label={audience ? "주요 메뉴" : undefined} className={'fixed inset-x-0 bottom-0 z-30 mx-auto max-w-[430px] border-t border-[var(--share-line)] bg-[var(--share-canvas)]'+(audience?' md:max-w-[980px]':'')}>
        <div className="flex pb-safe">
          {tabs.map(({ id, label, Icon },index) => {
            const active = tabIndex === index
            return (
              <ActionControl
                key={id}
                data-tour={studentMode?id:undefined}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  if (studentSection && !noteToVocab && origin === id) {
                    if (location.hash === '#course-study' && history.state?.studyPanel) history.back()
                    else restore()
                    return
                  }
                  resetStudy()
                  setActiveTab(id)
                  window.scrollTo({ top: 0 })
                }}
                className="flex flex-1 flex-col items-center gap-1 pt-3 pb-2.5 motion-safe:transition-transform duration-[120ms] motion-safe:active:scale-[0.92]"
                style={{ color: active ? T.ink : T.muted }}
              >
                <Icon className="h-5 w-5" />
                <span className={`text-[12px] ${active ? 'font-extrabold' : 'font-medium'}`}>{label}</span>
              </ActionControl>
            )
          })}
        </div>
      </nav>

      {/* ── 기간 선택 바텀시트 ─────────────────────────────────────── */}
      {periodSheetOpen && (
        <div
          role="presentation"
          onClick={() => setPeriodSheetOpen(false)}
          className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(25,31,40,0.5)]"
          style={{ animation: 'share-fade-in .2s ease both' }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="기간 선택"
            ref={periodDialogRef}
            tabIndex={-1}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[80dvh] w-full max-w-[430px] overflow-y-auto overscroll-contain rounded-t-[24px] bg-[var(--share-card)] px-4 pt-3.5 pb-[max(28px,env(safe-area-inset-bottom))]"
            style={{ animation: 'share-sheet-up .42s cubic-bezier(.22,.9,.3,1) both' }}
          >
            <div className="mx-auto mb-4 h-1 w-9 rounded-full bg-[var(--share-line-strong)]" />
            <span className="block px-1.5 pb-3 text-[18px] font-bold">기간 선택</span>
            <div className="flex flex-col gap-1.5">
              {periodOptions.map((period) => {
                const active = selectedPeriodId ? selectedPeriodId === period.id : period.id === currentPeriod?.id
                // 회차가 없는 기간은 열어봐야 빈 화면이라 고를 수 없게 둔다
                const empty = (period.week_count ?? 0) === 0
                return (
                  <ActionControl
                    key={period.id}
                    type="button"
                    disabled={empty}
                    aria-pressed={active}
                    onClick={() => selectPeriod(period.id)}
                    className={`${PRESS} flex items-center gap-3 rounded-[18px] px-4 py-3.5 text-left disabled:cursor-default`}
                    style={{ background: active ? T.blueBg : T.canvas }}
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="flex items-center gap-2">
                        <span
                          className="min-w-0 text-[15px] font-bold"
                          style={{ color: empty ? T.muted : active ? T.blueDeep : T.ink }}
                        >
                          {period.class_name ? `${period.class_name} · ${period.label}` : period.label}
                        </span>
                        {period.is_current && (
                          <span className="shrink-0 rounded-full bg-[var(--share-blue-bg)] px-[7px] py-0.5 text-[13px] font-bold text-[var(--share-blue-deep)]">
                            현재
                          </span>
                        )}
                      </span>
                      <span className="text-[13px] text-[var(--share-muted)]">
                        {fmtPeriodRange(period.start_date, period.end_date)} · {period.week_count ?? 0}회차
                      </span>
                    </span>
                    {active && <span className="text-[14px] text-[var(--share-blue)]">✓</span>}
                  </ActionControl>
                )
              })}
            </div>
          </div>
        </div>
      )}

      <TagDrawer
        tag={drawerTag}
        answers={drawerAnswers}
        token={token}
        weekLabelByWeekId={weekLabelByWeekId}
        onClose={() => setDrawerTag(null)}
      />
    </div>
  )
}
