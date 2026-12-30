import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { it, expect, vi } from 'vitest'
import { parseWeeklyMock } from '@/lib/weekly-mock-zip'
import { gradeCourseAttempt } from '@/lib/course-exam'
import { courseSnapshot, submitGrading } from '@/lib/materials/grading.server'
import { pointError } from '@/lib/materials/grading'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
const mocks = vi.hoisted(() => ({ staff: vi.fn(), client: vi.fn(), source: vi.fn() }))
vi.mock('@/lib/course-access', () => ({ staffClasses: mocks.staff }))
vi.mock('@/lib/supabase/service', () => ({ createServiceClient: mocks.client }))
vi.mock('@/lib/course-taxonomy-server', () => ({ loadCourseTags: async () => [] }))
vi.mock('@/lib/weekly-mock-material.server', () => ({
  loadWeeklyMockMaterial: mocks.source, MaterialReadError: class extends Error {},
}))

const teacher = crypto.randomUUID()
const materialId = crypto.randomUUID()
const targets = [1, 2, 3].map(() => ({ classId: crypto.randomUUID(), weekId: crypto.randomUUID() }))
const classes = targets.map(t => ({ id: t.classId, learning_mode: 'csat' }))
const points = Array(12).fill(2)
const hash = 'a'.repeat(64)

it('requires the owning teacher, approved points and unique CSAT classes before reading any ZIP', async () => {
  const send = (list = targets) => submitGrading({ op: 'assign', materialId, targets: list })
  mocks.staff.mockResolvedValueOnce({ teacher: false, classes })
    .mockResolvedValue({ teacher: true, ownerId: teacher, classes })
  expect((await send()).status).toBe(403)
  const builder = { select: () => builder, eq: () => builder, maybeSingle: vi.fn() }
  mocks.client.mockReturnValue({ from: () => builder })
  builder.maybeSingle.mockResolvedValueOnce({ data: { source_hash: hash, grading: null } })
    .mockResolvedValue({ data: { source_hash: hash, grading: { teacher, hash, points } } })
  expect((await send()).status).toBe(409)
  expect((await send([targets[0], targets[0]])).status).toBe(400)
  expect((await send([{ ...targets[0], classId: crypto.randomUUID() }])).status).toBe(403)
  expect((await submitGrading({ op: 'assign', materialId, targets, points })).status).toBe(400)
  expect(mocks.source).not.toHaveBeenCalled()
  expect(pointError(Array(45).fill(2), true)).toMatch(/100/)
  expect(pointError([1, ...points.slice(1)], false)).toMatch(/2점/)
})

const sql = (name: string) => readFileSync('supabase/migrations/' + name + '.sql', 'utf8')

