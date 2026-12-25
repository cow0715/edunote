import { reviewLabel } from '@/lib/mock-retries'
import { ChevronRight, CircleCheck } from 'lucide-react'
import { TaskDestination, type TaskInfo } from './task-face'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { Card } from '@/app/share/[token]/share-components'
import { ATT_DOT, ATT_LABEL_KO } from '@/app/share/[token]/share-tokens'
import { fmtShortDate } from '@/app/share/[token]/share-utils'
import type { Sheet } from '@/lib/homework-sheet'

// In-page actions keep native hash navigation. Live tasks keep Next's route handling.
export function TaskLink({href,children,task}:{href:string;children:string;task?:TaskInfo}) {
  if(task)return <Link href={href} prefetch={false} className="student-task-card"><TaskDestination task={task} label={children}/></Link>
  const className = 'mt-3 flex min-h-12 items-center justify-between rounded-xl motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)]'
  const content = <>{children}<ChevronRight size={20} aria-hidden="true"/></>
  return href.startsWith('#')
    ? <a href={href} className={className}>{content}</a>
    : <Link href={href} prefetch={false} className={className}>{content}</Link>
}

export type WeeklySheet = Sheet & {week_id:string}

function TaskIndicator({done}:{done:boolean}) {
  return done ? <CircleCheck size={17} className="shrink-0 text-[var(--share-blue-deep)]" aria-hidden/>
    : null
}

export type WeeklyOverview = {
  attendance: {class_id:string; date:string; status:'present'|'absent'|'late'}[]
  familySheets?: WeeklySheet[]
}
export type WorkRow = {
  id: string
  week: string
  pending: boolean
  body: ReactNode
  status: 'input' | 'retry' | 'review' | 'open' | 'done' | 'unpublished' | 'missing' | 'homework'
  name: string
  completedLabel?:string
  resultHref?:string
  remaining?: number
}

function familyHeadline(rows: WorkRow[]) {
  const exams = rows.filter(row => row.status === 'input' || row.status === 'open' || row.status === 'retry')
  const sheet = rows.find(row => row.status === 'homework')
  const homework = sheet?.remaining ? '숙제 '+sheet.remaining+'개' : ''
  if (exams.length > 1) {
    if (exams.every(row => row.status === 'retry')) return '두 시험 모두 재시험이 남았어요.'
    if (exams.every(row => row.status === 'input')) return '두 시험 모두 입력 전이에요.'
    return '두 시험 모두 진행 중이에요.'
  }
  const exam = exams[0]
  if (exam?.status === 'retry') {
    const retry = '단어 재시험'
    return retry + (homework ? '과 '+homework+'가' : '이') + ' 남았어요.'
  }
  if (exam?.status === 'input') return exam.name + (exam.name === '단어시험' ? ' 결과' : ' 답안') + ' 입력 전이에요.'
  if (exam?.status === 'open') return '단어시험에 응시 중이에요.'
  if (rows.some(row => row.status === 'missing')) return '숙제지를 제출하지 않았어요.'
  if (homework) return homework + '가 남았어요.'
  if (rows.some(row => row.status === 'review')) return '조교가 단어시험을 확인 중이에요.'
  if (rows.some(row => row.status === 'unpublished')) return '모의고사 결과 공개 전이에요.'
  if (rows.length === 3 && rows.every(row => row.status === 'done')) return '이번 주 학습을 모두 마쳤어요.'
  return '이번 주 학습 현황'
}

export function TaskLine({name, indicator, detail, value, note, warn=false}:{
  name:string; indicator?:boolean; detail?:string; value?:string; note:string; warn?:boolean
}) {
  return <div className="flex min-w-0 items-center gap-3">
    {indicator !== undefined && <TaskIndicator done={indicator}/>}
    <div className="min-w-0 flex-1">
      <b className="text-[15px]">{name}</b>
      {detail && <p className="mt-0.5 text-[13px] leading-snug text-[var(--share-muted)] [overflow-wrap:anywhere]">{detail}</p>}
    </div>
    <div className="max-w-[48%] text-right tabular-nums [overflow-wrap:anywhere]">
      {value && <b className="block text-[16px] tracking-tight">{value}</b>}
      {note && <span className={'block text-[12px] font-semibold '+(warn?'text-[var(--share-red-deep)]':'text-[var(--share-muted)]')}>{note}</span>}
    </div>
  </div>
}

