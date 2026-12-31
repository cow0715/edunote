import { pastSummary, examState } from './learning-status'
import { WeekJumpButton } from './week-jump'
import { LearningSymbol } from './learning-symbol'
import { reviewLabel } from '@/lib/mock-retries'
import { ChevronRight, CircleCheck, ChevronDown } from 'lucide-react'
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
  const className = 'mt-3 flex min-h-12 items-center justify-center gap-2 rounded-xl motion-safe:transition-transform motion-safe:duration-150 motion-safe:active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 bg-[var(--share-blue-solid)] px-4 text-sm font-bold text-[var(--share-on-solid)]'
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
  attendance: {class_id:string; date:string; scanned_at?:string|null; status:'present'|'absent'|'late'}[]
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
  homeworkProgress?: string
  awaitingSubmission?: boolean
  remaining?: number
  reviewLeft?:number
  review?: {due?:string;href:string; left:number}
}

function familyHeadline(rows: WorkRow[], period='이번 주 ') {
  const exams = rows.filter(row => row.status === 'input' || row.status === 'open' || row.status === 'retry')
  const sheet = rows.find(row => row.status === 'homework')
  const homework = sheet?.remaining ? sheet.name+' '+sheet.remaining+'개' : ''
  if (exams.some(row=>row.name==='단어시험'&&row.status==='input')) {
    return homework ? homework+' · 단어시험 결과 입력 전' : '단어시험 결과 입력 전이에요.'
  }
  if (exams.length > 2) return '진행 중인 시험이 '+exams.length+'개 있어요.'
  if (exams.length > 1) {
    if (exams.every(row => row.status === 'retry')) return '재시험 '+exams.length+'개가 남았어요.'
    if (exams.every(row => row.status === 'input')) return homework ? homework+'와 시험 '+exams.length+'개가 남았어요.' : period+'시험 '+exams.length+'개가 남았어요.'
    return '시험 '+exams.length+'개를 진행 중이에요.'
  }
  const exam = exams[0]
  if (exam?.status === 'retry') {
    const retry = '단어 재시험'
    return retry + (homework ? '과 '+homework+'가' : '이') + ' 남았어요.'
  }
  if (exam?.status === 'input') return exam.name + ' 미응시예요.'
  if (exam?.status === 'open') return '단어시험에 응시 중이에요.'
  if (rows.some(row => row.status === 'missing')) return '숙제지를 제출하지 않았어요.'
  if (sheet?.homeworkProgress) return sheet.awaitingSubmission?'숙제 제출 전이에요.':'제출한 숙제에 남은 항목이 있어요.'
  if (homework) return homework + '가 남았어요.'
  if (rows.some(row=>row.homeworkProgress&&row.status==='review')) return '선생님이 숙제를 확인 중이에요.'
  if (rows.some(row => row.status === 'review')) return '조교가 단어시험을 확인 중이에요.'
  if (rows.some(row => row.status === 'unpublished')) return '모의고사 결과 공개 전이에요.'
  if (rows.some(row=>row.reviewLeft)) return '모의고사 오답 복습이 남았어요.'
  if (rows.length > 0 && rows.every(row => row.status === 'done')) return period+'학습을 모두 마쳤어요.'
  return period+'학습 현황'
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
    reviewLeft:grade?left:0,
    review: studentHome && own && grade && left>0 ? {href,left} : undefined,
    status: !attempted ? 'input' : !grade ? 'unpublished' : 'done',
    body: studentHome && own && pending
      ? <TaskLink href={href} task={{name:'모의고사',detail:exam.title,note}}>{overview?'모의고사 답안 입력':'답안 입력하기'}</TaskLink>
      : <>
      <TaskLine name="모의고사" detail={exam.title} indicator={studentHome ? !pending : undefined}
        value={grade ? grade.score+' / '+grade.total+'점' : undefined} note={note}/>
      {own && (pending || (left > 0 && !(studentHome && overview && grade))) && <TaskLink href={href}>
        {attempted ? '남은 오답 다시 풀기' : overview ? '모의고사 답안 입력' : '답안 입력하기'}
      </TaskLink>}
    </>,
  }
}

