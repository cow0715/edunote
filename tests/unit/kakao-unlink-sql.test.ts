import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const migration = (name: string) => readFileSync('supabase/migrations/' + name, 'utf8')
const owner = (id: string) => createHash('sha256').update('homepage-question:' + id).digest('hex')
const student = randomUUID()
const otherStudent = randomUUID()
const app = '1688938'
type Claim = { id: string; lease: string; kakao_id: string; confirmed: boolean }

describe('Kakao unlink with the homepage lifecycle on isolated PostgreSQL', () => {
  let db: PGlite
  async function value<T = unknown>(expr: string, params: unknown[] = []) {
    const { rows } = await db.query<{ result: T }>('select ' + expr + ' as result', params)
    return rows[0].result
  }

  const queue = () => value<string | null>('queue_kakao_unlink($1,$2)', [app, '123'])
  const claim = (id: string | null) => value<Claim | null>('claim_kakao_unlink($1,$2)', [app, id])
  const verify = (job: Claim, disconnected: boolean) =>
    value<boolean>('verify_kakao_unlink($1,$2,$3)', [job.id, job.lease, disconnected])
  const unlink = (id = '123') => value('homepage_unlink_ask($1)', [owner(id)])
  async function publicTitles() {
    await db.exec('set local role anon')
    const titles = await value('(select array_agg(title order by title) from homepage_answers())')
    await db.exec('set local role service_role')
    return titles
  }

  async function start() {
    const id = await queue()
    expect(id).toBeTruthy()
    const job = await claim(id)
    expect(job).toMatchObject({ id, kakao_id: '123', confirmed: false })
    return job!
  }

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
      create table public.teacher (auth_id uuid primary key, approval_status text);
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
      create table storage.objects (bucket_id text, name text, created_at timestamptz default now());
      create table public.student (id uuid primary key, phone text);
      create table public.class (id uuid primary key);
      create table public.course_attempt (student_id uuid references public.student on delete cascade, score integer);
    `)
    await db.exec(migration('20261210085900_course_identity.sql'))
    await db.exec(`
      alter table course_session add column signup_phone text;
      alter table course_membership add column kakao_phone text
        check (kakao_phone is null or (student_id is not null and kakao_id is not null));
      create table course_contact_link (student_id uuid, relation text, kakao_id text, primary key(student_id, relation));
      create table course_contact_challenge (token_hash text primary key, kakao_id text);
      create table course_guardian_session (token_hash text primary key, kakao_id text, expires_at timestamptz);
      grant select,insert,update,delete on course_contact_link,course_contact_challenge,course_guardian_session to service_role;
    `)
    for (const file of [
      '20261213064251_homepage_editor.sql', '20261214100000_homepage_community.sql',
      '20261214183000_homepage_ask_session.sql', '20261214190000_ask_oauth_state.sql',
      '20261214200000_homepage_question_lifecycle.sql', '20261214210100_kakao_account_unlink.sql',
    ]) await db.exec(migration(file))
  }, 90000)

  beforeEach(async () => {
    await db.exec(`
      begin;
      insert into student values ('${student}', '01000000001'), ('${otherStudent}', '01000000002');
      insert into course_attempt values ('${student}', 86), ('${otherStudent}', 95);
      insert into class values ('${student}');
      insert into course_membership(student_id,class_id,kakao_id,kakao_phone) values
        ('${student}',null,'123','01000000001'), (null,'${student}','123',null),
        ('${otherStudent}',null,'456','01000000002');
      insert into course_session(token_hash,kakao_id,expires_at) values
        ('a','123',now()+interval '7 days'),('b','123',now()+interval '7 days'),('c','456',now()+interval '7 days');
      insert into course_guardian_session(token_hash,kakao_id,expires_at)
        select token_hash,kakao_id,expires_at from course_session;
      insert into course_contact_link(student_id,relation,kakao_id) values
        ('${student}','student','123'), ('${otherStudent}','mother','123'), ('${otherStudent}','student','456');
      insert into course_contact_challenge(token_hash,kakao_id) values ('d','123'),('e','456');
      insert into homepage_ask_session(token_hash,owner_key) values
        (repeat('1',64),'${owner('123')}'),(repeat('2',64),'${owner('123')}'),(repeat('3',64),'${owner('456')}');
      insert into homepage_question(owner_key,category,title,body,requested_public,published,answer) values
        ('${owner('123')}','학습','A','질문',true,true,'답변'),('${owner('456')}','학습','B','다른 질문',true,true,'다른 답변');
      set local role service_role;
    `)
  })
  afterEach(async () => { await db.exec('rollback; reset role;') })
  afterAll(async () => { await db?.close() })

  it.each(['anon', 'authenticated'])('denies %s access to the queue and cleanup functions', async role => {
    const permissions = await db.query<{ allowed: boolean }>(`
      select proname, has_function_privilege($1::name, oid, 'execute') as allowed
      from pg_proc where pronamespace in ('public'::regnamespace, 'kakao_unlink_private'::regnamespace) and proname in (
        'queue_kakao_unlink','claim_kakao_unlink','verify_kakao_unlink','homepage_unlink_ask'
      )
    `, [role])
    expect(await value("has_table_privilege($1::name, 'kakao_unlink_job', 'SELECT,INSERT,UPDATE,DELETE')", [role])).toBe(false)
    expect(permissions.rows).toHaveLength(5)
    expect(permissions.rows.every(row => row.allowed === false)).toBe(true)
  })

  it('ignores unverified calls, rejects the wrong lease, and drops a stale event after reconnection', async () => {
    await unlink()
    const job = await start()
    expect(await queue()).toBe(job.id)
    expect(await claim(job.id)).toBeNull()
    expect(await claim(null)).toBeNull()
    expect(await verify({ ...job, lease: randomUUID() }, true)).toBe(false)
    await unlink()
    expect(await verify(job, false)).toBe(false)
    expect(await claim(job.id)).toBeNull()
    expect(await verify(job, true)).toBe(false)
    await unlink()
    expect(await publicTitles()).toEqual(['A', 'B'])
    expect(await value('(select count(*)::int from homepage_ask_session)')).toBe(3)
    expect(await value('(select count(*)::int from course_session)')).toBe(3)
  })

  it('withdraws only the verified account and preserves academic records and pending question content', async () => {
    const job = await start()
    expect(await verify(job, true)).toBe(true)
    await unlink('456')
    await unlink()
    expect(await queue()).toBeNull()
    expect(await value('(select completed_at is not null and kakao_id is null and lease is null from kakao_unlink_job)')).toBe(true)
    expect(await publicTitles()).toEqual(['B'])
    await db.exec('reset role')
    for (const table of ['course_session','course_guardian_session','course_contact_link','course_contact_challenge']) {
      expect(await value('(select array_agg(kakao_id) from ' + table + ')')).toEqual(['456'])
    }
    expect(await value('(select array_agg(kakao_id) from course_membership where kakao_id is not null)')).toEqual(['456'])
    expect(await value('(select array_agg(kakao_phone) from course_membership where kakao_phone is not null)')).toEqual(['01000000002'])
    expect(await value('(select array_agg(owner_key) from homepage_ask_session)')).toEqual([owner('456')])
    expect(await value(`(select deleted_at is not null and not requested_public and not published
      and body='질문' and answer='답변' from homepage_question where title='A')`)).toBe(true)
    expect((await db.query('select phone,score from student s join course_attempt a on s.id=a.student_id order by phone')).rows)
      .toEqual([{phone:'01000000001',score:86},{phone:'01000000002',score:95}])
  })

  it('invalidates the pending decision when a new login wins and fences the previous worker', async () => {
    const job = await start()
    await db.query(`insert into homepage_ask_session(token_hash,owner_key) values(repeat('4',64),$1)`, [owner('123')])
    expect(await verify(job, true)).toBe(false)
    expect(await value('claim_kakao_unlink($1,$2)', ['999',job.id])).toBeNull()
    const retry = await claim(null)
    expect(retry).toMatchObject({ id: job.id, confirmed: false })
    expect(retry?.lease).not.toBe(job.lease)
    expect(await verify(job, true)).toBe(false)
    await verify(retry!, false)
    await unlink()
    expect(await publicTitles()).toEqual(['A', 'B'])
    expect(await value('(select count(*)::int from homepage_ask_session)')).toBe(4)
  })

  it('holds new sign-ins during confirmed cleanup and retries a failed transaction without losing its approval', async () => {
    const job = await start()
    expect(await verify(job, true)).toBe(true)
    await db.exec('savepoint login')
    await expect(db.query(`insert into course_session(token_hash,kakao_id,expires_at)
      values('fresh','123',now()+interval '7 days')`)).rejects.toThrow('Kakao unlink in progress')
    await db.exec(`
      rollback to login;
      reset role;
      create function fail_unlink() returns trigger language plpgsql as $$begin raise exception 'retry test'; end$$;
      create trigger fail_unlink before delete on course_membership for each row execute function fail_unlink();
      set local role service_role;
      savepoint cleanup;
    `)
    await expect(unlink()).rejects.toThrow('retry test')
    await db.exec('rollback to cleanup')
    expect(await publicTitles()).toEqual(['A','B'])
    expect(await value('(select count(*)::int from homepage_ask_session)')).toBe(3)
    expect(await value('(select count(*)::int from course_session)')).toBe(3)
    await db.exec(`
      reset role;
      drop trigger fail_unlink on course_membership;
      update kakao_unlink_job set next_attempt_at = now() - interval '1 second';
      set local role service_role;
    `)
    expect(await claim(null)).toMatchObject({ id: job.id, confirmed: true })
    await unlink()
    expect(await publicTitles()).toEqual(['B'])
  })

  it('keeps the new session and question on replay, then accepts a fresh disconnection', async () => {
    const job = await start()
    expect(await verify(job, true)).toBe(true)
    await unlink()
    await db.query(`insert into homepage_ask_session(token_hash,owner_key) values(repeat('4',64),$1)`, [owner('123')])
    expect(await value(`homepage_submit_question(repeat('4',64),$1,'학습','C','새 질문',null,false)`, [owner('123')])).toBe(true)
    expect(await claim(job.id)).toBeNull()
    expect(await verify(job, true)).toBe(false)
    await unlink()
    expect(await value(`(select deleted_at is null from homepage_question where title='C')`)).toBe(true)
    expect(await value(`(select count(*)::int from homepage_ask_session where owner_key=$1)`, [owner('123')])).toBe(1)
    const next = await start()
    expect(next.id).not.toBe(job.id)
    expect(await verify(next, true)).toBe(true)
    await unlink()
    expect(await value(`(select deleted_at is not null from homepage_question where title='C')`)).toBe(true)
  })
})
