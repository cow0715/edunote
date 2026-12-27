'use client'

import { ReportPicker } from '@/components/course/report-picker'
import Link from 'next/link'
import { useContext, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { BookOpen, ChevronRight, CircleCheck, LayoutGrid, Search, Target } from 'lucide-react'
import { SURFACE_CLASS } from '@/app/share/[token]/share-components'
import { Chevron, Segmented } from '@/app/share/[token]/share-ui'
import { PRESS_ROW, T, riseStyle } from '@/app/share/[token]/share-tokens'
import { sortByWeakness } from '@/lib/wrong-rate'
import { courseDomainKey, courseDomainScores } from '@/lib/course-domain-scores'
import {
  ANALYSIS_MIN_APPEARANCES, ANALYSIS_MIN_QUESTIONS, ANALYSIS_STATUS_LABELS, ANALYSIS_RECENT_APPEARANCES,
  needsAnalysisReview, type AnalysisStatus,
} from '@/lib/share-analysis'
import { CourseNoteContext } from './course-wrong-note'

type Series = {
  id: string
  name: string
  categoryId?: string
  categoryName?: string
  typeCode?: string
  total: number
  misses: number
  status: AnalysisStatus
  recentStatus: AnalysisStatus
  recentCorrect: number
  recentTotal: number
  practiceHref?: string
}

const tips: Record<string, string> = {
  '글의순서': '대명사가 가리키는 말을 찾고, 연결어를 따라 문단을 이어 보세요.',
  '문장삽입': '주어진 문장의 지시어가 앞 문장과 연결되는지 확인해 보세요.',
  '빈칸추론': '보기를 가리고, 빈칸 앞뒤의 단서로 들어갈 말을 먼저 떠올려 보세요.',
  '어법': '주어와 동사를 먼저 찾고, 수와 시제가 맞는지 확인해 보세요.',
  '어휘': '밑줄 친 낱말을 가리고, 문맥에 어울리는 뜻을 먼저 적어 보세요.',
  '제목': '글의 주제와 글쓴이의 생각이 모두 담긴 제목을 찾아보세요.',
  '주제': '반복되는 표현에 표시하고 글의 중심 생각을 한 문장으로 정리해 보세요.',
  '요지': '글쓴이가 예시를 통해 무엇을 말하려는지 한 문장으로 적어 보세요.',
  '듣기': '답을 고르게 한 표현을 다시 듣고, 비슷하게 들린 보기를 비교해 보세요.',
  '내용일치': '보기마다 근거 문장을 찾고, 숫자와 비교 표현을 대조해 보세요.',
}

// These keys choose advice only. A teacher can rename a tag or move it to another area.
const hintByCode = new Map([
  ['order','글의순서'], ['insert','문장삽입'], ['blank','빈칸추론'],
  ['grammar','어법'], ['vocabulary','어휘'], ['title','제목'],
  ['topic','주제'], ['gist','요지'], ['content_match','내용일치'],
])

function hintKey(row: Series) {
  if (!row.typeCode) return row.categoryName ? '' : row.name.replace(/\s/g, '')
  if (row.typeCode.startsWith('listen_')) return '듣기'
  if (row.typeCode.startsWith('blank_')) return '빈칸추론'
  return hintByCode.get(row.typeCode.replace(/^long_/, '')) ?? ''
}

function practiceTip(name: string) {
  const key = name.replace(/\s/g, '')
  if (key.startsWith('빈칸')) return tips.빈칸추론
  if (key.startsWith('순서')) return tips.글의순서
  if (key.startsWith('삽입')) return tips.문장삽입
  return Object.hasOwn(tips, key) ? tips[key] : '틀린 문제에서 답을 고른 이유와 정답의 근거를 나란히 적어 보세요.'
}

function accuracy(row: Series) {
  return Math.round((row.total - row.misses) * 100 / row.total)
}

// A small stationery illustration, in the same ink and paper colors as the report.
function StudyMark() {
  return <svg aria-hidden="true" className="w-[29%] max-w-28 shrink-0" viewBox="0 0 116 110" fill="none">
    <circle cx="59" cy="55" r="46" fill={T.blueBg}/>
    <g transform="rotate(-11 54 57)">
      <rect x="23" y="19" width="62" height="79" rx="9" fill={T.blueDeep}/>
      <rect x="28" y="24" width="55" height="70" rx="6" fill={T.canvas}/>
      <rect x="23" y="15" width="60" height="75" rx="7" fill={T.blue}/>
      <path d="M33 15v75" stroke={T.blueDeep} strokeWidth="2"/>
      <rect x="40" y="28" width="34" height="25" rx="4" fill={T.onSolid}/>
      <path d="M47 36h19m-19 8h12" stroke={T.blueDeep} strokeWidth="3" strokeLinecap="round"/>
      <path d="M47 90v13l6-4 6 4V90" fill={T.blueDeep}/>
    </g>
    <g transform="rotate(32 85 65)">
      <path d="M77 39h14v48l-7 13-7-13z" fill={T.ink}/>
      <path d="M77 87h14l-7 13z" fill={T.muted2}/>
      <path d="M81 94h6l-3 6z" fill={T.ink}/>
      <rect x="77" y="31" width="14" height="14" rx="5" fill={T.blueDeep}/>
      <path d="M77 42h14" stroke={T.onSolid} strokeWidth="5"/>
      <path d="M81 48v36" stroke={T.muted2} strokeWidth="2" strokeLinecap="round"/>
    </g>
    <path d="M89 6q0 11 11 11-11 0-11 11 0-11-11-11 11 0 11-11M12 46q0 8 8 8-8 0-8 8 0-8-8-8 8 0 8-8" fill={T.blue}/>
    <circle cx="105" cy="31" r="3" fill={T.blue}/>
  </svg>
}

function ReportLead({focus, examCount, perfect, recovered, parent, early, total, missed}: {
  parent: boolean
  focus?: Series; examCount: number; perfect: boolean; early: boolean; total: number; missed: number; recovered?: Series
}) {
  let title: ReactNode
  let tip: string
  if (focus) {
    title = parent
      ? <>집중할 유형은<br/><span style={{color:T.blueDeep}}>{focus.name}</span></>
      : <><span style={{color:T.blueDeep}}>{focus.name}</span>부터<br/>복습해요</>
    if (early && parent) title = <>오답이 가장 많은 유형<br/><span style={{color:T.blueDeep}}>{focus.name}</span></>
    const skill = hintKey(focus)
    if (!parent) tip = practiceTip(skill)
    else if (skill.includes('순서')) tip = '대명사와 연결어를 단서로 문단 사이의 흐름을 파악하는 연습이 도움이 돼요.'
    else if (skill.includes('빈칸')) tip = '보기부터 읽기보다 앞뒤 문장에서 빈칸의 의미를 먼저 짚어 보는 연습이 도움이 돼요.'
    else if (skill.includes('삽입')) tip = '주어진 문장의 지시어와 앞 문장의 연결을 확인하는 연습이 도움이 돼요.'
    else tip = '틀린 문제에서 어떤 단서를 놓쳤는지 확인하고 비슷한 문제를 다시 풀어 보는 단계예요.'
  } else if (perfect) {
    title = <>모든 문제를<br/><span style={{color:T.blueDeep}}>맞혔어요</span></>
    tip = parent ? '선택한 기간에 제출한 모의고사에서 모든 문항에 정확히 답했어요.' : '헷갈렸던 문제도 정답의 근거를 설명할 수 있는지 확인해 보세요.'
  } else if (recovered) {
    title = <><span style={{color:T.blueDeep}}>{recovered.name}</span><br/>최근에 잘 풀고 있어요</>
    tip = `최근 ${ANALYSIS_RECENT_APPEARANCES}회 출제된 ${recovered.recentTotal}문제 중 ${recovered.recentCorrect}문제를 맞혔어요.`
  } else {
    title = <>잘 풀고 있는<br/><span style={{color:T.blueDeep}}>유형이 있어요</span></>
    tip = parent ? '정답률이 높은 유형은 유지하고, 놓친 문제는 풀이 근거를 다시 확인하면 좋아요.' : '잘 풀었던 문제와 틀린 문제에서 어떤 단서를 다르게 봤는지 비교해 보세요.'
  }
  return <header className="px-1.5 pb-2 pt-3" style={riseStyle()}>
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <p className="mb-2 text-xs font-bold text-[var(--share-muted)]">{examCount === 1 ? '첫 모의고사 분석' : `모의고사 ${examCount}회 누적 분석`}</p>
        <h2 className="break-keep text-[23px] font-extrabold leading-[1.32] tracking-[-0.025em] [overflow-wrap:anywhere]">{title}</h2>
      </div>
      <StudyMark/>
    </div>
    {early && <div className="mt-4">
      <div className="flex items-center justify-between text-sm font-semibold">
        <span>{total}문제 중 {total - missed}문제 정답</span>
        <b style={{color:T.blueDeep}}>정답률 {Math.round((total-missed)*100/total)}%</b>
      </div>
      <div aria-hidden="true" className="mt-2 h-2 overflow-hidden rounded-full bg-[var(--share-box-on-card)]">
        <div className="h-full rounded-full" style={{background:T.blue,width:(total-missed)*100/total+'%'}}/>
      </div>
    </div>}
    <p className="mt-3 break-keep text-pretty text-[14px] font-medium leading-relaxed text-[var(--share-body2)]">{tip}</p>
  </header>
}

function TypeRow({row, detail = false, counts = false}: {row: Series; detail?: boolean; counts?: boolean}) {
  const note = useContext(CourseNoteContext)
  const recent = !detail && row.status === 'stable' && row.recentStatus === 'priority'
  const rate = recent ? Math.round(100 * row.recentCorrect / row.recentTotal) : accuracy(row)
  const action = row.misses > 0 && (!!note || !!row.practiceHref)
  const label = row.practiceHref ? '연습하기' : '오답 보기'
  const classes = 'flex min-h-14 w-full items-center gap-2 rounded-xl py-2 text-left'
  const contents = <>
    <span className="min-w-0 flex-1">
      <b className="block break-keep text-[15px] tracking-tight [overflow-wrap:anywhere]">{row.name}</b>
      {!detail&&!counts&&<span className="block text-[13px] text-[var(--share-body2)]">{recent?row.recentTotal:row.total}문제 중 {recent?row.recentCorrect:row.total-row.misses}문제 정답</span>}
      {counts && <span className="block text-xs text-[var(--share-muted)]">{row.total}문제 중 {row.misses}문제 오답</span>}
      {detail && <span className="block text-xs text-[var(--share-muted)]">{ANALYSIS_STATUS_LABELS[row.status]} · {row.total - row.misses}/{row.total}<span className="sr-only min-[380px]:not-sr-only"> 정답</span></span>}
      {recent && <span className="block text-xs text-[var(--share-muted)]">최근 {ANALYSIS_RECENT_APPEARANCES}회 기준</span>}
    </span>
    {!detail && <span aria-hidden className="hidden h-2 w-[24%] shrink-0 overflow-hidden rounded-full bg-[var(--share-line-strong)] min-[375px]:block">
      <span className="block h-full rounded-full bg-[var(--share-muted)]" style={{width:rate+'%'}}/>
    </span>}
    <b className="min-w-11 shrink-0 text-right text-[16px] tabular-nums" style={{color:row.status !== 'insufficient' && rate < 60 ? T.redDeep : T.ink}}>
      <span className="sr-only">정답률 </span>{rate}%
    </b>
    {action && <span className="inline-flex min-h-11 min-w-5 shrink-0 items-center justify-center gap-0.5 whitespace-nowrap text-[13px] font-bold text-[var(--share-blue-deep)]">
      <span className="sr-only">{label}</span><ChevronRight size={14} aria-hidden="true"/>
    </span>}
  </>
  if (action && row.practiceHref) return <Link href={row.practiceHref} prefetch={false} className={`${classes} ${PRESS_ROW}`}>{contents}</Link>
  if (action && note) return <button type="button" className={`${classes} ${PRESS_ROW}`} onClick={() => note.open(row.id)}>{contents}</button>
  return <div className={classes}>{contents}</div>
}

function Strengths({rows}: {rows: Series[]}) {
  return <div className={`${SURFACE_CLASS} px-5 py-5`} style={riseStyle(2)}>
    <div className="mb-4 flex items-center gap-2">
      <CircleCheck size={18} aria-hidden="true" color={T.blueDeep}/>
      <h3 className="text-[15px] font-extrabold">잘하는 유형</h3>
      <span className="ml-auto text-xs font-medium text-[var(--share-muted)]">정답률</span>
    </div>
    <ul className="flex divide-x divide-[var(--share-line-strong)]">
      {rows.map(r => <li key={r.id} className="min-w-0 flex-1 px-1 text-center">
        <b className="block text-[20px] font-bold tabular-nums tracking-tight text-[var(--share-blue-deep)]">{accuracy(r)}%</b>
        <span className="mt-1 block break-keep text-[13px] font-semibold text-[var(--share-body2)] [overflow-wrap:anywhere]">{r.name}</span>
      </li>)}
    </ul>
  </div>
}

export function CourseAnalysisCharts({series, examCount, parent, trend=[]}: {trend?:number[];series: Series[]; examCount: number; parent: boolean}) {
  const note = useContext(CourseNoteContext)
  if (!series.length) return null
  const sorted = sortByWeakness(series.map(r => ({...r, wrong:r.misses})))
  const priorities = sorted.filter(needsAnalysisReview)
  const strengths = sorted.filter(r => r.status === 'stable' && r.recentStatus !== 'priority')
    .sort((a,b) => a.misses / a.total - b.misses / b.total || b.total - a.total).slice(0,3)
  const recovered = sorted.find(r => r.recentStatus === 'stable' && r.status !== 'stable')
  const early = series.every(r => r.status === 'insufficient')
  const initial = sorted.filter(r => r.status === 'insufficient' && r.misses > 0)
    .sort((a,b) => b.misses-a.misses || accuracy(a)-accuracy(b))
  const review = (priorities.length ? priorities : initial).slice(0,3)
  const total = series.reduce((n,r)=>n+r.total,0)
  const delta=trend.length>=2?trend[trend.length-1]-trend[trend.length-2]:null
  const missed = series.reduce((n,r)=>n+r.misses,0)
  const correctAreas = early ? courseDomainScores(series).filter(d=>d.total && d.correct===d.total)
    .sort((a,b)=>b.total-a.total).slice(0,3) : []
  const perfect = !series.some(r => r.misses > 0)
  return <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2 md:items-start md:gap-5">
    <div className="grid min-w-0 grid-cols-1 gap-3">
      <ReportLead parent={parent} focus={early ? review[0] : priorities[0]} examCount={examCount} perfect={perfect} early={early} total={total} missed={missed} recovered={recovered}/>
      {delta!==null&&<details className="px-1.5 text-[13px] text-[var(--share-body2)]">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">최근 정답률 · {delta===0?'직전과 같아요':'직전보다 '+Math.abs(delta)+'%p '+(delta>0?'올랐어요':'내렸어요')}</summary>
        최근 {trend.length}회 정답률 (과거부터) · {trend.join('% → ')}%
      </details>}
      {review.length > 0 && <div className={`${SURFACE_CLASS} px-5 pb-2 pt-5`} style={riseStyle(1)}>
        <div className="mb-1 flex items-center gap-2 max-[359px]:[&>svg]:hidden">
          {early ? <BookOpen size={18} color={T.body2} aria-hidden="true"/> : <Target size={18} color={T.redDeep} aria-hidden="true"/>}
          <h3 className="text-[15px] font-extrabold">{!priorities.length ? '오답이 있는 유형' : '먼저 복습할 유형'}</h3>
          <span className={`ml-auto text-xs font-medium text-[var(--share-muted)] ${note && !parent ? 'mr-[84px] max-[359px]:mr-[69px]' : ''}`}>정답률</span>
        </div>
        <ul className="divide-y divide-[var(--share-line)]">
          {review.map(r => <li key={r.id}><TypeRow row={r} counts={!priorities.length}/></li>)}
        </ul>
      </div>}
    </div>
    <div className="grid min-w-0 grid-cols-1 gap-3">
      {correctAreas.length > 0 && !perfect && <div className={`${SURFACE_CLASS} px-5 py-4`} style={riseStyle(2)}>
        <h3 className="flex items-center gap-2 text-[15px] font-extrabold"><CircleCheck size={18} color={T.blueDeep} aria-hidden="true"/>모두 맞힌 영역</h3>
        <ul className="mt-3 grid gap-2">
          {correctAreas.map(d=><li key={d.categoryId ?? d.name} className="flex items-center justify-between gap-2 text-sm font-semibold">
            <span className="min-w-0 [overflow-wrap:anywhere]">{d.name}</span>
            <span className="shrink-0 tabular-nums text-[var(--share-blue-deep)]">{d.total}문제 정답</span>
          </li>)}
        </ul>
      </div>}
      {strengths.length > 0 && <Strengths rows={strengths}/>}
      <ReportDetails rows={sorted}/>
    </div>
  </div>
}

type DetailView = 'type' | 'domain'

function ReportDetails({rows}: {rows: Series[]}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<DetailView>('type')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<AnalysisStatus | 'all'>('all')
  const [domain, setDomain] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  useLayoutEffect(() => {
    const trigger = button.current
    if (open && trigger && trigger.getBoundingClientRect().top > window.innerHeight * 0.4) {
      trigger.scrollIntoView?.({block: 'start'})
    }
  }, [open])
  const matches = rows.filter(r => r.name.replace(/\s/g,'').includes(query.replace(/\s/g,'')) && (status === 'all' || status === r.status))
  return <div className={SURFACE_CLASS} style={riseStyle(3)}>
    <button ref={button} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}
      className={`${PRESS_ROW} flex min-h-14 w-full scroll-mt-3 items-center gap-2.5 rounded-[20px] px-5 text-left text-[15px] font-bold`}>
      <LayoutGrid size={17} aria-hidden="true" color={T.body2}/>
      <span className="flex-1">전체 유형과 영역별 정답률</span><Chevron open={open}/>
    </button>
    <div id={id} hidden={!open}>
      {open && <div className="px-5 pb-5">
        <div className="[&>div]:w-full [&_button]:min-h-11 [&_button]:text-[13px]">
          <Segmented<DetailView> value={view} onChange={setView} equalWidth
            options={[{value:'type',label:'유형별'},{value:'domain',label:'영역별'}]}/>
        </div>
        {view === 'type' ? <>
          <div className="my-2 flex min-w-0 items-center gap-1.5">
            <label className="flex min-w-0 flex-1 items-center gap-1.5 rounded-xl bg-[var(--share-box-on-card)] px-2">
              <Search size={15} aria-hidden="true" className="shrink-0 text-[var(--share-muted)]"/>
              <input type="search" aria-label="유형 검색" placeholder="유형 검색" value={query}
                onChange={event => setQuery(event.target.value)} className="min-h-11 min-w-0 flex-1 bg-transparent text-base"/>
            </label>
            <ReportPicker title="유형 상태" className="max-w-[48%]" value={status}
              onPick={value => setStatus(value as AnalysisStatus | 'all')}
              options={[{ value: 'all', label: '전체 ' + rows.length }, ...Object.entries(ANALYSIS_STATUS_LABELS).map(([value, label]) => {
                const count = rows.filter(row => row.status === value).length
                return { value, label: label + ' ' + count, disabled: !count }
              })]} />
          </div>
          <ul aria-label="유형별 누적 정답률" className="divide-y divide-[var(--share-line)]">
            {matches.map(row => <li key={row.id}><TypeRow row={row} detail/></li>)}
          </ul>
          {!matches.length && <p className="py-4 text-sm">해당하는 유형이 없어요.</p>}
          <p className="mt-3 text-xs leading-relaxed text-[var(--share-muted)]">
            {ANALYSIS_MIN_APPEARANCES}회 이상 출제되고 {ANALYSIS_MIN_QUESTIONS}문제 이상 푼 유형에서 정답률 60% 미만은 우선 보완, 60% 이상 80% 미만은 복습 권장, 80% 이상은 안정적으로 표시해요.
          </p>
        </> : <ul aria-label="영역별 누적 정답률" className="mt-2 divide-y divide-[var(--share-line)]">
          {courseDomainScores(rows).filter(d => d.total).sort((a,b) => a.correct/a.total - b.correct/b.total).map(d => {
            const key = d.categoryId ?? d.name
            return <li key={key}>
              <button type="button" aria-expanded={domain === key} onClick={() => setDomain(domain === key ? '' : key)}
                className={`${PRESS_ROW} flex min-h-14 w-full items-center gap-2 rounded-xl text-left`}>
                <b className="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{d.name}</b>
                <span className="text-xs tabular-nums text-[var(--share-muted)]">{d.correct}/{d.total} 정답</span>
                <b className="min-w-10 text-right text-[15px] tabular-nums">{d.rate}%</b><Chevron open={domain === key}/>
              </button>
              {domain === key && <ul aria-label={d.name + ' 세부 유형'} className="mb-2 divide-y divide-[var(--share-line)] rounded-[14px] bg-[var(--share-box-on-card)] px-2">
                {rows.filter(r => courseDomainKey(r) === key).map(r => <li key={r.id}><TypeRow row={r} detail/></li>)}
              </ul>}
            </li>
          })}
        </ul>}
        <p className="mt-2 text-xs text-[var(--share-muted)]">선택 기간의 첫 제출 답안만 반영해요.</p>
      </div>}
    </div>
  </div>
}