export function CompletedExams() {
  return <p role="status" className="rounded-2xl bg-[var(--share-blue-bg)] px-4 py-3 text-sm font-bold text-[var(--share-blue-deep)]">이번 주 시험을 모두 마쳤어요.</p>
}


type Week = {id:string;class_id:string;start_date:string;week_number:number}
type Attendance = WeeklyOverview['attendance'][number]['status']

function Disclosure({title, children, expanded=false}:{title:string; children:ReactNode; expanded?:boolean}){
  return <details open={expanded || undefined} className="group border-t border-[var(--share-line-strong)]">
    <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-semibold text-[var(--share-body2)] [&::-webkit-details-marker]:hidden">
      <span className="text-left leading-6 [text-wrap:balance] [word-break:keep-all]">{title}</span><ChevronDown aria-hidden size={16} className="shrink-0 group-open:rotate-180"/>
    </summary>
    <div className="grid gap-4 pb-4">{children}</div>
  </details>
}

function WeekRows({rows,weeks,linkReviews=false}:{rows:WorkRow[];weeks:Week[];linkReviews?:boolean}){
  return <>{weeks.map(week=>{
    const list=rows.filter(row=>row.week===week.id)
    if(!list.length)return null
    return <div key={week.id}>
      {weeks.length>1 && <p className="pb-2 text-xs font-semibold text-[var(--share-muted)]">{week.week_number}주차 · {fmtShortDate(week.start_date)}</p>}
      <div className="grid gap-3">{list.map(row=><div key={row.id} className="min-w-0 [&>form]:pb-0">
        {linkReviews&&row.review?.due&&<p className="text-sm text-[var(--share-muted)]">{row.review.due}</p>}
        {linkReviews&&row.review?<TaskLink href={row.review.href} task={{name:'오답 복습',note:row.completedLabel??'모의고사'}}>
          {'남은 오답 '+row.review.left+'문제 다시 풀기'}
        </TaskLink>:row.body}
      </div>)}</div>
    </div>
  })}</>
}

function LessonHeader({week,today,record}:{
  week:Week; today:string; record?:WeeklyOverview['attendance'][number]
}){
  const status=record?.status
  const arrival=status==='absent'?null:record?.scanned_at
  const date=new Date(week.start_date).toLocaleDateString('ko-KR',{
    timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'long',
  })
  return <div className="min-w-0">
    <p className="text-sm font-bold text-[var(--share-blue-deep)]">{week.start_date===today?'오늘 수업':'최근 수업'} · {week.week_number}주차</p>
    <h2 data-lesson-date="" className="learner-summary mt-1">{date}</h2>
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold text-[var(--share-body2)]">
      <span className="inline-flex items-center gap-1.5">
        {status&&<span aria-hidden className="size-2 rounded-full" style={{background:ATT_DOT[status]}}/>}
        {status==='present'?'출석 완료':status?ATT_LABEL_KO[status]:'출결 미기록'}
      </span>
      {arrival&&<time dateTime={arrival} className="tabular-nums">등원 {new Date(arrival).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hour12:false})}</time>}
    </p>
  </div>
}

