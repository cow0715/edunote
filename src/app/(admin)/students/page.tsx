'use client'
import { WorkflowSheet } from '@/components/ui/workflow-sheet'
import { StudentMembership } from '@/components/students/student-membership'
import { ActionControl, AlertMessage, DataTable } from '@/components/ui/interaction'
import { ViewStatus } from '@/components/ui/view-status'
import { confirmAction } from '@/components/ui/confirm-action'
import { NativeSelect } from '@/components/ui/native-select'
import { schoolLabel, schoolSearchText } from '@/lib/school-directory'
import {directPortalEnabled} from '@/lib/direct-portal'

import styles from './roster.module.css'
import {useQuery} from '@tanstack/react-query'
import {useSearchParams} from 'next/navigation'
import Link from 'next/link'
import {GuardianBatch} from '@/components/course/guardian-batch'
import {guardianTargets} from '@/lib/guardian-targets'
import {RegistrationInvite} from '@/components/course/registration-invite'
import {InviteManager} from '@/components/course/invite-manager'
import {FamilyReview} from '@/components/course/family-review'
import {studentAccounts} from '@/components/course/notice-actions'
import { Suspense, useEffect, useState, useMemo } from 'react'
import { UserRoundPlus, Users, Trash2, ExternalLink, Send, Search, Download, ChevronUp, ChevronDown, ChevronRight, ChevronsUpDown, FileText } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { StudentFormDialog } from '@/components/students/student-form-dialog'
import { ReportCardListDialog } from '@/components/report-cards/report-card-list-dialog'
import { useStudents, useDeleteStudent, useClassStudents } from '@/hooks/use-students'
import { useClasses } from '@/hooks/use-classes'
import { Student, StudentWithEnrollments } from '@/lib/types'
import * as XLSX from 'xlsx'
import { buildStudentWorkbook } from '@/lib/student-export'
import { toast } from '@/components/ui/feedback'

type SortKey = 'name' | 'school' | 'grade' | 'class' | 'joined_at' | 'left_at'
type SortDir = 'asc' | 'desc'
const STUDENT_LIST_STATE_KEY = 'edunote:students:list-state'

function getJoinedAt(s: StudentWithEnrollments): string | null {
  const dates = s.class_student.map((e) => e.joined_at).filter(Boolean) as string[]
  if (dates.length === 0) return null
  return dates.sort()[0]
}

function getLeftAt(s: StudentWithEnrollments): string | null {
  const enrollments = s.class_student
  if (enrollments.length === 0) return null
  const allLeft = enrollments.every((e) => !!e.left_at)
  if (!allLeft) return null
  const dates = enrollments.map((e) => e.left_at).filter(Boolean) as string[]
  return dates.sort().at(-1) ?? null
}

function isWithdrawn(s: StudentWithEnrollments): boolean {
  const e = s.class_student
  if (e.length === 0) return false
  return e.every((en) => !!en.left_at)
}

function getActiveClasses(s: StudentWithEnrollments): string {
  return s.class_student
    .filter((e) => !e.left_at)
    .map((e) => e.class?.name ?? '')
    .filter(Boolean)
    .join(', ')
}

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (sortKey !== col) return <ChevronsUpDown className="h-3.5 w-3.5 text-gray-300 ml-1" />
  return sortDir === 'asc'
    ? <ChevronUp className="h-3.5 w-3.5 text-primary ml-1" />
    : <ChevronDown className="h-3.5 w-3.5 text-primary ml-1" />
}

function fmtDate(d: string | null): string {
  if (!d) return '-'
  return d.slice(0, 10)
}

type StoredListState = {
  searchName?: string
  searchPhone?: string
  searchGrade?: string
  searchClass?: string
  searchStatus?: 'all' | 'active' | 'withdrawn'
  sortKey?: SortKey
  sortDir?: SortDir
}

