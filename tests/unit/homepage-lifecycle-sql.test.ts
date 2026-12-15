import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

const lifecycle = '20261214200000_homepage_question_lifecycle.sql'
const migration = (name: string) => readFileSync('supabase/migrations/' + name, 'utf8')
const owner = 'a'.repeat(64)
const token = '1'.repeat(64)
const other = 'b'.repeat(64)
const editor = randomUUID()
const prior = randomUUID()
const photo = randomUUID() + '.webp'

describe('homepage question lifecycle on isolated PostgreSQL', () => {
  let db: PGlite
  async function value(query: string, params: unknown[] = []) {
    const { rows } = await db.query<{value: unknown}>('select ' + query + ' as value', params)
    return rows[0]?.value
  }
  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.uid',true),'')::uuid
      $$;
      create table public.teacher (auth_id uuid primary key, approval_status text);
      insert into auth.users values ('${editor}');
      insert into public.teacher values ('${editor}','approved');
      grant usage on schema auth to authenticated;
      grant select on public.teacher to authenticated;
      create schema storage;
      create table storage.buckets (id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
      create table storage.objects (bucket_id text,name text,created_at timestamptz default now());
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon, authenticated, service_role;
      grant select on storage.objects to anon, authenticated, service_role;
    `)
    for (const name of ['20261213064251_homepage_editor.sql','20261214100000_homepage_community.sql','20261214183000_homepage_ask_session.sql']) {
      await db.exec(migration(name))
    }
    await db.exec(`
      insert into public.homepage_editor values ('${editor}');
      insert into public.homepage_question
        (id,owner_key,category,title,body,photo,requested_public,published,answer,created_at,answered_at)
        values ('${prior}','${owner}','학습','기존 제목','기존 본문','${photo}',true,true,'기존 답변',now()-interval '40 days',now()-interval '20 days');
    `)
    await db.exec(migration(lifecycle))
    await db.exec(migration(lifecycle))
  }, 90000)
  beforeEach(async () => {
    await db.exec(`
      begin;
      set local test.uid = '${editor}';
      insert into homepage_ask_session(token_hash,owner_key) values
        ('${token}','${owner}'),('${'2'.repeat(64)}','${owner}'),('${'3'.repeat(64)}','${other}');
    `)
  })
  afterEach(async () => { await db.exec('rollback; reset role;') })
  afterAll(async () => { await db?.close() })

  it('retains legacy approvals and first answer dates across edits and retractions', async () => {
    await db.exec('set local role anon')
    expect(await value('(select count(*)::int from homepage_answers())')).toBe(1)
    await db.exec('set local role authenticated')
    expect(await value('(select count(id)::int from homepage_question)')).toBe(1)
    expect(await value("has_column_privilege('homepage_question','owner_key','select')")).toBe(false)
    expect(await value("has_table_privilege('homepage_question','delete')")).toBe(false)
    await db.exec(`
      update homepage_question set answer = null, published = false, answered_at = null;
      update homepage_question set answer = '다시 답변', published = true, answered_at = now() + interval '80 days';
      reset role;
    `)
    expect(await value(`(select first_answered_at = created_at + interval '20 days'
      and photo_expires_at = created_at + interval '50 days' from homepage_question)`)).toBe(true)
    await db.exec("update public.teacher set approval_status = 'blocked'; set local role authenticated")
    expect(await value('(select count(id)::int from homepage_question)')).toBe(0)
  })

  it('withdraws and deletes the 101st question without affecting other approvals', async () => {
    await db.exec(`
      insert into homepage_question(owner_key,category,title,body,requested_public,published,answer)
      select '${owner}','교재','테스트 '||n,'내용',true,true,'답변' from generate_series(1,100) n;
      set local role service_role;
    `)
    expect(await value(`(select id from homepage_question where owner_key=$1
      order by created_at desc, id desc offset 100 limit 1)`, [owner])).toBe(prior)
    expect(await value('homepage_delete_question($1,$2)',[prior,other])).toBe(false)
    expect(await value('homepage_withdraw_question($1,$2)',[prior,owner])).toBe(true)
    await db.exec('set local role anon')
    expect(await value('(select count(*)::int from homepage_answers())')).toBe(100)
    await db.exec('set local role service_role')
    expect(await value('homepage_delete_question($1,$2)',[prior,owner])).toBe(true)
    expect(await value('homepage_delete_question($1,$2)',[prior,owner])).toBe(true)
    expect(await value('homepage_withdraw_question($1,$2)',[prior,owner])).toBe(false)
  })

  it('restricts author, cleanup and unlink operations to the server', async () => {
    const permissions = await db.query(`select proname from pg_proc
      where pronamespace = 'public'::regnamespace and proname in (
        'homepage_submit_question','homepage_withdraw_question','homepage_delete_question',
        'homepage_unlink_ask','homepage_purge_due','homepage_purge_finish','homepage_orphan_photos'
      ) and has_function_privilege('service_role',oid,'execute')
        and not has_function_privilege('authenticated',oid,'execute')
        and not has_function_privilege('anon',oid,'execute')`)
    expect(permissions.rows).toHaveLength(7)
    await db.exec('set local role service_role')
    expect(await value("has_table_privilege('homepage_question','insert')")).toBe(false)
    expect(await value("has_table_privilege('homepage_question','delete')")).toBe(false)
  })

  it('rechecks the owner and live session at submission and fixes the first photo deadline', async () => {
    await db.exec("update homepage_ask_session set expires_at = now() where token_hash = repeat('2',64); set local role service_role")
    const submit = (key: string, account: string) => value(
      "homepage_submit_question($1,$2,'교재','신규','본문',$3,true)", [key, account, randomUUID()+'.webp'])
    expect(await submit(token, other)).toBe(false)
    expect(await submit('2'.repeat(64), owner)).toBe(false)
    expect(await submit(token, owner)).toBe(true)
    expect(await value(`(select public_consent_version = 'ask-v1' and public_consent_at is not null
      and photo_expires_at = created_at + interval '90 days' and expires_at = created_at + interval '1 year'
      from homepage_question where title='신규')`)).toBe(true)
    await db.exec(`set local role authenticated;
      update homepage_question set answer='답변',answered_at = now() + interval '2 years' where title='신규';
      reset role`)
    expect(await value(`(select photo_expires_at = first_answered_at + interval '30 days'
      and first_answered_at <= statement_timestamp() from homepage_question where title='신규')`)).toBe(true)
  })

  it('prevents approval after repeat withdrawal, including stale editor writes', async () => {
    await db.exec('set local role service_role')
    const revoke = (key: string) => value('homepage_withdraw_question($1,$2)', [prior,key])
    expect(await revoke(other)).toBe(false)
    expect(await revoke(owner)).toBe(true)
    expect(await revoke(owner)).toBe(true)
    await db.exec('set local role anon')
    expect(await value('(select count(*)::int from homepage_answers())')).toBe(0)
    await db.exec('set local role authenticated')
    await expect(db.exec('update homepage_question set published=true')).rejects.toThrow(/check constraint/i)
  })

  it('only revokes linked sessions, makes the queue invisible and preserves failed deletions for retry', async () => {
    await db.exec('set local role service_role')
    expect(await value('homepage_delete_question($1,$2)',[prior,other])).toBe(false)
    await db.query('select homepage_unlink_ask($1)',[owner])
    await db.query('select homepage_unlink_ask($1)',[owner])
    expect(await value('(select count(*)::int from homepage_ask_session)')).toBe(1)
    expect(await value('(select owner_key from homepage_ask_session)')).toBe(other)
    expect(await value('homepage_delete_question($1,$2)',[prior,owner])).toBe(true)
    expect(await value('homepage_delete_question($1,null)',[prior])).toBe(true)
    await db.exec('set local role authenticated')
    expect(await value('(select count(id)::int from homepage_question)')).toBe(0)
    expect(await value('(select count(*)::int from homepage_answers())')).toBe(0)
    await db.exec('set local role service_role')
    expect((await db.query('select * from homepage_purge_due(1)')).rows).toEqual([{id:prior,photo}])
    expect(await value('homepage_purge_finish($1,null)',[prior])).toBe(false)
    expect((await db.query('select * from homepage_purge_due(1)')).rows).toHaveLength(0)
    await db.exec("reset role; update homepage_question set purge_attempted_at = now()-interval '2 minutes'; set local role service_role")
    expect((await db.query('select * from homepage_purge_due(1)')).rows).toEqual([{id:prior,photo}])
    expect(await value('homepage_purge_finish($1,$2)',[prior,photo])).toBe(true)
    expect(await value('(select count(*)::int from homepage_question)')).toBe(0)
  })

  it('keeps the pending row when an acknowledged removal still has a live storage object', async () => {
    await db.query("insert into storage.objects(bucket_id,name) values ('homepage-inquiries',$1)", [photo])
    await db.exec('set local role service_role')
    expect(await value('homepage_delete_question($1,null)',[prior])).toBe(true)
    expect(await value('homepage_purge_finish($1,$2)',[prior,photo])).toBe(false)
    expect(await value('(select photo from homepage_question)')).toBe(photo)
  })

  it('excludes expired posts before cleanup and purges only the file when the post is still live', async () => {
    const expired = randomUUID()
    await db.exec(`
      insert into homepage_question(id,owner_key,category,title,body,created_at,requested_public,published,answer)
        values ('${expired}','${other}','기타','만료 질문','본문',now()-interval '2 years',true,true,'이전 답변');
      update homepage_question set photo_expires_at=now(),purge_attempted_at=now()-interval '2 minutes' where id='${prior}';
      update homepage_ask_session set expires_at=now();
      set local role authenticated;
    `)
    expect(await value('(select id from homepage_question)')).toBe(prior)
    expect(await value('(select id from homepage_answers())')).toBe(prior)
    await db.exec('set local role service_role')
    expect((await db.query('select * from homepage_purge_due(1)')).rows).toEqual([{id:expired,photo:null}])
    expect(await value('(select count(*)::int from homepage_ask_session)')).toBe(0)
    expect(await value('homepage_purge_finish($1,null)',[expired])).toBe(true)
    expect(await value('homepage_purge_finish($1,$2)',[prior,photo])).toBe(true)
    expect(await value('(select photo is null and photo_expires_at is null and published from homepage_question)')).toBe(true)
  })

  it('denies direct staff access to private photos and only schedules stale, unreferenced objects', async () => {
    const orphan = randomUUID()+'.webp'
    await db.exec(`
      insert into storage.objects(bucket_id,name,created_at) values
      ('homepage-files','guide.pdf',now()),
      ('homepage-inquiries','${orphan}',now()-interval '25 hours'),
      ('homepage-inquiries','${randomUUID()}.webp',now()),
      ('homepage-inquiries','${photo}',now()-interval '30 hours');
      set local role authenticated;
    `)
    expect((await db.query('select name from storage.objects')).rows).toEqual([{name:'guide.pdf'}])
    await db.exec('set local role service_role')
    expect((await db.query('select * from homepage_orphan_photos()')).rows).toEqual([{photo:orphan}])
  })
})