function StudentWeek({rows,weeks,attendance,lesson}:{rows:WorkRow[];weeks:Week[];attendance?:Attendance;lesson?:ReactNode}){
  const week=weeks.length===1?weeks[0]:null
  const finished=rows.filter(r=>r.status==='done')
  const total=rows.length
  const ready=rows.filter(r=>r.pending && r.status!=='missing' && r.status!=='review')
    .sort((a,b)=>Number(a.status==='homework')-Number(b.status==='homework'))
  const waiting=rows.filter(r=>r.status!=='done'&&!ready.includes(r))
  const reviews=rows.filter(r=>r.review)
  const checklistOnly=rows.length===1&&!!ready[0]?.homeworkProgress
  const heading=checklistOnly?'남은 숙제 '+ready[0].remaining+'개':!ready.length&&reviews.length?'오답 복습이 남았어요':ready.length?'남은 할 일 '+(ready.length+reviews.length)+'개':waiting.some(r=>r.status==='missing')?'미제출 숙제가 있어요'
    :waiting.length?'결과 확인 대기 중':'이번 주 학습 완료'
  return <section aria-label={lesson?'수업 및 학습':'이번 주 학습'} className="learner-surface grid gap-4">
    <div className="flex items-center justify-between gap-2">
      {lesson??<div className="min-w-0">
        <p className="mb-2 flex flex-wrap items-center gap-x-2 text-sm font-bold text-[var(--share-blue-deep)]">
          {week?week.week_number+'주차 · '+fmtShortDate(week.start_date):'이번 주'}
          {attendance && <span className="inline-flex items-center gap-1 text-[var(--share-body2)]"><span className="size-1.5 rounded-full" style={{background:ATT_DOT[attendance]}}/>{ATT_LABEL_KO[attendance]}</span>}
        </p>
        <h2 className="learner-summary">{heading}</h2>
        {total>0&&<p className="mt-2 text-sm font-semibold text-[var(--share-body2)] tabular-nums">{finished.length+' / '+total+(reviews.length?' 제출 완료':' 완료')}</p>}
      </div>}
      {!lesson&&<LearningSymbol done={!reviews.length&&finished.length===total&&total>0&&!waiting.length}/>}
    </div>
    {lesson&&!checklistOnly&&<div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--share-line)] pt-4">
      {rows.length?<h3 className="text-lg font-bold">{heading}</h3>:<p className="text-[15px] text-[var(--share-body2)]">아직 등록된 학습이 없어요.</p>}
      {total>0&&!checklistOnly&&<span className="text-sm font-semibold tabular-nums text-[var(--share-body2)]">{finished.length+' / '+total+(reviews.length?' 제출 완료':' 완료')}</span>}
    </div>}
    {total>0&&!checklistOnly&&<div aria-hidden className="flex gap-1.5">
      {Array.from({length:total},(_,i)=><span key={i} className={'h-2 min-w-0 flex-1 rounded-full '+(i<finished.length?'bg-[var(--share-blue)]':'bg-[var(--share-line-strong)]')}/>)}
    </div>}
    {ready.length>0&&<div className="grid gap-4">
      {ready.map((row,index)=><div key={row.id} data-next-task={index===0||undefined}>
        {weeks.length>1&&<p className="mb-1 text-xs font-semibold text-[var(--share-muted)]">{weeks.find(w=>w.id===row.week)?.week_number}주차</p>}
        {row.body}
      </div>)}
    </div>}
    {waiting.length>0&&<div className="grid gap-2 px-2"><WeekRows rows={waiting} weeks={weeks}/></div>}
    {reviews.map(r=>r.review&&<div key={r.id}>
      {r.review.due&&<p className="text-sm text-[var(--share-muted)]">{r.review.due}</p>}
      <TaskLink href={r.review.href} task={{name:'오답 복습',note:r.completedLabel??'모의고사'}}>
        {'남은 오답 '+r.review.left+'문제 다시 풀기'}
      </TaskLink>
    </div>)}
    {finished.length>0&&<Disclosure title={(reviews.length?'제출 내역 · ':'완료 내역 · ')+finished.length+'개'}>
      <WeekRows rows={finished} weeks={weeks}/>
    </Disclosure>}
  </section>
}

