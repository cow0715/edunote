import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('installs the portal schema, isolates answer keys and preserves final submissions', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create schema storage;
      create table storage.objects(bucket_id text);
      create table teacher(auth_id uuid, approval_status text, is_admin boolean,
        name text, academy_name text, academy_english_name text, academy_address text,
        academy_phone text, director_name text);
    `)
    for (const table of ['student','class','week','class_student','week_score','attendance','student_answer','student_vocab_answer','exam_question','vocab_word','vocab_test']) {
      await db.exec(`create table ${table}(id uuid primary key default gen_random_uuid())`)
    }
    await db.exec(`alter table week add column class_id uuid default gen_random_uuid();
      alter table class_student add column class_id uuid, add column student_id uuid,
        add column joined_at timestamptz, add column left_at timestamptz;
      grant select on week,class_student to service_role;`)
    const migration = await readFile('supabase/migrations/20261210090000_course_portal.sql', 'utf8')
    await db.exec(migration)
    await db.exec(await readFile('supabase/migrations/20261210114804_course_exam_package.sql','utf8'))
    const student = (await db.query<{id:string}>('insert into student default values returning id')).rows[0].id
    const week = (await db.query<{id:string}>('insert into week default values returning id')).rows[0].id
    const test = (await db.query<{id:string}>('insert into vocab_test default values returning id')).rows[0].id
    await db.query("insert into course_vocab_check(test_id,student_id,marked_items) values ($1,$2,'[]')",[test,student])
    await db.exec(await readFile('supabase/migrations/20261210140000_course_vocab_online.sql','utf8'))
    await db.exec('set role service_role')
    const startQuiz = () => db.query("update course_vocab_check set online_rounds='[[{}]]', revision=1 where test_id=$1 and student_id=$2 and revision=0 and online_rounds='[]' returning revision",[test,student])
    expect((await startQuiz()).rows).toHaveLength(1)
    expect((await startQuiz()).rows).toHaveLength(0)
    const exam = (await db.query<{id:string}>('insert into course_exam(week_id,title,items) values ($1,$2,$3) returning id',
      [week, '하프', JSON.stringify(Array(12).fill({type:'요지',points:2,answer:2}))])).rows[0].id
    const submit = () => db.query('insert into course_attempt(exam_id,student_id,answers) values ($1,$2,$3)',[exam,student,JSON.stringify(Array(12).fill(2))])
    await submit()
    await db.query("update course_exam set package_name='Half_01_A', package_digest='sample',package_review=$1 where id=$2",
      [JSON.stringify({items:[{seat:1,explanation:{text:'해설'}}]}),exam])
    const review = await db.query<{text:string}>("select package_review->'items'->0->'explanation'->>'text' as text from course_exam join course_attempt on exam_id=id where exam_id=$1 and student_id=$2",[exam,student])
    expect(review.rows[0].text).toBe('해설')
    await expect(db.query('insert into course_exam(week_id,title,items,package_name) select week_id,title,items,package_name from course_exam where id=$1',[exam])).rejects.toMatchObject({code:'23505'})
    await expect(submit()).rejects.toMatchObject({code:'23505'})
    await db.query("insert into course_membership(student_id,invite_hash,invite_expires) values ($1,'invite',now()+interval '1 hour')",[student])
    const claim = () => db.query("update course_membership set kakao_id='101',invite_hash=null where invite_hash='invite' and kakao_id is null and invite_expires>now() returning id")
    expect((await claim()).rows).toHaveLength(1)
    expect((await claim()).rows).toHaveLength(0)
    await db.exec('reset role')
    const late=(await db.query<{id:string}>('insert into student default values returning id')).rows[0].id
    await db.query("insert into class_student(class_id,student_id,joined_at) select class_id,$1,now()-interval '1 day' from week where id=$2",[late,week])
    await db.exec('begin')
    await db.exec(await readFile('supabase/migrations/20261211090000_course_exam_recipient.sql','utf8'))
    await db.exec('commit')
    const people=async(id:string)=>(await db.query<{student_id:string}>('select student_id from course_exam_recipient where exam_id=$1',[id])).rows.map(r=>r.student_id).sort()
    expect(await people(exam)).toEqual([late,student].sort()) // Existing submission survives missing enrollment history.
    await db.exec('set role service_role')
    const openExam=async()=>(await db.query<{id:string}>('insert into course_exam(week_id,title,items) select week_id,title,items from course_exam where id=$1 returning id',[exam])).rows[0].id
    const second=await openExam()
    expect(await people(second)).toEqual([late])
    await db.exec('reset role')
    await db.query('update class_student set left_at=now() where student_id=$1',[late])
    await db.query('insert into class_student(class_id,student_id,joined_at) select class_id,$1,now() from week where id=$2',[student,week])
    await db.exec('set role service_role')
    expect(await people(second)).toEqual([late]) // Unsubmitted leaver remains in the denominator.
    expect(await people(await openExam())).toEqual([student])
    await expect(db.query("insert into course_attempt(exam_id,student_id,answers) values ($1,$2,'[]')",[second,student])).rejects.toMatchObject({code:'23503'})
    for (const role of ['anon','authenticated']) {
      await db.exec(`reset role; set role ${role}`)
      await expect(db.query('select items from course_exam')).rejects.toMatchObject({code:'42501'})
      await expect(db.query('select package_review from course_exam')).rejects.toMatchObject({code:'42501'})
      await expect(db.query('select token_hash from course_session')).rejects.toMatchObject({code:'42501'})
      await expect(db.query('select online_rounds from course_vocab_check')).rejects.toMatchObject({code:'42501'})
      await expect(submit()).rejects.toMatchObject({code:'42501'})
    }
  } finally {
    await db.close()
  }
}, 30000)