/** localStorage 값 파싱 — 깨졌으면 null. try/catch 를 컴포넌트 밖에 둬야 React Compiler 가 컴포넌트를 최적화한다. */
function parseStoredListState(raw: string): StoredListState | null {
  try {
    return JSON.parse(raw) as StoredListState
  } catch {
    return null
  }
}

export default function StudentsPage(){
  return <Suspense fallback={<ViewStatus loading>학생 명부 불러오는 중…</ViewStatus>}><StudentList/></Suspense>
}

function StudentList() {
  const params=useSearchParams()
  const accounts=params.get('view')==='accounts'
  const {data:roster,isError:accountError,refetch}=useQuery({queryKey:['students','accounts'],queryFn:()=>studentAccounts()})
  const classId=roster?.classes.find(c=>c.id===params.get('classId'))?.id??'all'
  const byId=useMemo(()=>new Map(roster?.students.map(s=>[s.id,s])),[roster])
  const { data: students, isLoading, isError: studentsError, refetch: reloadStudents } = useStudents()
  const { data: classes = [] } = useClasses()
  const deleteStudent = useDeleteStudent()

  const [newId,setNewId]=useState<string>()
  const [inviteId,setInviteId]=useState<string>()
  const [saved,setSaved]=useState<string>()
  const [detailId,setDetailId]=useState<string>()
  const detail=students?.find(s=>s.id===detailId)
  const account=detail?byId.get(detail.id):undefined
  const [showFilters,setShowFilters]=useState(false)
  const [connection,setConnection]=useState('all')

  const [dialogOpen, setDialogOpen] = useState(false)
  const [reportCardTarget, setReportCardTarget] = useState<Student | null>(null)
  const [searchName, setSearchName] = useState('')

  const [searchGrade, setSearchGrade] = useState('')
  const [searchClass, setSearchClass] = useState('')
  const [searchStatus, setSearchStatus] = useState<'all' | 'active' | 'withdrawn'>('active')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [listStateRestored, setListStateRestored] = useState(false)

  // localStorage 복원은 마운트 시 1회. 렌더 중에 읽으면 SSR 에 window 가 없어 hydration 이 어긋나므로
  // effect 가 맞다 — 캐스케이드 렌더도 첫 마운트 한 번뿐이라 린트만 끈다.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const saved = window.localStorage.getItem(STUDENT_LIST_STATE_KEY)
    if (!saved) {
      setListStateRestored(true)
      return
    }
    const state = parseStoredListState(saved)
    if (!state) {
      window.localStorage.removeItem(STUDENT_LIST_STATE_KEY)
    } else {
      setSearchName(state.searchName || state.searchPhone || '')
      setSearchGrade(state.searchGrade ?? '')
      setSearchClass(state.searchClass ?? '')
      setSearchStatus(state.searchStatus ?? 'active')
      setSortKey(state.sortKey ?? 'name')
      setSortDir(state.sortDir ?? 'asc')
    }
    setListStateRestored(true)
  }, [])
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!listStateRestored) return
    window.localStorage.setItem(STUDENT_LIST_STATE_KEY, JSON.stringify({
      searchName,
      searchGrade,
      searchClass,
      searchStatus,
      sortKey,
      sortDir,
    }))
  }, [listStateRestored, searchName, searchGrade, searchClass, searchStatus, sortKey, sortDir])

  const { data: classStudents, isLoading: classLoading, isError: classError, refetch: reloadClass } = useClassStudents(searchClass)
  const classStudentIds = useMemo(
    () => new Set((classStudents ?? []).map((cs: { student_id: string }) => cs.student_id)),
    [classStudents]
  )

  const gradeOptions = useMemo(() => {
    const grades = (students ?? []).map((s) => s.grade).filter((g): g is string => !!g)
    return [...new Set(grades)].sort()
  }, [students])

  const matching = useMemo(() => {
    const term=searchName.trim().toLowerCase()
    const phoneQuery = term.replace(/\D/g, '')
    let list = (students ?? []).filter((s) => {
      const nameMatch = !term || [s.name,schoolSearchText(s.school),getActiveClasses(s)].some(value=>value?.toLowerCase().includes(term))
      const phoneMatch =
        !!phoneQuery && /^[\d\s()+-]+$/.test(term) &&
        [s.phone, s.father_phone, s.mother_phone].some(
          (p) => p && p.replace(/\D/g, '').includes(phoneQuery)
        )
      const gradeMatch = !searchGrade || s.grade === searchGrade
      const classMatch = !searchClass || classStudentIds.has(s.id)
      const withdrawn = isWithdrawn(s)
      const statusMatch =
        searchStatus === 'all' ||
        (searchStatus === 'active' && !withdrawn) ||
        (searchStatus === 'withdrawn' && withdrawn)
      return (nameMatch || phoneMatch) && gradeMatch && classMatch && statusMatch
    })

    list = [...list].sort((a, b) => {
      let av: string = '', bv: string = ''
      if (sortKey === 'name') { av = a.name; bv = b.name }
      else if (sortKey === 'school') { av = a.school ?? ''; bv = b.school ?? '' }
      else if (sortKey === 'grade') { av = a.grade ?? ''; bv = b.grade ?? '' }
      else if (sortKey === 'class') { av = getActiveClasses(a); bv = getActiveClasses(b) }
      else if (sortKey === 'joined_at') { av = getJoinedAt(a) ?? ''; bv = getJoinedAt(b) ?? '' }
      else if (sortKey === 'left_at') { av = getLeftAt(a) ?? ''; bv = getLeftAt(b) ?? '' }
      const cmp = av.localeCompare(bv, 'ko')
      return sortDir === 'asc' ? cmp : -cmp
    })

    return list
  }, [students, searchName, searchGrade, searchClass, searchStatus, classStudentIds, sortKey, sortDir])

  const segments = useMemo(() => {
    const result:Record<string,StudentWithEnrollments[]>={student:[],guardian:[],attention:[]}
    for(const student of matching){
      const m=byId.get(student.id)
      if(!m?.classIds.length)continue
      if(m.status==='미가입')result.student.push(student)
      if(m.guardians.some(g=>!g.linked))result.guardian.push(student)
      if(!['연결 완료','미가입'].includes(m.status)||!m.guardians.length)result.attention.push(student)
    }
    return result
  },[matching,byId])
  const filtered=segments[connection]??matching

  const historyClass=accounts?classId:searchClass||'all'
  const filtersUsed=[!!searchGrade,!!searchClass,searchStatus!=='active'].filter(Boolean).length
  const hasFilter = !!(searchName || connection!=='all' || searchGrade || searchClass || searchStatus !== 'active')

  function resetFilters() {
    setSearchName('')
    setConnection('all')
    setSearchGrade('')
    setSearchClass('')
    setSearchStatus('active')
  }

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  function handleEdit(s: Student) {
    setDetailId(s.id)
  }

  async function handleDelete(id: string) {
    if (await confirmAction('학생을 삭제하시겠습니까? 관련 데이터가 모두 삭제됩니다.')) {
      deleteStudent.mutate(id)
    }
  }

  function handleCreate() {
    setDialogOpen(true)
  }

  function handleExportExcel() {
    if (!students || !classes) return
    try {
      const wb = buildStudentWorkbook(students, classes)
      XLSX.writeFile(wb, `학생목록_${new Date().toISOString().slice(0, 10)}.xlsx`)
    } catch {
      toast.error('학생 목록을 내보내지 못했습니다. 다시 시도해 주세요.')
    }
  }

  const thClass = 'px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wide whitespace-nowrap'
  const thSortClass = `${thClass} cursor-pointer hover:text-gray-700 select-none`

  return (
    <div>
      <div className="flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h1 className="text-page font-bold text-foreground">{accounts?'카카오 가입 현황':'학생 관리'}</h1>
          {!accounts&&<p role="status" className="mt-1 text-sm text-muted-foreground">
            {isLoading?"학생 목록 불러오는 중…":students?"전체 "+students.length+"명":""}{!studentsError&&!classLoading&&!classError&&hasFilter&&` · 검색 결과 ${filtered.length}명`}
          </p>}
        </div>
        {!accounts&&
          <Button className="min-h-11" onClick={handleCreate}><UserRoundPlus aria-hidden/>학생 등록</Button>}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3">
        <nav aria-label="학생 관리" className="flex gap-5">
          {([['학생 명부','/students'],['카카오 가입 현황','/students?view=accounts'+(searchClass?'&classId='+encodeURIComponent(searchClass):'')]] as const).map(([label,href],i)=>
            <Link key={label} href={href} aria-current={accounts===Boolean(i)?'page':undefined}
              className="inline-flex min-h-11 items-center border-b-2 border-transparent text-sm font-medium text-muted-foreground aria-[current=page]:border-primary aria-[current=page]:font-bold aria-[current=page]:text-foreground">{label}</Link>)}
        </nav>
        <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary" href={'/notifications?view=history'+(historyClass!=='all'?'&classId='+encodeURIComponent(historyClass):'')}>알림 관리 · 발송 이력<ChevronRight className="size-4"/></Link>
      </div>
      <FamilyReview/>
      {accounts&&<div className="h-3"/>}
      {accountError&&<Button variant="outline" onClick={()=>refetch()}>가입 상태 다시 불러오기</Button>}
      {accounts?roster?<InviteManager key={classId+':'+(params.get('studentId')??'roster')} {...roster} classId={classId}
        focusId={params.get('studentId')??undefined} refreshAccounts={()=>void refetch()} editMember={id=>{const s=students?.find(row=>row.id===id);if(s)handleEdit(s)}}/>:!accountError&&<p>가입 상태 확인 중…</p>:<>
      {/* 검색 필터 */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <div className="relative min-w-0 flex-1 basis-44">
          <Search className="pointer-events-none absolute left-3 top-4 size-4 text-muted-foreground" />
          <Input placeholder="이름, 학교, 반, 연락처 검색" aria-label="이름, 학교, 반, 연락처 검색"
            value={searchName} onChange={e=>setSearchName(e.target.value)} className="min-h-12 border-transparent bg-card pl-9 text-base"/>
        </div>
        <WorkflowSheet open={showFilters} onOpenChange={setShowFilters} trigger={'필터·정렬'+(filtersUsed?' '+filtersUsed:'')}
          title="학생 찾기" description="조건을 바꾸면 목록에 바로 반영돼요." done={filtered.length+'명 보기'}>
        <div className="grid gap-3 [&_select]:w-full [&_select]:bg-muted">
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">학년
          <NativeSelect
          aria-label="학년 필터" value={searchGrade}
          onChange={(e) => setSearchGrade(e.target.value)}
          className="min-h-11 min-w-0 max-w-full rounded-control border-transparent bg-card px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">전체 학년</option>
          {gradeOptions.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </NativeSelect>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">반
          <NativeSelect
          aria-label="반 필터" value={searchClass}
          onChange={(e) => setSearchClass(e.target.value)}
          className="min-h-11 min-w-0 max-w-full rounded-control border-transparent bg-card px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="">전체 반</option>
          {classes.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </NativeSelect>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">재원 상태
          <NativeSelect
          aria-label="재원 상태 필터" value={searchStatus}
          onChange={(e) => setSearchStatus(e.target.value as 'all' | 'active' | 'withdrawn')}
          className="min-h-11 min-w-0 max-w-full rounded-control border-transparent bg-card px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-primary"
        >
          <option value="all">전체 상태</option>
          <option value="active">재원·미배정</option>
          <option value="withdrawn">퇴원</option>
        </NativeSelect>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">정렬 기준
          <NativeSelect aria-label="정렬 기준" value={sortKey} onChange={e=>setSortKey(e.target.value as SortKey)}>
          {Object.entries({name:'이름',school:'학교',grade:'학년',class:'반',joined_at:'등록일',left_at:'퇴원일'}).map(([key,title])=><option key={key} value={key}>{title}순</option>)}
        </NativeSelect>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-semibold">정렬 방향
          <NativeSelect aria-label="정렬 방향" value={sortDir} onChange={e=>setSortDir(e.target.value as SortDir)}>
          <option value="asc">오름차순</option><option value="desc">내림차순</option>
        </NativeSelect>
        </label>
        <Button variant="ghost" className="min-h-11" onClick={()=>{resetFilters();setSortKey('name');setSortDir('asc')}}>검색과 정렬 초기화</Button>
        <Button className="min-h-11" variant="outline" onClick={handleExportExcel} disabled={!students?.length}><Download/>엑셀 내보내기</Button>
        </div>
        </WorkflowSheet>
        {hasFilter&&<Button variant="ghost" className="min-h-11 px-2" onClick={resetFilters}>초기화</Button>}
      </div>
      {roster&&!!students?.length&&<details className="group mt-3 rounded-panel bg-card px-4 open:pb-4">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          가입 상태로 찾기 · {connection==='all'?'보호자 가입 안내':connection==='guardian'?'보호자 미가입':connection==='student'?'학생 미가입':'연락처 확인'}
          <ChevronRight aria-hidden className="size-4 group-open:rotate-90"/>
        </summary>
        <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="수강 중인 학생 가입 상태" className="grid flex-1 basis-80 grid-cols-3 gap-1 rounded-[18px] bg-muted p-1 sm:max-w-lg">
        {([['attention','연락처 확인'],['student','학생 미가입'],['guardian','보호자 미가입']] as const).map(([key,label])=>{
          const active=connection===key
          return <ActionControl key={key} type="button" aria-pressed={active}
            className={'flex min-h-11 flex-col items-center justify-center gap-1 rounded-xl px-1 py-1 text-xs font-medium sm:flex-row sm:gap-2 sm:text-sm '+(active?'bg-[var(--control-selected)] font-bold text-[var(--control-on-selected)]':'text-muted-foreground hover:text-foreground')}
            onClick={()=>setConnection(active?'all':key)}>
            <span>{label}</span><b className={active?'text-sm tabular-nums text-inherit':'text-sm tabular-nums text-foreground'}>{segments[key].length}명</b>
          </ActionControl>
        })}
        </div>
        <GuardianBatch targets={guardianTargets(filtered,byId)} classId={classId}/>
        </div>
      </details>}
      {roster&&connection==='attention'&&<p className="mt-2 text-sm text-muted-foreground">학생 번호·동의 상태 또는 보호자 번호를 확인해 주세요. 이름을 누르면 수정할 수 있어요.</p>}
      {!showFilters&&filtersUsed>0&&<p className="mt-2 break-words text-xs text-muted-foreground">{[searchStatus==='active'?'재원·미배정':searchStatus==='withdrawn'?'퇴원':'전체 재원 상태',searchGrade,classes.find(c=>c.id===searchClass)?.name].filter(Boolean).join(' · ')}</p>}

      <div className="mt-4">
        {studentsError||(searchClass&&classError)?(
          <AlertMessage as="div" className="flex flex-wrap items-center justify-center gap-3 rounded-panel bg-card p-6 text-sm">
            {studentsError?'학생 목록을 불러오지 못했어요.':'선택한 반의 명단을 불러오지 못했어요.'}
            <Button variant="outline" onClick={()=>void (studentsError?reloadStudents():reloadClass())}>다시 조회</Button>
          </AlertMessage>
        ):isLoading || (searchClass&&classLoading) ? (
          <div role="status" aria-label="학생 목록 조회 중" className="space-y-2">
            {[...Array(4)].map((_, i) => (
              <div key={i} className="h-12 rounded-xl bg-gray-100 animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-panel bg-card py-16 text-center">
            <Users className="mb-3 h-10 w-10 text-gray-300" />
            <p className="text-sm text-gray-500">
              {students?.length === 0 ? '등록된 학생이 없어요' : '검색 결과가 없어요'}
            </p>
            {students?.length === 0 && (
              <Button variant="outline" className="mt-4" onClick={handleCreate}>
                첫 학생 등록하기
              </Button>
            )}
          </div>
        ) : (
          <div className={styles.roster+" rounded-panel bg-card"}>
            <DataTable className="w-full text-sm">
              <thead className={'border-b bg-muted '+(showFilters?'':'max-lg:hidden!')}>
                <tr>
                  <th className={thSortClass} aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('name')}>
                      이름
                      <SortIcon col="name" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thSortClass} aria-sort={sortKey === 'school' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('school')}>
                      학교
                      <SortIcon col="school" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thSortClass} aria-sort={sortKey === 'grade' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('grade')}>
                      학년
                      <SortIcon col="grade" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thClass}>학생 연락처</th>
                  <th className={thClass}>부 연락처</th>
                  <th className={thClass}>모 연락처</th>
                  <th className={thSortClass} aria-sort={sortKey === 'class' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('class')}>
                      반
                      <SortIcon col="class" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thSortClass} aria-sort={sortKey === 'joined_at' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('joined_at')}>
                      등록일
                      <SortIcon col="joined_at" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thSortClass} aria-sort={sortKey === 'left_at' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <ActionControl type="button" className="flex items-center focus-visible:outline-2 focus-visible:outline-ring" onClick={() => handleSort('left_at')}>
                      퇴원일
                      <SortIcon col="left_at" sortKey={sortKey} sortDir={sortDir} />
                    </ActionControl>
                  </th>
                  <th className={thClass}>상태</th>
                  <th className={`${thClass} text-right`}>관리</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((s) => {
                  const member=byId.get(s.id)
                  const withdrawn = isWithdrawn(s)
                  return (
                    <tr key={s.id} data-saved={saved===s.id} onAnimationEnd={()=>{if(saved===s.id)setSaved(undefined)}} data-expanded="false" onClick={e=>{if(!(e.target as HTMLElement).closest("button,a,input"))handleEdit(s)}} className="cursor-pointer hover:bg-[var(--control-bg)] focus-within:bg-[var(--control-bg)] transition-colors group">
                      <td className="px-4 py-3 font-medium text-gray-900 whitespace-nowrap">
                        <ActionControl treatment="row" className="inline-flex min-h-11 items-center gap-1 text-left font-semibold hover:underline" aria-label={`${s.name} 정보 수정`} title="학생 정보 수정" onClick={()=>handleEdit(s)}>
                          {s.name}
                        </ActionControl>
                        {member&&<Link href={'/students?view=accounts&studentId='+member.id} aria-label={s.name+' 가족별 가입 상태와 발송 이력'} className="flex min-h-11 items-center text-[13px] text-muted-foreground hover:text-primary">학생 {member.linked?"가입 완료":member.status} · 보호자 {member.guardians.length?member.guardians.filter(g=>g.linked).length+'/'+member.guardians.length+'명 가입':'번호 없음'}<ChevronRight className="size-4"/></Link>}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {[schoolLabel(s.school),s.grade].filter(Boolean).join(' · ')}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {s.grade || '-'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {s.phone || '-'}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {s.father_phone || '-'}
                        {member?.guardians.filter(g=>g.role==='father').map(g=><span className="block text-xs text-muted-foreground" key={g.role}>{g.linked?'연결 완료':'미가입'}</span>)}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {s.mother_phone || '-'}
                        {member?.guardians.filter(g=>g.role==='mother').map(g=><span className="block text-xs text-muted-foreground" key={g.role}>{g.linked?'연결 완료':'미가입'}</span>)}
                      </td>
                      <td className="min-w-56 max-w-72 px-4 py-3 text-gray-600 break-keep leading-relaxed">
                        {getActiveClasses(s) || (withdrawn ? <span className="text-gray-400 text-xs">퇴원</span> : '-')}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {fmtDate(getJoinedAt(s))}
                      </td>
                      <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                        {fmtDate(getLeftAt(s))}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {withdrawn ? (
                          <Badge variant="secondary" className="text-xs bg-gray-100 text-gray-500">퇴원</Badge>
                        ) : s.class_student.length === 0 ? (
                          <Badge variant="secondary" className="text-xs bg-yellow-50 text-yellow-600 border-yellow-200">미배정</Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs bg-blue-50 text-blue-600 border-blue-200">재원</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1">
                          {member&&member.classIds.length>0&&(member.status==='미가입'||member.guardians.some(g=>!g.linked))&&
                            <Button aria-label="가입 안내" variant="ghost" className="min-h-11 px-3 text-primary" onClick={()=>setInviteId(s.id)}>{member.status==="미가입"?"학생 가입 안내":"보호자 가입 안내"}</Button>}
                          <Button aria-label="연락처·상세" title="연락처·상세" variant="ghost" className="size-11" onClick={()=>handleEdit(s)}><ChevronRight/></Button>
                          {!directPortalEnabled && <Button variant="ghost" className="min-h-11 px-3" onClick={()=>window.open('/share/'+s.share_token,'_blank','noopener,noreferrer')}>리포트</Button>}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </DataTable>
          </div>
        )}
      </div>

      </>}
      {detail&&<StudentFormDialog onSaved={setSaved} key={detail.id} open editTarget={detail} roster={students} account={account}
        description={isWithdrawn(detail)?'퇴원':getActiveClasses(detail)||'미배정'}
        onClose={()=>setDetailId(undefined)}
        actions={<>
          <div className="grid grid-cols-1 gap-2 min-[375px]:grid-cols-2 [&_button]:whitespace-normal">
            {(['student','parent'] as const).map(role=><Button key={role} variant="secondary"
              onClick={()=>window.open('/portal-preview/'+detail.id+'?role='+role,'_blank','noopener,noreferrer')}>
              <ExternalLink/>{role==='student'?'학생':'학부모'} 화면 미리보기
            </Button>)}
            <Button variant="secondary" onClick={()=>{setDetailId(undefined);setReportCardTarget(detail)}}><FileText/>성적표</Button>
            {!directPortalEnabled && <Button variant="secondary" onClick={()=>window.open('/share/'+detail.share_token,'_blank','noopener,noreferrer')}><ExternalLink/>학부모 리포트</Button>}
          </div>
          {account&&<div className="flex flex-wrap items-center justify-between gap-2">
            <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary" href={'/students?view=accounts&studentId='+detail.id} onClick={()=>setDetailId(undefined)}>가족별 가입 상태 <ChevronRight className="size-4"/></Link>
            {!!account.classIds.length&&(account.status==='미가입'||account.guardians.some(g=>!g.linked))&&
              <Button variant="secondary" onClick={()=>{setDetailId(undefined);setInviteId(detail.id)}}><Send/>가입 안내</Button>}
          </div>}
          {account && <StudentMembership member={account} />}
        </>}
        removeAction={<Button type="button" className="text-destructive" variant="ghost" aria-label={detail.name+' 삭제'} disabled={deleteStudent.isPending} onClick={()=>handleDelete(detail.id)}><Trash2/>학생 삭제</Button>}/>}
      {inviteId&&<RegistrationInvite existing={inviteId!==newId} id={inviteId} close={()=>{setInviteId(undefined);setNewId(undefined);void refetch()}}/>}
      {dialogOpen&&<StudentFormDialog onSaved={setSaved} roster={students} onInvite={id=>{setNewId(id);setInviteId(id)}} open onClose={() => setDialogOpen(false)} />}
      {reportCardTarget && (
        <ReportCardListDialog
          open={!!reportCardTarget}
          onClose={() => setReportCardTarget(null)}
          studentId={reportCardTarget.id}
          studentName={reportCardTarget.name}
        />
      )}
    </div>
  )
}