function FamilyWeek({rows,weeks,attendance,lesson,today,recent=false}:{today?:string;lesson?:ReactNode;recent?:boolean;rows:WorkRow[];weeks:Week[];attendance?:Attendance}){
  const week=weeks.length===1?weeks[0]:null
  const homework=rows.filter(row=>row.name==='숙제')
  const exams=rows.filter(row=>!homework.includes(row))
  const tasks=homework.filter(row=>row.status!=='done')
  const details=tasks.filter(row=>!row.homeworkProgress||!lesson)
  const homeworkStatus=!homework.length?'기록 없음'
    :homework.length===1&&homework[0].homeworkProgress?homework[0].homeworkProgress
    :tasks.some(t=>t.status==='missing')?'미제출':tasks.length?'미완료':'완료'
  const examStatus=!exams.length?'기록 없음':exams.length===1?(examState(exams[0])??(exams[0].reviewLeft?'복습 중':'완료')):exams.every(t=>t.status==='input'&&t.name==='모의고사')?'미응시':exams.some(t=>t.status==='review')?'확인 중'
    :exams.some(t=>t.status==='unpublished')?'공개 대기':exams.filter(t=>t.status==='done'&&!t.reviewLeft).length+' / '+exams.length+' 완료'
  const headline=recent&&!rows.length&&!attendance?'아직 등록된 수업 기록이 없어요':recent?'최근 수업 기록':attendance==='absent'?'이번 주 수업에 결석했어요.':week?familyHeadline(rows):'이번 주 학습 현황'
  const stats=[
    ['출결',attendance?ATT_LABEL_KO[attendance]:week?'기록 없음':'주차별 확인'],
    ['숙제',homeworkStatus],
    ['시험',examStatus],
  ]
  return <section aria-label="자녀 학습 현황" className="grid min-w-0 gap-3">
    <div className="learner-surface relative">
    {lesson ? <>
      {lesson}
      {exams.length>0&&<h3 className="mt-4 text-lg font-bold">{familyHeadline(rows,week?.start_date===today?'이번 주 ':'')}</h3>}
    </> : <div className="flex items-center justify-between gap-2"><div>
      {week&&<p className="mb-2 text-sm font-bold text-[var(--share-blue-deep)]">{week.week_number}주차 · {fmtShortDate(week.start_date)}</p>}
      <h2 className="learner-summary">{headline}</h2>
    </div><LearningSymbol family done={rows.length>0&&!!week&&attendance==='present'&&!tasks.length&&exams.every(t=>t.status==='done'&&!t.reviewLeft)}/></div>}
    {recent&&!rows.length&&!attendance?<p className="mt-3 text-sm text-[var(--share-body2)]">출결과 숙제, 시험 결과가 등록되면 여기에서 확인할 수 있어요.</p>:<dl className="mt-5 grid gap-1 border-t border-[var(--share-line)] pt-3">
      {stats.map(([key,value],i)=>lesson&&i===0?null:<div key={key} className="flex min-h-12 items-center justify-between gap-3">
        <dt className="flex items-center gap-3 text-[16px] font-medium text-[var(--share-body2)]"><span aria-hidden className="size-2 rounded-full" style={{background: ['var(--share-blue)','#00b493','#9672ed'][i]}}/>{key}</dt>
        <dd className={'text-[17px] font-bold tabular-nums '+(value==='결석'||value==='미제출'||value==='미완료'?'text-[var(--share-red-deep)]':'')}>{value}</dd>
      </div>)}
    </dl>}
    {lesson&&week&&<WeekJumpButton cover id={week.id} label={week.week_number+"주차"}/> }
    </div>
    {!recent&&<div className="learner-surface grid gap-5 empty:hidden">
      {details.length>0&&<WeekRows rows={details} weeks={weeks}/>}
      {exams.length>0&&<h3 className="border-b border-[var(--share-line-strong)] pb-2 text-[15px] font-extrabold">시험 기록</h3>}
      <WeekRows rows={exams} weeks={weeks}/>
      {homework.length>1&&<WeekRows rows={homework.filter(row=>row.status==='done')} weeks={weeks}/>}
    </div>}
  </section>
}

