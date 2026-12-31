import {allowed} from '@/lib/week-policy'
import 'server-only'
import { gradeCourseAttempt, validCourseAnswers, type CourseItem } from '@/lib/course-exam'
import type { SelfMark } from '@/lib/course-vocab-quiz'
import { createServiceClient } from '@/lib/supabase/service'
import { loadCourse } from './course-summary'

export type CourseReportMetric = { correct: number; total: number; classRate: number | null; recordId?: string }
export type CourseReportWeek = {
  weekId: string
  mock?: CourseReportMetric
  vocab?: CourseReportMetric
  vocabResult?: string
  homework?: CourseReportMetric
}

type Paper = {
  metric: CourseReportMetric
  grade: (input: unknown) => number | null
}

function validMarks(input: unknown): input is SelfMark[] {
  return Array.isArray(input) && input.length > 0 &&
    input.every(m => typeof m?.id === 'string' && typeof m.missed === 'boolean') &&
    new Set(input.map(m => m.id)).size === input.length
}

// Only the selected papers are queried. No student IDs, retry rounds, names or
// per-student scores leave the server. Page by the composite primary key.
async function classRates(db: ReturnType<typeof createServiceClient>, studentId: string,
  kind: 'mock' | 'vocab', papers: Map<string, Paper>) {
  if (!papers.size) return
  const mock = kind === 'mock'
  const table = mock ? 'course_attempt' : 'course_vocab_check'
  const key = mock ? 'exam_id' : 'test_id'
  const fields = mock ? 'exam_id,answers' : 'test_id,marked_items'
  const totals = new Map([...papers].map(([id, paper]) => [id, {correct: paper.metric.correct, count: 1}]))
  const page = 500
  for (let offset = 0; ; offset += page) {
    const {data, error} = await db.from(table).select(fields).in(key, [...papers.keys()])
      .neq('student_id', studentId).order(key).order('student_id').range(offset, offset + page - 1)
    if (error) return // Never display a partial average or block the student's own results.
    for (const row of data) {
      const id = 'exam_id' in row ? row.exam_id : row.test_id
      const total = totals.get(id)
      const correct = papers.get(id)?.grade('answers' in row ? row.answers : row.marked_items)
      if (!total || correct == null) continue
      total.correct += correct
      total.count++
    }
    if (data.length < page) break
  }
  for (const [id, {metric}] of papers) {
    const total = totals.get(id)!
    // With only one peer the average would disclose their individual result.
    if (total.count >= 3) metric.classRate = Math.round(100 * total.correct / (total.count * metric.total))
  }
}

// Called by LearningPortal after student or guardian authorization. loadCourse
// shares the request's period, enrollment and exam-recipient checks.
export async function courseReportMetrics(studentId: string, periodId?: string, parent = false, preview = false): Promise<CourseReportWeek[]> {
  const course = await loadCourse(studentId, periodId, parent, preview)
  if (!course || (!parent && !course.own)) return []
  const db = createServiceClient()
  const weeks = new Map<string, CourseReportWeek>()
  function week(weekId: string) {
    const value: CourseReportWeek = weeks.get(weekId) ?? {weekId}
    weeks.set(weekId, value)
    return value
  }
  // Assigned but not submitted or not published must not fall back to a legacy score.
  for (const id of course.courseWeeks) week(id)
  const started = new Set(course.weeks.filter(w => w.start_date && w.start_date <= course.today).map(w => w.id))
  const mocks = new Map<string, Paper>()
  const words = new Map<string, Paper>()
  const attempts = new Map(course.attempts.map(a => [a.exam_id, a.answers]))
  // loadCourse orders exams newest first. Never combine tests sharing a week.
  for (const exam of course.exams) {
    if (!started.has(exam.week_id) || (parent && !exam.results_public) || weeks.get(exam.week_id)?.mock) continue
    const items = exam.items as CourseItem[]
    if (!items.length) continue
    const grade = (answers: unknown) => validCourseAnswers(answers, items.length)
      ? gradeCourseAttempt(items, answers).correct : null
    const correct = grade(attempts.get(exam.id))
    if (correct === null) continue
    const metric = {recordId: exam.id, correct, total: items.length, classRate: null}
    week(exam.week_id).mock = metric
    mocks.set(exam.id, {metric, grade})
  }
  if (started.size) {
    const [tests, sheets] = await Promise.all([
      db.from('vocab_test').select('id,week_id,course_vocab_check!inner(marked_items)')
        .eq('course_vocab_check.student_id', studentId).in('week_id', [...started]).order('created_at', {ascending: false}),
      db.from('course_homework_sheet').select('week_id,submitted,completed,remaining')
        .eq('student_id', studentId).in('week_id', [...started]),
      classRates(db, studentId, 'mock', mocks),
    ])
    if (tests.error) throw tests.error
    if (sheets.error && !['42P01', 'PGRST205'].includes(sheets.error.code)) throw sheets.error
    for (const test of tests.data) {
      if(!started.has(test.week_id))continue
      const row = week(test.week_id)
      if(parent&&!allowed(course.weeks.find(w=>w.id===test.week_id)?.course_policy,'parent'))continue
      const marks = test.course_vocab_check[0]?.marked_items
      if (row.vocab || !validMarks(marks)) continue
      const ids = new Set(marks.map(item => item.id))
      const metric = {recordId: test.id, correct: marks.filter(item => !item.missed).length, total: marks.length, classRate: null}
      row.vocab = metric
      words.set(test.id, {metric, grade: input =>
        validMarks(input) && input.length === ids.size && input.every(item => ids.has(item.id))
          ? input.filter(item => !item.missed).length : null})
    }
    for (const sheet of sheets.data ?? []) {
      if(!started.has(sheet.week_id))continue
      const row = week(sheet.week_id)
      const correct = sheet.completed.length
      const total = correct + sheet.remaining.length
      if (sheet.submitted && total) row.homework = {correct, total, classRate: null}
    }
    await classRates(db, studentId, 'vocab', words)
  }
  return course.weekIds.flatMap(id => weeks.get(id) ?? [])
}
