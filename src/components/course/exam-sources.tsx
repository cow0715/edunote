'use client'
import { ActionControl, AlertMessage } from '@/components/ui/interaction'
import { Input as FieldInput } from '@/components/ui/input'
import { ViewStatus } from '@/components/ui/view-status'

import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BookOpen, ExternalLink, Plus } from 'lucide-react'
import { useSettingsEditState } from '@/components/grade/settings-edit-state'
import { Button } from '@/components/ui/button'
import { RefreshStatus } from './refresh-status'
import { usePanelRefresh } from './course-panel'

export const AssignmentDestination = createContext('')

type SourceProps = { classId: string; weekId: string }
type Material = {
  ref: { id: string; kind: string; versionId: string }
  title: string
  review: string
  teacherMock?: { course: string; paperNo: number; form: string; format?: string; total: number | null }
  counts: { expected: number | null; confirmed: number | null }
  capabilities: { assignCourse: boolean }
  blockers: string[]
}
type Page = { items: Material[]; nextCursor: string | null; unavailableKinds: string[] }

function ready(item: Material) {
  const count = item.counts.expected
  return item.ref.kind === 'teacher_mock' && item.review === 'approved' &&
    item.capabilities.assignCourse && item.blockers.length === 0 &&
    (item.teacherMock?.format === 'ex2' || item.teacherMock?.format === 'pdf') &&
    (count === 12 || count === 45) && item.teacherMock.total !== null && item.teacherMock.total > 0
}

function LibraryPicker({classId,weekId}: SourceProps) {
  const destination = useContext(AssignmentDestination)
  const refresh = usePanelRefresh()
  const [term,setTerm] = useState('')
  const [query,search] = useState('')
  const [cursor,go] = useState('')
  const [choice,select] = useState<Material>()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  useSettingsEditState('exam-library',!!choice,busy)
  const page = useQuery<Page>({
    queryKey:['week-materials',classId,weekId,query,cursor],
    queryFn: async ({signal})=>{
      const params=new URLSearchParams({kind:'teacher_mock',limit:'12'})
      if(query)params.set('q',query)
      if(cursor)params.set('cursor',cursor)
      const response=await fetch('/api/materials?'+params,{signal,cache:'no-store'})
      if(!response.ok)throw Error('자료 조회 실패')
      const data:Page=await response.json()
      if(data.unavailableKinds.includes('teacher_mock'))throw Error('자료 조회 실패')
      return data
    },
    retry:false
  })
  async function assign(item: Material) {
    if(busy||!destination||!ready(item))return
    setBusy(true)
    setError('')
    try {
      const response=await fetch('/api/course/packages/'+classId+'/'+weekId,{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({materialId:item.ref.id})
      })
      const result=await response.json()
      if(!response.ok){setError(result.error||'배정하지 못했습니다.');return}
      setNotice(result.message||'이 주차에 배정했습니다.')
      select(undefined)
      refresh?.()
    } catch {
      setError('배정 결과를 확인할 수 없습니다. 주차 시험 목록을 새로고침해 주세요.')
    } finally {setBusy(false)}
  }
  if(choice)return <div className="grid gap-3 rounded-panel bg-card p-4">
    <h3 className="font-bold">시험 배정 확인</h3>
    <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm [&_dt]:text-muted-foreground">
      <dt>대상</dt><dd>{destination||'반과 주차를 확인해 주세요.'}</dd>
      <dt>시험</dt><dd>{choice.title}</dd>
      <dt>회차 · 판본</dt><dd>{choice.teacherMock?.course} {choice.teacherMock?.paperNo}회 · {choice.teacherMock?.form}</dd>
      <dt>구성</dt><dd>{choice.counts.expected===45?'풀':'하프'} · {choice.counts.expected}문항 · {choice.teacherMock?.total}점</dd>
    </dl>
    <p className="text-[13px] text-muted-foreground">이 주차의 수강생에게 시험이 배정됩니다. 학생용 파일 공개는 별도로 설정합니다.</p>
    {error&&<AlertMessage className="text-sm text-destructive">{error}</AlertMessage>}
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="ghost" className="min-h-11" disabled={busy} onClick={()=>{select(undefined);setError('')}}>다시 선택</Button>
      <Button variant="action" className="min-h-11" disabled={busy||!destination} onClick={()=>void assign(choice)}>{busy?'배정 중…':'이 주차에 배정'}</Button>
    </div>
  </div>
  return <div className="grid gap-2">
    <form className="flex gap-2" onSubmit={event=>{event.preventDefault();go('');search(term.trim())}}>
      <FieldInput type="search" aria-label="시험 검색" className="min-w-0 flex-1 rounded-xl border bg-background px-3 text-base" value={term} onChange={event=>setTerm(event.target.value)} placeholder="시험명 검색" maxLength={120}/>
      <Button type="submit" className="min-h-11">검색</Button>
    </form>
    {notice&&<p role="status">{notice}</p>}
    {page.isPending?<ViewStatus loading role="status">자료를 불러오는 중…</ViewStatus>:page.isError?
      <AlertMessage>자료를 불러올 수 없습니다. <Button className="min-h-11" onClick={()=>void page.refetch()}>다시 시도</Button></AlertMessage>:
      <>
        {!page.data.items.some(ready)&&<p className="py-2 text-sm text-muted-foreground">현재 목록에 배정 가능한 시험이 없습니다.</p>}
        {page.data.items.filter(ready).map(item=><ActionControl treatment="row" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border p-3 text-left hover:bg-muted" key={item.ref.id} onClick={()=>{select(item);setNotice('')}}>
          <span><strong>{item.title}</strong><span className="block text-[13px] text-muted-foreground">{item.teacherMock?.form} · {item.counts.expected}문항 · {item.teacherMock?.total}점</span></span>
          <span className="shrink-0 font-semibold">선택</span>
        </ActionControl>)}
        <div className="flex gap-2">
          {cursor&&<Button variant="ghost" className="min-h-11" onClick={()=>go('')}>처음으로</Button>}
          {page.data.nextCursor&&<Button variant="outline" className="min-h-11" onClick={()=>go(page.data.nextCursor!)}>다음 자료</Button>}
        </div>
      </>}
    <a target="_blank" rel="noreferrer" href="/materials?kind=teacher_mock" className="inline-flex min-h-11 items-center gap-2 text-sm hover:underline">자료실에서 검토 이어가기 <ExternalLink className="size-4"/></a>
  </div>
}

