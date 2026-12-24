import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const teacher = '00000000-0000-4000-8000-000000000001'
const group = '00000000-0000-4000-8000-000000000002'
const week = '00000000-0000-4000-8000-000000000003'
const token = 'q'.repeat(32)
const firstDraft = 'a'.repeat(64)
const migrations = [
  '20261210085900_course_identity.sql',
  '20261213180000_course_notice_center.sql',
  '20261224200000_course_class_qr_signup.sql',
]

describe('class QR registration persistence', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table teacher(id uuid primary key);
      create table "class"(id uuid primary key, teacher_id uuid not null, archived_at timestamptz, learning_mode text);
      create table week(id uuid primary key, class_id uuid not null, start_date date not null);
      create table student(id uuid primary key default gen_random_uuid(), teacher_id uuid, name text, phone text,
        school text, mother_phone text, father_phone text);
      create table class_student(class_id uuid, student_id uuid, joined_at timestamptz, left_at timestamptz, unique(class_id,student_id));
      create function portal_roster_phone(text) returns text language sql immutable as $$select replace($1,'-','')$$;
    `)
    for (const file of migrations) {
      const body = readFileSync('supabase/migrations/' + file, 'utf8')
      await db.exec(file.includes('notice_center') ? body.split('create function public.record_course_hold')[0] : body)
    }
    await db.exec('alter table course_membership add column kakao_phone text')
    await db.query('insert into teacher values($1)', [teacher])
    await db.query("insert into class values($1,$2,null,'csat')", [group,teacher])
    await db.query('insert into week values($1,$2,current_date-14)', [week,group])
    await db.query("select open_course_class_qr($1,$2,$3,$4,now()+interval '4 hours')", [teacher,group,week,token])
  }, 30_000)

  afterAll(async () => { await db?.close() })

  async function draft(key: string, name = '학생', phone = '01022223333') {
    await db.query("insert into course_class_qr_draft values($1,$2,$3,'테스트고',$4,'mother',now()+interval '20 minutes')", [key,token,name,phone])
  }

  async function finish(key: string, account = '100', phone = '01011112222', session = 'c'.repeat(64)) {
    return (await db.query<{ result: { status: string } }>('select finish_course_class_qr($1,$2,$3,$4) result',
      [key,account,phone,session])).rows[0].result
  }

  it('atomically creates the student, enrollment and session and consumes the draft', async () => {
    await draft(firstDraft)
    expect(await finish(firstDraft)).toMatchObject({ status: 'linked', class: group })
    expect(await finish(firstDraft)).toEqual({ status: 'expired' })
    const row = await db.query(`select s.name,s.school,s.phone,s.mother_phone,c.class_id,
      (c.joined_at at time zone 'Asia/Seoul')::date = w.start_date as starts_in_selected_week
      from student s join class_student c on c.student_id=s.id join week w on w.class_id=c.class_id`)
    expect(row.rows).toEqual([{ name:'학생', school:'테스트고', phone:'01011112222', mother_phone:'01022223333',
      class_id:group, starts_in_selected_week:true }])
  })

  it('preserves the existing roster contact and rejects a different Kakao identity', async () => {
    await draft('b'.repeat(64), '학생', '01099998888')
    expect(await finish('b'.repeat(64),'100','01011112222','d'.repeat(64))).toMatchObject({ status:'linked' })
    expect((await db.query('select mother_phone from student')).rows).toEqual([{ mother_phone:'01022223333' }])
    await draft('e'.repeat(64))
    expect(await finish('e'.repeat(64),'200')).toEqual({ status:'mismatch' })
  })

  it('rejects using the student number as the guardian number and invalidates old QR drafts on rotation', async () => {
    await draft('f'.repeat(64), '학생','01011112222')
    expect(await finish('f'.repeat(64))).toEqual({ status:'guardian' })
    await db.query("select open_course_class_qr($1,$2,$3,$4,now()+interval '4 hours')", [teacher,group,week,'r'.repeat(32)])
    expect(await finish('f'.repeat(64))).toEqual({ status:'expired' })
    expect((await db.query('select id from student')).rows).toHaveLength(1)
  })
})