it('rolls back invalid multi-class requests, snapshots eligible students and never edits prior results', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table class(id uuid primary key,teacher_id uuid,learning_mode text,archived_at timestamptz);
      create table week(id uuid primary key,class_id uuid,start_date date);
      create table student(id uuid primary key,teacher_id uuid);
      create table class_student(class_id uuid,student_id uuid,joined_at timestamptz,left_at timestamptz);
      create table weekly_mock_material(id uuid primary key,teacher_id uuid,document jsonb,source_format text,
        source_hash text,item_count int,title text,catalog jsonb);
      create table course_exam(id uuid primary key default gen_random_uuid(),week_id uuid,title text,items jsonb,results_public boolean);
      create table course_exam_recipient(exam_id uuid,student_id uuid,primary key(exam_id,student_id));
      create table course_attempt(exam_id uuid,student_id uuid,answers jsonb,score int);
    `)
    await db.exec(sql('20261210114804_course_exam_package'))
    await db.exec(sql('20261216190000_course_exam_join_day'))
    await db.exec('create trigger recipients after insert on course_exam for each row execute function snapshot_course_exam_recipients()')
    await db.exec(sql('20261230100000_weekly_mock_grading'))
    const student = crypto.randomUUID()
    await db.query('insert into student values ($1,$2)', [student,teacher])
    for (const { classId, weekId } of targets) {
      await db.query("insert into class values ($1,$2,'csat',null)", [classId, teacher])
      await db.query("insert into week values ($1,$2,'2027-01-02')", [weekId, classId])
      await db.query("insert into class_student values ($1,$2,'2027-01-01',null)", [classId,student])
    }
    const document = { material: { name: 'half', kind: 'half_mock' },
      items: points.map((_,i) => ({ seat: i+1, answer: '1' })) }
    await db.query("insert into weekly_mock_material values($1,$2,$3,'ex2',$4,12,'Half',null)",
      [materialId,teacher,JSON.stringify(document),hash])
    const pack = { name:'half', items:points.map(n => ({ points:n, answer:1 })), digest:'digest', review:{} }
    const approve = (values: number[]) => db.query('select approve_weekly_grading($1,$2,$3,$4)',
      [teacher, materialId,hash,JSON.stringify(values)])
    const assign = (list = targets, snapshot = pack) =>
      db.query('select assign_weekly_grading($1,$2,$3,$4,$5) as added',
        [teacher, materialId,hash,JSON.stringify(list),JSON.stringify(snapshot)])
    await expect(assign()).rejects.toThrow(/approval_required/)
    await expect(approve([4,...points.slice(1)])).rejects.toThrow(/invalid_grading/)
    await approve(points)
    await approve(points)
    await expect(approve([3,...points.slice(1)])).rejects.toThrow(/already_approved/)
    await expect(assign(targets,{...pack,items:pack.items.map(i=>({...i,answer:2}))})).rejects.toThrow(/approval_required/)
    await expect(assign([targets[0],{...targets[1],weekId:targets[2].weekId}])).rejects.toThrow(/invalid_target/)
    await db.query("update class set archived_at=now() where id=$1",[targets[2].classId])
    await expect(assign()).rejects.toThrow(/invalid_target/)
    expect((await db.query('select * from course_exam')).rows).toEqual([])
    await db.query("update class set archived_at=null where id=$1",[targets[2].classId])
    await db.query("insert into course_exam(week_id,package_name,package_digest) values($1,'half','old')",[targets[2].weekId])
    await db.query("insert into course_attempt select id,$1,'[2,3]',17 from course_exam",[student])
    const before = (await db.query('select * from course_attempt')).rows
    await expect(assign()).rejects.toThrow(/package_conflict/)
    expect((await db.query('select * from course_exam')).rows).toHaveLength(1)
    expect((await assign(targets.slice(0,2))).rows).toEqual([{ added:2 }])
    expect((await assign(targets.slice(0,2))).rows).toEqual([{ added:0 }])
    expect((await db.query('select * from course_exam where results_public=false')).rows).toHaveLength(2)
    expect((await db.query('select * from course_exam_recipient')).rows).toHaveLength(3)
    expect((await db.query('select * from course_attempt')).rows).toEqual(before)
    expect((await db.query("select package_digest from course_exam where package_digest='old'")).rows).toHaveLength(1)
    await db.exec('set role authenticated')
    await expect(assign()).rejects.toThrow(/permission denied/)
  } finally {
    await db.close()
  }
}, 60000)

for (const [file, size] of [[process.env.EDUNOTE_TEST_HALF_R01,12],[process.env.EDUNOTE_TEST_FULL_R02,45]] as const) {
  if (file) it('prepares a verified course exam and checks grading for ' + size + ' actual questions', async () => {
    const archive = parseWeeklyMock(readFileSync(file))
    const answers = archive.preview.items.map(q => q.answer)
    const values = archive.preview.items.map(q => q.points!)
    const original = [...values]
    ;[values[0],values[6]] = [values[6],values[0]]
    const snapshot = courseSnapshot(archive,values,[])
    expect(archive.preview.items.map(q=>q.points)).toEqual(original)
    expect(snapshot.review.items.map(q=>q.points)).toEqual(values)
    const stem = snapshot.review.items[0].layout.find(b => b.t === 'stem')
    expect(stem && 'html' in stem && stem.html).toContain('[채점 ' + values[0] + '점]')
    expect(Object.keys(snapshot.review.assets)).toHaveLength(size === 45 ? 4 : 0)
    expect(gradeCourseAttempt(snapshot.items,answers).score).toBe(size === 45 ? 100 : 28)
    expect(gradeCourseAttempt(snapshot.items,[0,...answers.slice(1)]).score).toBe((size === 45 ? 100 : 28)-values[0])
    const rpc = vi.fn().mockResolvedValue({ data: 2 })
    let grading: unknown = null
    const builder = { select:()=>builder, eq:()=>builder, maybeSingle:async()=>({data:{source_hash:archive.sha256,grading}}) }
    mocks.staff.mockResolvedValue({teacher:true,ownerId:teacher,classes})
    mocks.client.mockReturnValue({ from:()=>builder,rpc })
    mocks.source.mockResolvedValue({ readArchive:async()=>archive })
    const input = {op:'approve',approved:true,materialId,points:values,answers,hash:archive.sha256}
    expect((await submitGrading({...input,answers:[...answers].reverse()})).status).toBe(409)
    expect((await submitGrading(input)).status).toBe(200)
    grading={teacher,hash:archive.sha256,points:values}
    expect((await submitGrading({op:'assign',materialId,targets:targets.slice(0,2)})).status).toBe(200)
    expect(rpc.mock.calls[1][1].p_package).toEqual(snapshot)
  })
}