export function ExamSources({classId,weekId,empty,count,library,children}:SourceProps & {
  empty:boolean;count?:number;library:boolean;children:ReactNode
}) {
  const [expanded,toggle]=useState(false)
  const [picker,showPicker]=useState(false)
  return <div className="min-w-0">
    <div className="flex flex-wrap items-center gap-1">
      <h2 data-admin-tour="register" className="mr-auto text-[15px] font-bold">{empty?'모의고사 등록':'이번 주 모의고사'} {!empty&&count!==undefined&&<span className="text-sm font-medium text-muted-foreground">{count}회</span>}</h2>
      {!empty&&<Button variant="outline" size="sm" className="min-h-11" onClick={()=>toggle(!expanded)} aria-expanded={expanded}>
        <Plus aria-hidden className={expanded?'rotate-45':''}/>{expanded?'닫기':'시험 추가'}
      </Button>}
      <RefreshStatus/>
    </div>

    <div hidden={!expanded&&!empty} className="mt-3 max-w-3xl divide-y">
      {children}
      {library&&<>
        <div className="py-2">
          <Button variant="ghost" className="min-h-11" aria-expanded={picker} onClick={()=>showPicker(!picker)}><BookOpen/>자료실에서 선택</Button>
          {picker&&<LibraryPicker classId={classId} weekId={weekId}/>}
        </div>
        <div className="grid gap-2 py-3">
          <h3 className="font-semibold">새 시험 만들기</h3>
          <div className="flex flex-wrap gap-3">
            <Button asChild variant="outline" className="min-h-11"><a href="/materials?view=teacher_pdf" target="_blank" rel="noreferrer">PDF로 만들기 <ExternalLink/></a></Button>
            <Button asChild variant="outline" className="min-h-11"><a href="/materials?view=teacher_mock" target="_blank" rel="noreferrer">제작 ZIP 가져오기 <ExternalLink/></a></Button>
          </div>
          <p className="mt-2 text-[13px] text-muted-foreground">새 탭에서 원본을 검토·승인한 뒤 여기서 선택하세요. PDF는 파일당 32MB, 최대 200쪽입니다. 직접 입력은 무료이며 AI 판독 전 비용을 확인합니다.</p>
        </div>
      </>}
    </div>
  </div>
}