export function WeeklyCard({thisWeek,past,started,own,all,overview,studentHome,guardianHome,extra,homeDate,today}:{
  extra?:boolean;homeDate?:string;today?:string
  thisWeek:WorkRow[];past:WorkRow[];started:Week[]
  own:boolean;all:boolean;overview?:WeeklyOverview;studentHome:boolean;guardianHome:boolean
}){
  const pastWeeks=started.filter(w=>past.some(t=>t.week===w.id))
  const weeks=started.filter(w=>thisWeek.some(t=>t.week===w.id))
  const week=weeks.length===1?weeks[0]:null
  const attendance=week?overview?.attendance.find(row=>row.class_id===week.class_id&&row.date===week.start_date)?.status:undefined
  const details=<>
    {extra&&<p className="text-xs text-[var(--share-muted)]">같은 주차의 다른 시험은 {own?'학습의 시험 메뉴':'주간기록 탭'}에서 확인하세요.</p>}
    {past.length>0&&<Disclosure expanded={!guardianHome&&!!overview&&!thisWeek.length} title={homeDate?'지난 수업 · '+pastSummary(past,guardianHome):own?'지난 주차 남은 할 일 '+past.length+'개':'지난 기록 · '+pastWeeks.length+'주'}>
      {pastWeeks.map(w=><div key={w.id} data-compact-tasks={homeDate?true:undefined} className="grid gap-2">
        {guardianHome?<WeekJumpButton id={w.id} label={w.week_number+'주차 · '+fmtShortDate(w.start_date)}/>:<p className="text-sm font-bold text-[var(--share-muted)]">{w.week_number}주차{homeDate&&' · '+fmtShortDate(w.start_date)}</p>}
        <WeekRows rows={past} weeks={[w]} linkReviews={own}/>
      </div>)}
    </Disclosure>}
  </>
  if(overview && (guardianHome||studentHome)){
    const Dashboard=guardianHome?FamilyWeek:StudentWeek
    const recent=guardianHome&&!homeDate&&!thisWeek.length
      ? [...started].sort((a,b)=>b.start_date.localeCompare(a.start_date))[0] : undefined
    return <div className="grid min-w-0 gap-3 [&>details]:rounded-[20px] [&>details]:border-none [&>details]:bg-[var(--share-card)] [&>details]:px-5 [&>details]:py-1 [&>details>summary]:text-[15px]">
      {recent&&<FamilyWeek recent weeks={[recent]} rows={past.filter(row=>row.week===recent.id)}
        attendance={overview.attendance.find(a=>a.class_id===recent.class_id&&a.date===recent.start_date)?.status}/>}
      {homeDate&&today ? started.filter(w=>w.start_date===homeDate).map(w=>
        <Dashboard key={w.id} today={today} weeks={[w]} rows={thisWeek.filter(row=>row.week===w.id)}
          lesson={<LessonHeader week={w} today={today} record={overview.attendance.find(a=>a.class_id===w.class_id&&a.date===w.start_date)}/>}/>
      ) : thisWeek.length>0&&<Dashboard rows={thisWeek} weeks={weeks} attendance={attendance}/>}
      {details}
    </div>
  }
  if(all&&own){
    const outstanding=[...thisWeek,...past]
    const retry=outstanding.filter(t=>t.status==='retry')
    const waiting=outstanding.filter(t=>t.status==='review')
    const first=outstanding.filter(t=>t.pending&&t.status!=='retry'&&t.status!=='review')
    const reviews=outstanding.filter(t=>t.reviewLeft)
    const mistakes=reviews.reduce((sum,t)=>sum+(t.reviewLeft??0),0)
    return <Card title="시험과 복습" aside={'남은 시험 '+(first.length+retry.length)+'건'}>
      <div data-compact-tasks className="grid gap-4">
        {[first,retry,reviews,waiting].map((group,i)=>group.length>0&&<section key={i} className="grid gap-3 border-t border-[var(--share-line-strong)] pt-3">
          <h3 className="text-sm font-bold text-[var(--share-blue-deep)]">{['응시·입력 대기','재시험','오답 복습','채점 확인 중'][i]} · {group===reviews?mistakes+'문제':group.length+'건'}</h3>
          <WeekRows rows={group} weeks={started} linkReviews={group===reviews}/>
        </section>)}
      </div>
    </Card>
  }
  const tracked=thisWeek
  const count=tracked.filter(t=>t.status==='done'&&!t.reviewLeft).length
  const pending=tracked.length-count
  const progress=studentHome&&tracked.length ? count+' / '+tracked.length+' 완료'
    : !own ? '최초 성적 · 복습 현황'
    : all ? thisWeek.length+past.length+'개'
    : pending ? pending+'개'
    : thisWeek.length ? '이번 주 완료' : '이번 주 시험 없음'
  return <Card title={all&&own?'남은 시험':own?'이번 주 할 일':'이번 주 시험'} aside={progress} riseIndex={0}>
    <div className="grid gap-3"><WeekRows rows={thisWeek} weeks={weeks}/>{details}</div>
  </Card>
}
