import { beforeEach, expect, it, vi } from 'vitest'
import { courseReportMetrics } from '@/components/course/course-report-metrics'

const mocks = vi.hoisted(() => ({loadCourse: vi.fn(), service: vi.fn()}))
vi.mock('server-only', () => ({}))
vi.mock('@/components/course/course-summary', () => ({loadCourse: mocks.loadCourse}))
vi.mock('@/lib/supabase/service', () => ({createServiceClient: mocks.service}))

const items = [{answer: 1, points: 2, type: '어휘'}, {answer: 2, points: 3, type: '빈칸'}]
const exam = {id: 'mock', week_id: 'first', items, results_public: true}
const own = {exam_id: 'mock', answers: [1, 0], retry_rounds: [{remaining: []}]}
const weekIds = ['future', 'empty', 'first', 'second', 'legacy']
const course = {
  own: true, today: '2026-12-15', weekIds, courseWeeks: ['future', 'empty', 'first'],
  weeks: weekIds.map(id => ({id, start_date: id === 'future' ? '2027-01-01' : '2026-12-01'})),
  exams: [exam, {...exam, id: 'earlier'}, {...exam, id: 'unsubmitted', week_id: 'empty'},
    {...exam, id: 'future-test', week_id: 'future'}],
  attempts: [own, {...own, exam_id: 'earlier', answers: [1, 2]}, {...own, exam_id: 'future-test'}],
}

function marks(correct: number) {
  return ['a', 'b', 'c', 'd'].map((id, i) => ({id, missed: i >= correct}))
}

type Row = Record<string, unknown>
function setup() {
  const tables: Record<string, Row[]> = {
    course_attempt: [
      {...own, student_id: 'me'},
      {student_id: 'friend', exam_id: 'mock', answers: [1, 2]},
      {student_id: 'other', exam_id: 'mock', answers: [0, 0]},
      {student_id: 'invalid', exam_id: 'mock', answers: []},
      {student_id: 'other', exam_id: 'earlier', answers: [1, 2]},
    ],
    vocab_test: [
      {id: 'foreign', week_id: 'empty', 'course_vocab_check.student_id': 'friend',
        course_vocab_check: [{marked_items: marks(4)}]},
      {id: 'test', week_id: 'first', 'course_vocab_check.student_id': 'me',
        course_vocab_check: [{marked_items: marks(3), online_rounds: [{verdict: 'correct'}]}]},
      {id: 'old', week_id: 'first', 'course_vocab_check.student_id': 'me',
        course_vocab_check: [{marked_items: marks(1)}]},
    ],
    course_vocab_check: [
      {student_id: 'me', test_id: 'test', marked_items: marks(3)},
      {student_id: 'friend', test_id: 'test', marked_items: marks(4).reverse()},
      {student_id: 'other', test_id: 'test', marked_items: marks(3)},
      {student_id: 'bad', test_id: 'test', marked_items: marks(1).slice(1)},
      {student_id: 'other', test_id: 'old', marked_items: marks(0)},
    ],
    course_homework_sheet: [
      {student_id: 'me', week_id: 'first', submitted: true, completed: ['a', 'b'], remaining: ['c']},
      {student_id: 'me', week_id: 'second', submitted: false, completed: [], remaining: []},
      {student_id: 'other', week_id: 'empty', submitted: true, completed: ['a'], remaining: []},
    ],
  }
  const ranges = vi.fn()
  const from = vi.fn((table: string) => {
    let data = tables[table]
    return {
      select() { return this },
      eq(key: string, value: string) { data = data.filter(row => row[key] === value); return this },
      neq(key: string, value: string) { data = data.filter(row => row[key] !== value); return this },
      in(key: string, values: string[]) { data = data.filter(row => values.includes(String(row[key]))); return this },
      order() { return this },
      range(start: number, end: number) {
        ranges(table, start, end)
        data = data.slice(start, end + 1)
        return this
      },
      then(resolve: (result: {data: Row[]}) => void) { resolve({data}) },
    }
  })
  mocks.service.mockReturnValue({from})
  return {tables, from, ranges}
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.loadCourse.mockResolvedValue(course)
})

it('compares only original submissions to the same paper, not point weights, retakes or legacy scores', async () => {
  const {from} = setup()
  expect(await courseReportMetrics('me', 'winter')).toEqual([
    {weekId: 'future'}, {weekId: 'empty'},
    {weekId: 'first',
      mock: {recordId: 'mock', correct: 1, total: 2, classRate: 50},
      vocab: {recordId: 'test', correct: 3, total: 4, classRate: 83},
      homework: {correct: 2, total: 3, classRate: null}},
    {weekId: 'second'},
  ])
  expect(mocks.loadCourse).toHaveBeenCalledWith('me', 'winter', false, false)
  expect(from).toHaveBeenCalledTimes(4)
})

it('keeps a protected week empty for guardians even with a simultaneous student session', async () => {
  const {from} = setup()
  mocks.loadCourse.mockResolvedValue({...course, exams: [{...exam, results_public: false}]})
  const parent = await courseReportMetrics('me', undefined, true)
  expect(mocks.loadCourse).toHaveBeenCalledWith('me', undefined, true, false)
  expect(parent.find(w => w.weekId === 'first')?.mock).toBeUndefined()
  expect(parent.find(w => w.weekId === 'first')?.vocab?.correct).toBe(3)
  expect(from).not.toHaveBeenCalledWith('course_attempt')
  const student = await courseReportMetrics('me')
  expect(student.find(w => w.weekId === 'first')?.mock?.correct).toBe(1)
})

it('shows a published parent result but suppresses a comparison with a single peer', async () => {
  const {tables} = setup()
  mocks.loadCourse.mockResolvedValue({...course, own: false})
  tables.course_attempt = tables.course_attempt.slice(0, 2)
  const result = await courseReportMetrics('me', undefined, true)
  expect(result.find(w => w.weekId === 'first')?.mock).toEqual({recordId: 'mock', correct: 1, total: 2, classRate: null})
})

it('does not fetch peer answers without a valid course or a matching student account', async () => {
  mocks.loadCourse.mockResolvedValueOnce(null).mockResolvedValueOnce({...course, own: false})
  expect(await courseReportMetrics('me')).toEqual([])
  expect(await courseReportMetrics('someone-else')).toEqual([])
  expect(mocks.service).not.toHaveBeenCalled()
})

it('paginates class results and includes zeroes instead of truncating the average', async () => {
  const {tables, ranges} = setup()
  tables.course_attempt = Array.from({length: 600}, (_, i) => ({
    student_id: String(i), exam_id: 'mock', answers: i < 500 ? [1, 2] : [0, 0],
  }))
  const result = await courseReportMetrics('me')
  expect(result.find(w => w.weekId === 'first')?.mock?.classRate).toBe(83)
  expect(ranges).toHaveBeenCalledWith('course_attempt', 500, 999)
})

it('hides private vocabulary marks and peer rates without suppressing homework',async()=>{
  setup()
  for(const parent of ['closed','open','closed','after']){
    mocks.loadCourse.mockResolvedValue({...course,own:false,
      weeks:course.weeks.map(w=>({...w,course_policy:{mock:'ended',vocab:'ended',parent}})),
      exams:course.exams.map(e=>({...e,results_public:parent==='open'}))})
    const first=(await courseReportMetrics('me',undefined,true)).find(row=>row.weekId==='first')
    expect(first?.homework?.correct).toBe(2)
    expect(first?.mock?.correct).toBe(parent==='open'?1:undefined)
    expect(first?.vocab?.correct).toBe(parent==='open'?3:undefined)
  }
})