export function mockWorkRow({
  exam, weekId, attempted, grade, left, own, studentHome, overview, href,
}: {
  exam: {id: string; title: string}
  weekId: string
  attempted: boolean
  grade: {score: number; total: number; wrong?:unknown[]} | null
  left: number
  roundCount: number
  own: boolean
  studentHome: boolean
  overview: boolean
  href: string
}): WorkRow {
  const pending = !attempted
  const note = !attempted ? (own ? '답안 입력 전' : '미응시') : !grade ? '공개 대기'
    : grade.wrong?.length ? reviewLabel(grade.wrong.length,left) : '제출 완료'
  return {
    id: exam.id, week: weekId, pending, name: '모의고사', completedLabel: exam.title,
    status: !attempted ? 'input' : !grade ? 'unpublished' : 'done',
    body: studentHome && own && pending
      ? <TaskLink href={href} task={{name:'모의고사',detail:exam.title,note}}>{overview?'모의고사 답안 입력':'답안 입력하기'}</TaskLink>
      : <>
      <TaskLine name="모의고사" detail={exam.title} indicator={studentHome ? !pending : undefined}
        value={grade ? grade.score+' / '+grade.total+'점' : undefined} note={note}/>
      {own && (pending || left > 0) && <TaskLink href={href}>
        {attempted ? '남은 오답 다시 풀기' : overview ? '모의고사 답안 입력' : '답안 입력하기'}
      </TaskLink>}
    </>,
  }
}

export function CompletedExams() {
  return <p role="status" className="rounded-2xl bg-[var(--share-blue-bg)] px-4 py-3 text-sm font-bold text-[var(--share-blue-deep)]">이번 주 시험을 모두 마쳤어요.</p>
}

