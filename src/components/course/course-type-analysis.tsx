import type { CourseClassification } from '@/lib/course-taxonomy'
import { courseTypeKey, courseTypeLabel } from '@/lib/course-domain-scores'
import { CourseAnalysisCharts } from './course-analysis-charts'
import { CourseNoteList } from './course-wrong-note'
import { CourseScoreTrend } from './course-score-trend'
import { analysisStatuses, ANALYSIS_RECENT_APPEARANCES } from '@/lib/share-analysis'
import { mockRetryProgress, type MockRound } from '@/lib/mock-retries'
import { LearningLink as Link } from '@/components/course/learning-link'
import type { CourseItem, gradeCourseAttempt } from '@/lib/course-exam'

type ExamResult = {rounds?:MockRound[]; week?:number; date?:string; exam:{id:string;title:string;package_name?:string|null}; items:CourseItem[]; result:ReturnType<typeof gradeCourseAttempt>}
type Miss = ExamResult['result']['wrong'][number]

// Two different tags may have the same name (e.g. the purpose of a recording or a reading).
// Show their category only when the short label alone would be ambiguous.
function labeler(items: CourseClassification[]) {
  const keys = new Map<string, string>()
  const duplicates = new Set<string>()
  for (const item of items) {
    const name = courseTypeLabel(item)
    const id = courseTypeKey(item)
    if (keys.has(name) && keys.get(name) !== id) duplicates.add(name)
    keys.set(name,id)
  }
  return (item: CourseClassification) => {
    const name = courseTypeLabel(item)
    return duplicates.has(name) && item.categoryName ? item.categoryName + ' · ' + name : name
  }
}

export function WrongItem({exam, question, reviewHref, type = courseTypeLabel(question)}: {
  exam: ExamResult['exam']; question: Miss; reviewHref?: string; type?: string
}) {
  const label = <span className="min-w-0 flex-1 break-keep text-[14px] [overflow-wrap:anywhere]"><b>{question.number}번</b> {type}</span>
  const href = reviewHref ?? `/course/review/${exam.id}/${question.number}`
  const ask=!reviewHref&&<Link prefetch={false} aria-label={question.number+'번 질문하기'} href={'/course/questions?exam='+exam.id+'&seat='+question.number}
    className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center text-[13px] font-bold text-[var(--share-blue-deep)] active:opacity-60">질문</Link>
  if (!exam.package_name) return <p data-study-guide="answer" className="flex min-h-12 items-center gap-2 text-sm">{label}
    <span className="shrink-0">내 답 {question.selected || '미응답'} · 정답 {question.answer}</span>{ask}</p>
  return <div className="flex min-h-14 flex-wrap items-center justify-end gap-1 py-2 [&>span:first-child]:basis-full">
    {label}
    <Link data-study-guide="practice" prefetch={false} scroll={false} aria-label={question.number+'번 '+type+' 연습하기'}
      className="inline-flex min-h-11 shrink-0 items-center rounded-xl px-2 text-[13px] font-bold text-[var(--share-blue-deep)] active:bg-[var(--share-box)]"
      href={href + (href.includes('?') ? '&' : '?') + 'practice=one'}>연습하기</Link>
    <Link data-study-guide="explain" prefetch={false} scroll={false} aria-label={question.number+'번 '+type+' 해설 보기'} href={href}
      className="inline-flex min-h-11 min-w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--share-blue-bg)] px-2 text-[13px] font-bold text-[var(--share-blue-deep)]">해설 보기</Link>{ask}
  </div>
}

export function CourseWrongNote({results, periodId, reviewHref}: {
  results: Pick<ExamResult, 'exam' | 'result' | 'week' | 'rounds'>[]
  periodId?: string
  reviewHref?: (n: number) => string
}) {
  // Build the answer/solution rows once, on the server. No answer key is needed by the type filter.
  const name = labeler(results.flatMap(row => row.result.wrong))
  return <CourseNoteList periodId={periodId} exams={results.map(({exam, result, week, rounds}) => {
    const first = result.wrong[0]
    return {
      id: exam.id, title: exam.title, week,
      retry: rounds && !reviewHref ? mockRetryProgress(result.wrong, rounds) : null,
      practiceHref: exam.package_name && first
        ? reviewHref ? reviewHref(first.number) + '&practice=all' : `/course/review/${exam.id}/${first.number}?practice=all`
        : undefined,
      rows: result.wrong.map(q => ({
        number: q.number, type: courseTypeKey(q), label: name(q), tagId: q.tagId,
        item: <WrongItem exam={exam} question={q} type={name(q)} reviewHref={reviewHref?.(q.number)}/>,
      })),
    }
  })}/>
}

