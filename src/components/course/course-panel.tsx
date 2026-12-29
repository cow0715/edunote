'use client'
import { AlertMessage } from '@/components/ui/interaction'

import { createContext, useContext, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'

type Loader = typeof import('@/app/course/load-panel').loadCoursePanel
const CourseLoader = createContext<Loader | null>(null)

export function CourseLoaderProvider({loadAction, children}: {loadAction: Loader; children: React.ReactNode}) {
  return <CourseLoader.Provider value={loadAction}>{children}</CourseLoader.Provider>
}

export function AssistantSheetPanel({children}: {children: React.ReactNode}) {
  const router = useRouter()
  return <RefreshPanel.Provider value={() => router.refresh()}>{children}</RefreshPanel.Provider>
}

const RefreshPanel = createContext<(() => void) | null>(null)
export const usePanelRefresh = () => useContext(RefreshPanel)

type Props = { classId: string; weekId?: string; tab: 'prep' | 'work' | 'account' | 'vocab' | 'mock' | 'results' }

export function CoursePanel({ classId, weekId, tab }: Props) {
  const loadCoursePanel = useContext(CourseLoader)
  const panel = useQuery({
    enabled: !!loadCoursePanel,
    queryKey: ['course-panel', classId, weekId, tab],
    queryFn: async () => {
      if (!loadCoursePanel) throw new Error('반 정보를 확인해 주세요.')
      return loadCoursePanel(classId, weekId, tab)
    },
    retry: false,
    gcTime: tab==='results' ? 60000 : 0,
    structuralSharing: false,
    refetchOnWindowFocus: false,
  })
  if (panel.isPending) return <div role="status" className="grid gap-3 p-4 text-sm text-muted-foreground">
    {({prep:'시험 준비 상태',work:'숙제·질문',results:'학생별 현황',mock:'모의고사',account:'계정',vocab:'단어 시험'})[tab]} 불러오는 중…
    {(tab==='prep'?[1]:[1,2,3]).map(i=><div key={i} className="h-14 rounded-xl bg-muted motion-safe:animate-pulse"/>)}
  </div>
  if (panel.isError&&!panel.data) return <AlertMessage as="div">수업 정보를 불러오지 못했습니다. <Button variant="outline" onClick={() => panel.refetch()}>다시 시도</Button></AlertMessage>
  return <RefreshPanel.Provider value={() => void panel.refetch()}>
    <div className="relative grid min-w-0 gap-4 text-sm [&_select]:min-h-11 [&_input:not([type=hidden],[type=checkbox],[type=radio],[type=file])]:min-h-11 [&_select]:max-w-full [&_select]:rounded-lg [&_select]:border [&_select]:bg-background [&_select]:px-3 [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:rounded-lg [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:border [&_input:not([type=hidden]):not([type=checkbox]):not([type=file])]:p-2">
      {panel.isError&&<AlertMessage as="div">갱신에 실패해 이전 기록을 표시합니다. <Button variant="outline" onClick={()=>panel.refetch()}>다시 시도</Button></AlertMessage>}
      {panel.isFetching&&<span role="status" className="pointer-events-none absolute inset-x-0 -top-1 h-0.5 rounded-full bg-primary/60 motion-safe:animate-pulse"><span className="sr-only">최신 기록 확인 중…</span></span>}
      {panel.data}
    </div>
  </RefreshPanel.Provider>
}

export function CourseDialog({ classId }: { classId: string }) {
  const open = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('panel') === 'account'
  return <Dialog defaultOpen={open}>
    <DialogTrigger asChild><Button data-admin-tour="accounts" variant="outline" size="sm">계정 관리</Button></DialogTrigger>
    <DialogContent aria-describedby={undefined} className="flex max-h-[90dvh] flex-col overflow-hidden sm:max-w-3xl">
      <DialogHeader><DialogTitle>학생 · 조교 계정 관리</DialogTitle></DialogHeader>
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <CoursePanel classId={classId} tab="account"/>
      </div>
    </DialogContent>
  </Dialog>
}

export function VocabControls({classId, weekId, visible, reload}: {
  classId: string; weekId: string; visible?: boolean; reload: () => Promise<unknown>
}) {
  const [expanded, setExpanded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function toggle() {
    setBusy(true)
    setError('')
    try {
      const { courseAction } = await import('@/app/course/actions')
      const form = new FormData()
      Object.entries({op:'vocabVisibility', classId, weekId, visible:String(!visible)}).forEach(([k,v]) => form.set(k,v))
      const result = await courseAction({ok:false,message:''}, form)
      if (!result.ok) setError(result.message)
      await reload()
    } catch {
      setError('공개 상태를 확인하지 못했습니다. 새로고침해 주세요.')
    } finally {
      setBusy(false)
    }
  }
  return <div className="mb-3 grid gap-3 border-b pb-3">
    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm">
      <span className="font-semibold">단어장 · {visible === false ? '학생·학부모 비공개' : '저장 시 학생·학부모 공개'}</span>
      {visible !== undefined && <Button type="button" size="sm" className="min-h-11" variant="outline" disabled={busy} onClick={toggle}>{visible ? '단어장 숨기기' : '단어장 공개'}</Button>}
      <Button type="button" size="sm" className="min-h-11 max-sm:w-full sm:ml-auto" variant="ghost" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>자가채점 · 재시험 현황 {expanded ? '접기' : '보기'}</Button>
    </div>
    {error && <AlertMessage className="text-sm text-destructive">{error}</AlertMessage>}
    {expanded && <CoursePanel classId={classId} weekId={weekId} tab="vocab" />}
  </div>
}