export function WeeklyCard({thisWeek,past,started,own,all,overview,studentHome,guardianHome,extra}:{
  thisWeek:WorkRow[];past:WorkRow[];started:{id:string;class_id:string;start_date:string;week_number:number}[]
  own:boolean;all:boolean;overview?:WeeklyOverview;studentHome:boolean;guardianHome:boolean;extra:boolean
}){
  const tracked = thisWeek.filter(row => row.status !== 'missing')
  const remaining = tracked.filter(t=>t.pending).length
  const pastWeeks = started.filter(w => past.some(t => t.week === w.id))
  const activeWeeks = started.filter(w => thisWeek.some(t => t.week === w.id))
  const oneWeek = activeWeeks.length === 1 ? activeWeeks[0] : null
  const attendance = oneWeek && overview?.attendance.find(row => row.class_id === oneWeek.class_id && row.date === oneWeek.start_date)?.status
  const priority = (row:WorkRow) => !row.pending ? 3 : row.status==='missing' ? 2 : row.status==='homework' ? 1 : 0
  const progress = studentHome && tracked.length>0
    ? <span className="shrink-0 text-[13px] font-bold tabular-nums text-[var(--share-blue-deep)]">{tracked.length-remaining} / {tracked.length} 완료</span>
    : own?(remaining?remaining+'개':thisWeek.length?'이번 주 완료':'이번 주 시험 없음'):'최초 성적 · 복습 현황'
  const title = all && own ? '남은 시험' : own ? '이번 주 할 일' : '이번 주 시험'
  const done = thisWeek.length > 0 && thisWeek.every(row => row.status === 'done')
  const heading = guardianHome && oneWeek ? attendance==='absent'?'이번 주 수업에 결석했어요.':familyHeadline(thisWeek)
    : studentHome && done ? '이번 주 학습 완료' : studentHome && remaining ? remaining===1 && tracked.some(t=>t.pending&&t.status==='homework')?'숙제를 확인해 주세요': '남은 할 일 '+remaining+'개' : title
  const showPast = past.length > 0
  return <Card title={overview?undefined:title} aside={overview?undefined:all&&own?(remaining+past.length)+'개':progress} riseIndex={0}>
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {overview && <div>
        {oneWeek && <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold">
          <span className="text-[var(--share-blue-deep)]">{oneWeek.week_number}주차 · {fmtShortDate(oneWeek.start_date)}</span>
          {attendance && <span className="flex items-center gap-1.5 rounded-full bg-[var(--share-box-on-card)] px-2.5 py-1 text-[var(--share-body2)]">
            <span aria-hidden className="size-1.5 rounded-full" style={{background:ATT_DOT[attendance]}}/>
            {ATT_LABEL_KO[attendance]}
          </span>}
        </div>}
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
          <h2 className="text-[23px] font-bold leading-[1.32] tracking-[-0.025em] text-balance">
            {thisWeek.length ? heading : own ? '지난 주차 할 일' : '지난 수업 기록'}
          </h2>
          {studentHome && tracked.length > 0 && progress}
        </div>
      </div>}
      {studentHome&&tracked.length>0&&<div aria-hidden className="flex gap-1">
        {tracked.map((row,i)=><span key={row.id} className={'h-1 flex-1 rounded-full '+(i<tracked.length-remaining?'bg-[var(--share-blue)]':'bg-[var(--share-line-strong)]')}/>)}
      </div>}
      {activeWeeks.map(w=>{
        const rows = thisWeek.filter(t => t.week===w.id)
        if (studentHome) rows.sort((a,b)=>priority(a)-priority(b))
        return <div key={w.id}>
          {activeWeeks.length > 1 && <p className="mb-1 text-xs font-bold text-[var(--share-muted)]">{w.week_number}주차</p>}
          <div className="divide-y divide-[var(--share-line-strong)]">
            {rows.map((row,i)=><div key={row.id}
              className={'py-3.5 first:pt-1 last:pb-0 [&>form]:pb-0 '+
                (studentHome && i>0 && !row.pending ? '[&>a]:bg-[var(--share-blue-bg)] [&>a]:text-[var(--share-blue-deep)]' : '')}>
              {studentHome&&row.status==='done'&&row.name==='단어시험'&&!row.resultHref
                ? <div className="flex items-center gap-2 text-sm font-semibold text-[var(--share-body2)]"><TaskIndicator done/><span>{row.name} 완료</span><span className="ml-auto min-w-0 truncate text-xs font-medium text-[var(--share-muted)]">{row.completedLabel}</span></div>
                :row.body}
            </div>)}
          </div>
        </div>
      })}
      {extra&&<p className="text-xs text-[var(--share-muted)]">같은 주차의 다른 시험은 {own?'시험':'주간기록'} 탭에서 확인하세요.</p>}
      {showPast && <details open={overview && !thisWeek.length ? true : undefined} className="border-t border-[var(--share-line)]">
        <summary className="-mb-2 min-h-11 cursor-pointer content-center text-[13px] font-bold text-[var(--share-body2)]">{own?'지난 주차 남은 할 일 '+past.length+'개':guardianHome && thisWeek.length?'지난 주차 미완료 숙제 · '+pastWeeks.length+'주':'지난 기록 · '+pastWeeks.length+'주'}</summary>
        {pastWeeks.map(w=><div key={w.id} className="mt-3 grid gap-2 rounded-xl bg-[var(--share-box-on-card)] p-3">
          <p className="text-xs font-bold text-[var(--share-muted)]">{w.week_number}주차</p>
          {past.filter(t=>t.week===w.id).map(t=><div key={t.id}>{t.body}</div>)}
        </div>)}
      </details>}
    </div>
  </Card>
}
