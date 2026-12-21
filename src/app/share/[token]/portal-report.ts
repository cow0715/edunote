import type { CourseReportMetric, CourseReportWeek } from '@/components/course/course-report-metrics'
import type { Week } from './share-types'
import type { PeriodMetric, ShareModel, SummaryPoint, WeeklyReport } from './use-share-model'
import { avg, fmtClassDiff, fmtDelta, fmtWeekLabel, getWeekLabel, isComparableTotal, type ScoreField, type WeeklyFact } from './share-utils'

type Lesson = Pick<WeeklyReport, 'week' | 'attendanceStatus' | 'headline' | 'facts'>
type Field = 'mock' | 'vocab' | 'homework'
type Entry = { week: Week; metric: CourseReportMetric }
type Source = Pick<ShareModel, 'weeks' | 'periodSummary' | 'latestReport' | 'attendance'>

function summarize(entries: Entry[]): PeriodMetric | null {
  const points: SummaryPoint[] = entries.map(({week, metric}) => ({
    weekId: week.id, label: getWeekLabel(week), date: fmtWeekLabel(week),
    rate: Math.round(100 * metric.correct / metric.total), classAvg: metric.classRate,
  }))
  const comparable = entries.length > 1 && isComparableTotal(entries.at(-1)!.metric.total, entries.at(-2)!.metric.total)
  return fromPoints(points, comparable)
}

function fromPoints(points: SummaryPoint[], comparable = true): PeriodMetric | null {
  const last = points.at(-1)
  if (!last) return null
  const previous = points.at(-2)
  return {
    mean: avg(points.map(p => p.rate))!,
    latest: last.rate,
    delta: previous && comparable ? last.rate - previous.rate : null,
    classDiff: avg(points.flatMap(p => p.classAvg === null ? [] : [p.rate - p.classAvg])),
    points,
  }
}

function headline(exam: PeriodMetric | null, word: PeriodMetric | null, homework?: CourseReportMetric) {
  if (exam?.latest === 100) return '모의고사 전 문항을 맞혔어요.'
  if (exam && word && (exam.delta ?? 0) > 0 && (word.delta ?? 0) > 0) {
    return '모의고사와 단어 정답률이 모두 올랐어요.'
  }
  const main = exam ?? word
  if (main) {
    const name = exam ? '모의고사' : '단어시험'
    if (main.delta) return name + ' 정답률이 ' + Math.abs(main.delta) + '%p ' + (main.delta > 0 ? '올랐어요.' : '내려갔어요.')
    if (main.delta === 0) return name + ' 정답률이 지난번과 같은 ' + main.latest + '%예요.'
    return name + ' 정답률은 ' + main.latest + '%예요.'
  }
  return homework?.correct === homework?.total ? '이번 숙제를 모두 마쳤어요.' : '남은 숙제가 있어요.'
}

// A course week may have no week_score at all. Do not treat a memo, an unsubmitted
// answer sheet or a withheld result as a zero, or feed synthetic scores to other tabs.
export function portalReport(model: Source, rows: CourseReportWeek[] = []) {
  const byId = new Map(rows.map(row => [row.weekId, row]))
  const weeks = model.weeks.filter(w => byId.has(w.id)).sort((a, b) =>
    (a.start_date ?? '').localeCompare(b.start_date ?? '') || a.week_number - b.week_number)
  if (!weeks.length) return {summary: model.periodSummary, lesson: model.latestReport, course: false, prior: null}

  // Switching teaching formats mid-period must not erase earlier scores or
  // silently average diagnostic tests together with the new mock exams.
  const older = new Set<string>()
  function earlier(field: ScoreField) {
    const points = model.periodSummary[field]?.points.filter(point => !byId.has(point.weekId)) ?? []
    points.forEach(point => older.add(point.weekId))
    return fromPoints(points)
  }
  const prior = {reading: earlier('reading'), vocab: earlier('vocab'), homework: earlier('homework'), weekCount: older.size}
  const recentLegacy = model.latestReport && older.has(model.latestReport.week.id) ? model.latestReport : null

  const recorded = new Set<string>()
  const series = (field: Field) => summarize(weeks.flatMap(week => {
    const metric = byId.get(week.id)?.[field]
    if (!metric || metric.total <= 0) return []
    recorded.add(week.id)
    return [{week, metric}]
  }))
  const reading = series('mock')
  const vocab = series('vocab')
  const homework = series('homework')
  const summary = {reading, vocab, homework, weekCount: recorded.size}
  const week = weeks.filter(w => recorded.has(w.id)).at(-1)
  if (!week) return {summary: prior, lesson: recentLegacy, course: false, prior: null}

  const row = byId.get(week.id)!
  const facts: WeeklyFact[] = []
  function fact(name: string, metric: CourseReportMetric | undefined, series: PeriodMetric | null) {
    if (!metric || !series || metric.total <= 0) return null
    const diff = metric.classRate === null ? null : series.latest - metric.classRate
    const parts = [name + ' ' + metric.correct + '/' + metric.total + ' (' + series.latest + '%)']
    if (series.delta !== null) parts.push(fmtDelta(series.delta))
    if (diff !== null) parts.push(fmtClassDiff(diff))
    facts.push({text: parts.join(' · '), warn: series.latest < 60 || (series.delta ?? 0) < 0 || (diff ?? 0) < 0})
    return series
  }
  const exam = fact('모의고사', row.mock, reading)
  const word = fact('단어', row.vocab, vocab)
  if (row.homework && row.homework.total > 0) {
    const {correct, total} = row.homework
    const remaining = total - correct
    facts.push({text: '숙제 ' + correct + '/' + total + ' 완료' + (remaining ? ' · ' + remaining + '개 남음' : ''), warn: remaining > 0})
  }
  const lesson: Lesson = {
    week, facts, headline: headline(exam, word, row.homework),
    attendanceStatus: model.attendance.find(a => a.class_id === week.class_id && a.date === week.start_date)?.status ?? null,
  }
  const latest = recentLegacy && (recentLegacy.week.start_date ?? '') > (week.start_date ?? '') ? recentLegacy : lesson
  return {summary, lesson: latest, course: true, prior: older.size ? prior : null}
}

export function reportDestination(row: CourseReportWeek | undefined, field: ScoreField, weekId: string) {
  const key = field === 'reading' ? 'mock' : field
  const target = row?.[key]
  return target ? key + '-' + (target.recordId ?? weekId) : 'history-' + weekId
}