export function groupCourseTypes({items, result}: Pick<ExamResult,'items'|'result'>) {
  const wrong = new Set(result.wrong.map(q => q.number))
  const groups = new Map<string, {item: CourseItem; total: number; numbers: number[]}>()
  const label = labeler(items)
  items.forEach((item, i) => {
    const id = courseTypeKey(item)
    const count = groups.get(id) ?? {item, total: 0, numbers: []}
    count.total++
    if (wrong.has(i + 1)) count.numbers.push(i + 1)
    groups.set(id, count)
  })
  return Array.from(groups, ([id, row]) => ({id, ...row, name:label(row.item)}))
}

// The score tab owns exam navigation and retakes. The report only receives aggregate counts.
export function CourseExamHistory({results, own}: {results: ExamResult[]; own: boolean}) {
  const scores = results.map(row => {
    const {exam, week, date, result, rounds} = row
    const groups = groupCourseTypes(row).map(({name,numbers}) => ({
      type:name, numbers, href: own && exam.package_name && numbers.length
        ? `/course/review/${exam.id}/${numbers[0]}?practice=type` : undefined,
    })).filter(group => group.numbers.length > 0).sort((a, b) => b.numbers.length - a.numbers.length)
    const progress = rounds ? mockRetryProgress(result.wrong, rounds) : null
    const retry = progress && rounds ? {
      round: progress.remaining.length ? rounds.length + 1 : rounds.length,
      remaining: progress.remaining,
      href: own && progress.remaining.length ? '/course/task/omr/' + exam.id : undefined,
    } : undefined
    return {id: exam.id, title: exam.title, week, date, score: result.score, total: result.total,
      review: groups.length ? {groups, retry} : null}
  })
  return <CourseScoreTrend newestFirst={scores.reverse()}/>
}

export function CourseTypeAnalysis({results, typePracticeHref, parent = false}: {
  parent?: boolean
  results: ExamResult[]
  typePracticeHref?: (type: string) => string
}) {
  if (!results.length) return null
  type Point = {correct: number; total: number; available: boolean}
  const stats = new Map<string, {item:CourseClassification; points:Point[]}>()
  for (const row of results) {
    for (const {id, item, total, numbers} of groupCourseTypes(row)) {
      const stat = stats.get(id) ?? {item, points: [] as Point[]}
      stat.points.push({total, correct: total - numbers.length, available: !!row.exam.package_name && numbers.length > 0})
      stats.set(id,stat)
    }
  }
  const label = labeler(Array.from(stats.values(), row => row.item))
  const series = Array.from(stats, ([id, {item,points}]) => {
    const name = label(item)
    const total = points.reduce((n, p) => n + p.total, 0)
    const misses = points.reduce((n, p) => n + p.total - p.correct, 0)
    const recent = points.slice(-ANALYSIS_RECENT_APPEARANCES)
    return {
      id, name, categoryId:item.categoryId, categoryName:item.categoryName, typeCode:item.typeCode,
      total, misses, ...analysisStatuses(points),
      recentTotal: recent.reduce((n, p) => n + p.total, 0),
      recentCorrect: recent.reduce((n, p) => n + p.correct, 0),
      practiceHref: !parent && points.some(p => p.available) ? typePracticeHref?.(name) : undefined,
    }
  })
  return <CourseAnalysisCharts key={results[0].exam.id + ':' + results.at(-1)!.exam.id}
    trend={results.slice(-5).flatMap(({result,items})=>items.length?[Math.round(100*result.correct/items.length)]:[])}
    series={series} examCount={results.length} parent={parent}/>
}
