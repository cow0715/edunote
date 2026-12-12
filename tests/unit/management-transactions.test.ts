import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { PGlite } from '@electric-sql/pglite'
import { Pool } from 'pg'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createClassPeriod, createClassWithSchedule } from '@/lib/db/class-management'
import { resetConceptDefaults } from '@/lib/db/concept-defaults'
import { publishMockExamReports } from '@/lib/db/mock-exam-report-save'
import { changeClinicEnrollment, registerStudent, withdrawStudent } from '@/lib/db/student-management'

const pool = vi.hoisted(() => ({ connect: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db/pool', () => ({ getPool: () => pool }))

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const user = id(1), teacher = id(2), cls = id(3), student = id(4), slot = id(5)
const category = id(6), exam = id(7), question = id(8), result = id(9)
const migration = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, 'utf8')
const schema = `
  create role edunote_app;
  create schema auth;
  create function auth.uid() returns uuid language sql stable
    as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to edunote_app;
  create table teacher (id uuid primary key, auth_id uuid, approval_status text);
  grant select on teacher to edunote_app;
  create table class (
    id uuid primary key default gen_random_uuid(), teacher_id uuid references teacher, name text not null,
    description text, start_date date not null, end_date date not null, archived_at timestamptz,
    schedule_days text[], academic_year int, school_name text, grade_level int, class_type text
  );
  grant update (end_date) on class to edunote_app;
  create table week (class_id uuid references class, week_number int, start_date date, vocab_total int, homework_total int);
  create table class_period (
    id uuid primary key default gen_random_uuid(), class_id uuid references class,
    label text not null, semester int, exam_type text, start_date date not null,
    end_date date check (end_date >= start_date), is_current boolean, sort_order int
  );
  create unique index one_current_period on class_period(class_id) where is_current;
  create table student (
    id uuid primary key default gen_random_uuid(), teacher_id uuid references teacher, name text not null,
    phone text, father_phone text, mother_phone text, school text, grade text, memo text
  );
  create table class_student (
    class_id uuid references class, student_id uuid references student, joined_at timestamptz, left_at timestamptz,
    unique (class_id, student_id)
  );
  create table clinic_slot (id uuid primary key, teacher_id uuid references teacher, is_active boolean);
  create table clinic_enrollment (
    id uuid primary key default gen_random_uuid(), teacher_id uuid references teacher, student_id uuid references student,
    clinic_slot_id uuid references clinic_slot, start_date date, end_date date check (end_date >= start_date)
  );
  create table concept_category (
    id uuid primary key default gen_random_uuid(), teacher_id uuid references teacher, name text, sort_order int
  );
  create table concept_tag (
    id uuid primary key default gen_random_uuid(), teacher_id uuid references teacher,
    concept_category_id uuid references concept_category on delete set null, name text, sort_order int
  );
  ${migration('20260528000001_add_mock_exam_report')}
  grant select on mock_exam, mock_exam_question, mock_exam_result, mock_exam_student_answer to edunote_app;
  grant update (grade_cutoffs) on mock_exam to edunote_app;
  grant update (correct_answer) on mock_exam_question to edunote_app;
  grant update (status) on mock_exam_result to edunote_app;
  grant update (is_correct) on mock_exam_student_answer to edunote_app;
  ${migration('20261209090400_management_transactions')}
  do $$ declare name text; begin
    foreach name in array array['class', 'student', 'clinic_slot', 'clinic_enrollment', 'concept_category', 'concept_tag']
    loop
      execute format('alter table %I enable row level security', name);
      execute format('create policy owner_access on %I to edunote_app using
                      (teacher_id in (select id from teacher where auth_id = auth.uid()))', name);
    end loop;
  end $$;
  alter table class_period enable row level security;
  create policy owner_access on class_period to edunote_app using (class_id in (select id from class));
  alter table class_student enable row level security;
  create policy owner_access on class_student to edunote_app using
    (class_id in (select id from class) and student_id in (select id from student));
`

const seed = `
  truncate teacher cascade;
  insert into teacher values ('${teacher}', '${user}', 'approved');
  insert into class (id, teacher_id, name, start_date, end_date) values
    ('${cls}', '${teacher}', '기존 수업', '2026-12-07', '2026-12-21');
  insert into class_period (class_id, label, semester, start_date, is_current, sort_order)
    values ('${cls}', '기존 학기', 1, '2026-12-07', true, 1);
  insert into student (id, teacher_id, name) values ('${student}', '${teacher}', '기존 학생');
  insert into class_student values ('${cls}', '${student}', '2026-12-07', null);
  insert into clinic_slot values ('${slot}', '${teacher}', true);
  insert into clinic_enrollment (teacher_id, student_id, clinic_slot_id, start_date)
    values ('${teacher}', '${student}', '${slot}', '2026-12-07');
  insert into concept_category values ('${category}', '${teacher}', '기존 분류', 0);
  insert into concept_tag (teacher_id, concept_category_id, name, sort_order)
    values ('${teacher}', '${category}', '기존 태그', 0);
  insert into mock_exam (id, teacher_id, class_id, title, exam_year, exam_month, grade, exam_date)
    values ('${exam}', '${teacher}', '${cls}', '모의고사', 2026, 12, 1, '2026-12-07');
  insert into mock_exam_question (id, mock_exam_id, question_number, correct_answer)
    values ('${question}', '${exam}', 1, '2');
  insert into mock_exam_result (id, mock_exam_id, student_id, raw_score, grade)
    values ('${result}', '${exam}', '${student}', 98, 1);
  insert into mock_exam_student_answer (mock_exam_result_id, mock_exam_question_id, student_answer)
    values ('${result}', '${question}', '1');
`

const newClass = {
  name: '신규 수업', start_date: '2026-12-07', end_date: '2026-12-21', schedule_days: ['mon'],
  academic_year: null, school_name: null, grade_level: null, class_type: 'regular' as const, period_label: '첫 학기',
}
const period = { label: '다음 학기', semester: 2, exam_type: 'final', start_date: '2026-12-14', end_date: null, is_current: true }
const defaults = [{ name: '새 분류', tags: ['첫 태그', '둘째 태그'] }]
const withdraw = () => withdrawStudent(user, teacher, student, '2026-12-14T00:00:00Z')
const enroll = () => changeClinicEnrollment(user, teacher, student, slot, '2026-12-14', 'enroll')
let db: PGlite
let failOn: string | undefined
let interrupted: boolean

beforeAll(async () => {
  db = new PGlite()
  await db.exec(schema)
}, 30000)
afterAll(async () => { await db?.close() })

beforeEach(async () => {
  failOn = undefined
  interrupted = false
  await db.exec(seed)
  pool.connect.mockResolvedValue({
    query: async (sql: string, values?: unknown[]) => {
      if (sql === 'begin') {
        await db.exec('begin; set local role edunote_app')
        return { rows: [], rowCount: null }
      }
      if (failOn && sql.startsWith(failOn)) {
        interrupted = true
        throw new Error('interrupted write')
      }
      const execution = await db.query(sql, values)
      return { rows: execution.rows, rowCount: execution.affectedRows ?? null }
    },
    release: vi.fn(),
  })
})

const rollbacks = [
  ['class', 'insert into public.class_period', () => createClassWithSchedule(user, teacher, newClass),
    'select (select count(*) from class) as classes, (select count(*) from week) as weeks'],
  ['period', 'insert into public.class_period', () => createClassPeriod(user, teacher, cls, period),
    'select * from class_period order by id'],
  ['student', 'insert into public.class_student', () => registerStudent(user, teacher, { name: '신규 학생', class_id: cls }),
    'select (select count(*) from student) as students, (select count(*) from class_student) as memberships'],
  ['withdrawal', 'update public.clinic_enrollment', withdraw,
    'select (select left_at from class_student) as left_at, (select end_date from clinic_enrollment) as end_date'],
  ['concept reset', 'insert into public.concept_tag', () => resetConceptDefaults(user, teacher, defaults),
    'select c.name as category, t.name as tag from concept_category c join concept_tag t on t.concept_category_id = c.id'],
  ['report', 'update public.mock_exam_result', () => publishMockExamReports(user, exam, [result]),
    'select status, published_at, (select count(*) from mock_exam_report) as reports from mock_exam_result'],
] as const

it.each(rollbacks)('rolls back %s after an interrupted write', async (_name, failure, run, stateSql) => {
  const before = (await db.query(stateSql)).rows
  failOn = failure
  await expect(run()).rejects.toThrow('interrupted write')
  expect(interrupted).toBe(true)
  expect((await db.query(stateSql)).rows).toEqual(before)
})

it('creates class weeks, transitions periods and registers a student in the new class', async () => {
  const created = await createClassWithSchedule(user, teacher, newClass)
  expect(created).toMatchObject({ start_date: '2026-12-07', end_date: '2026-12-21' })
  const weeks = await db.query('select week_number from week where class_id = $1 order by week_number', [created.id])
  expect(weeks.rows).toEqual([{ week_number: 1 }, { week_number: 2 }, { week_number: 3 }])
  expect(await createClassPeriod(user, teacher, created.id, period)).toMatchObject({ ...period, sort_order: 2 })
  expect((await db.query('select end_date::text from class_period where class_id = $1 and not is_current', [created.id])).rows)
    .toEqual([{ end_date: '2026-12-13' }])
  const registered = await registerStudent(user, teacher, { name: '신규 학생', class_id: created.id })
  expect((await db.query('select class_id from class_student where student_id = $1', [registered.id])).rows)
    .toEqual([{ class_id: created.id }])
})

it('closes the clinic assignment only after the final class withdrawal', async () => {
  const second = await createClassWithSchedule(user, teacher, newClass)
  await db.query('insert into class_student values ($1, $2, now(), null)', [second.id, student])
  await withdrawStudent(user, teacher, student, '2026-12-13T00:00:00Z', cls)
  expect((await db.query('select end_date::text from clinic_enrollment')).rows).toEqual([{ end_date: null }])
  expect(await enroll()).toMatchObject({ start_date: '2026-12-07', end_date: null, clinic_slot: { id: slot } })
  await withdraw()
  expect((await db.query('select end_date::text from clinic_enrollment')).rows).toEqual([{ end_date: '2026-12-14' }])
  await expect(enroll()).rejects.toMatchObject({ status: 422 })
})

it('replaces defaults and preserves report links across reuse and republication', async () => {
  await resetConceptDefaults(user, teacher, defaults)
  expect((await db.query('select name from concept_tag order by sort_order')).rows)
    .toEqual([{ name: '첫 태그' }, { name: '둘째 태그' }])
  const { reports: [first] } = await publishMockExamReports(user, exam, [result])
  expect(first).toMatchObject({ status: 'published', snapshot_json: {
    score: { raw_score: 98 }, wrong_answers: [{ student_answer: '1', mock_exam_question: { question_number: 1 } }],
  } })
  await db.query('update mock_exam_result set raw_score = 99 where id = $1', [result])
  expect(await publishMockExamReports(user, exam, [result], true)).toMatchObject({
    createdCount: 0, reports: [{ share_token: first.share_token, snapshot_json: { score: { raw_score: 98 } } }],
  })
  expect(await publishMockExamReports(user, exam, [result])).toMatchObject({
    createdCount: 1, reports: [{ share_token: first.share_token, snapshot_json: { score: { raw_score: 99 } } }],
  })
})

const postgresUrl = process.env.EDUNOTE_MANAGEMENT_TEST_DATABASE_URL
it.runIf(Boolean(postgresUrl))('blocks a clinic enrollment behind a concurrent final withdrawal', async () => {
  const realPool = new Pool({ connectionString: postgresUrl, max: 3 })
  let signalWrite = () => {}
  let allowCommit = () => {}
  const written = new Promise<void>((resolve) => { signalWrite = resolve })
  const canCommit = new Promise<void>((resolve) => { allowCommit = resolve })
  let firstPid: number | undefined
  let secondPid: number | undefined
  const requests: Promise<unknown>[] = []
  try {
    await realPool.query(schema)
    await realPool.query(seed)
    pool.connect.mockImplementation(async () => {
      const client = await realPool.connect()
      const { rows: [{ pid }] } = await client.query<{ pid: number }>('select pg_backend_pid() as pid')
      const first = firstPid === undefined
      if (first) firstPid = pid
      else secondPid = pid
      return {
        query: async (sql: string, values?: unknown[]) => {
          if (sql === 'begin') return client.query('begin; set local role edunote_app')
          const execution = await client.query(sql, values)
          if (first && sql.startsWith('update public.class_student')) {
            signalWrite()
            await canCommit
          }
          return execution
        },
        release: (destroy: boolean) => client.release(destroy),
      }
    })
    const withdrawal = withdraw()
    requests.push(withdrawal)
    await Promise.race([written, withdrawal.then(() => { throw new Error('Withdrawal committed before synchronization') })])
    const enrollment = enroll().catch((error: unknown) => error)
    requests.push(enrollment)
    await expect.poll(async () => {
      if (!secondPid) return false
      const { rows: [row] } = await realPool.query('select $1::int = any(pg_blocking_pids($2)) as blocked', [firstPid, secondPid])
      return row.blocked
    }, { timeout: 3000, interval: 25 }).toBe(true)
    allowCommit()
    await withdrawal
    expect(await enrollment).toMatchObject({ status: 422 })
    expect((await realPool.query('select end_date::text from clinic_enrollment')).rows)
      .toEqual([{ end_date: '2026-12-14' }])
  } finally {
    allowCommit()
    await Promise.race([Promise.allSettled(requests), delay(4000, undefined, { ref: false })])
    await realPool.end()
  }
}, 15000)
