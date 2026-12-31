import { afterEach, expect, it, vi } from 'vitest'
import { vocabNoticeTarget } from '@/app/course/vocab-notice'

vi.mock('@/lib/course-access', () => ({
  enrollmentStarts: async () => new Map([['class', '2026-07-01']]),
}))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

const test = {
  id:'test', is_active:true, week:{class_id:'class', start_date:'2026-07-05'},
  vocab_test_item:[{id:'one'}], course_vocab_check:[] as {student_id:string}[],
}
function serve(...rows: (typeof test)[]) {
  vi.useFakeTimers({toFake:['Date']})
  vi.setSystemTime(new Date('2026-07-04T15:00:00Z'))
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL','https://example.invalid')
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','local-test')
  const fetcher = vi.fn<(url:string) => Promise<Response>>(async () => Response.json(rows))
  vi.stubGlobal('fetch',fetcher)
  return fetcher
}

it('uses the student, class, target and Korean start date when returning from login', async () => {
  const fetcher = serve(test)
  expect(await vocabNoticeTarget('student','test')).toBe('test')
  const params = new URL(fetcher.mock.calls[0][0]).searchParams
  expect(params.get('week.start_date')).toBe('lte.2026-07-05')
  expect(params.get('week.class_id')).toBe('in.(class)')
  expect(params.get('course_vocab_check.student_id')).toBe('eq.student')
  expect(params.get('id')).toBe('eq.test')
})
it('falls back to the portal for future, pre-enrollment, empty or unavailable tests', async () => {
  for (const row of [
    {...test,week:{...test.week,start_date:'2026-07-06'}},
    {...test,week:{...test.week,start_date:'2026-06-30'}},
    {...test,vocab_test_item:[]},
    {...test,is_active:false},
  ]) {
    serve(row)
    expect(await vocabNoticeTarget('student','test')).toBeUndefined()
  }
})
it('keeps past results accessible and only opens checked tests for generic notices', async () => {
  serve(test)
  expect(await vocabNoticeTarget('student')).toBeUndefined()
  serve({...test,is_active:false,course_vocab_check:[{student_id:'student'}]})
  expect(await vocabNoticeTarget('student','test')).toBe('test')
  expect(await vocabNoticeTarget('student')).toBe('test')
})
