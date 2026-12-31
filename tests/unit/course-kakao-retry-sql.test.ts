import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('binds consent to the invited student and claims only current, newly confirmed notices once', async () => {
  const db = new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table student(id uuid primary key default gen_random_uuid());
      create table class(id uuid primary key default gen_random_uuid(), archived_at timestamptz);
      create table week(id uuid primary key default gen_random_uuid(), class_id uuid);
      create table class_student(student_id uuid, class_id uuid, joined_at timestamptz default now(), left_at timestamptz);
      create table vocab_test(id uuid primary key default gen_random_uuid(), week_id uuid, title text, is_active boolean default true);
      create table course_vocab_check(test_id uuid, student_id uuid, online_rounds jsonb default '[]', primary key(test_id,student_id));
      grant select,insert,update on all tables in schema public to service_role;
      insert into student default values; insert into class default values;
      insert into week(class_id) select id from class;
      insert into class_student(student_id,class_id) select student.id,class.id from student,class;
    `)
    async function migrate(file: string) {
      await db.exec(await readFile('supabase/migrations/'+file+'.sql','utf8'))
    }
    await migrate('20261210085900_course_identity')
    await migrate('20261211160000_course_vocab_retry_notice')
    await migrate('20261211170000_vocab_retry_notice_home')
    const newTest = async () => {
      const id = (await db.query<{id:string}>("insert into vocab_test(week_id,title) select id,'3주차' from week returning id")).rows[0].id
      await db.query('insert into course_vocab_check(test_id,student_id) select $1,id from student',[id])
      return id
    }
    const grade = (id:string, rounds: string[][]) => db.query('update course_vocab_check set online_rounds=$2 where test_id=$1',
      [id,JSON.stringify(rounds.map(round=>round.map(verdict=>({verdict}))))])
    const claim = async (id:string) => (await db.query('select * from claim_course_retry_notice($1,(select id from student))',[id])).rows
    const old = await newTest()
    await grade(old,[['wrong']])
    await migrate('20261211170001_course_kakao_retry_delivery')
    await db.exec("set role service_role; insert into course_membership(student_id,invite_hash,invite_expires) select id,'invite',now()+interval '1 day' from student;")
    const link = async (token:string) => (await db.query<{result:string}>("select claim_course_invite($1,'invite') as result",[token])).rows[0].result
    await db.exec("select save_course_kakao_login('assistant','555',false,null)")
    expect(await link('assistant')).toBe('phone_required')
    expect(await link('expired')).toBe('login_required')
    await db.exec("select save_course_kakao_login('session','123',true,'01012345678')")
    expect(await link('session')).toBe('linked')
    expect(await link('session')).toBe('invalid')
    expect(await claim(old)).toEqual([])
    const test = await newTest()
    await grade(test,[['review','wrong']])
    expect(await claim(test)).toEqual([])
    await grade(test,[['correct','wrong']])
    await db.exec("select save_course_kakao_login('again','123',true,'01098765432')")
    expect(await claim(test)).toEqual([{phone:'01098765432',title:'3주차',mistakes:1}])
    expect(await claim(test)).toEqual([])
    await grade(test,[['correct','wrong'],['wrong']])
    expect(await claim(test)).toEqual([])
    const stale = await newTest()
    await grade(stale,[['wrong']])
    await grade(stale,[['wrong'],['correct']])
    expect(await claim(stale)).toEqual([])
    const disconnected = await newTest()
    await grade(disconnected,[['wrong']])
    await db.exec("select save_course_kakao_login('denied','123',true,null)")
    expect(await claim(disconnected)).toEqual([])
    const missing = await newTest()
    await grade(missing,[['wrong']])
    const states = await db.query<{test_id:string;delivery_status:string}>('select test_id,delivery_status from course_vocab_retry_notice')
    expect(Object.fromEntries(states.rows.map(row=>[row.test_id,row.delivery_status]))).toEqual({
      [old]:'preview',[test]:'sending',[stale]:'skipped',[disconnected]:'skipped',[missing]:'no_phone',
    })
    for (const role of ['anon','authenticated']) {
      await db.exec('reset role; set role '+role)
      await expect(claim(test)).rejects.toMatchObject({code:'42501'})
      await expect(link('session')).rejects.toMatchObject({code:'42501'})
    }
  } finally { await db.close() }
}, 30000)

it('records a failed online grade once, locks the original score and permits later review',async()=>{
  const db=new PGlite()
  try{
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table student(id uuid primary key default gen_random_uuid());
      create table class(id uuid primary key default gen_random_uuid(), archived_at timestamptz);
      create table week(id uuid primary key default gen_random_uuid(), class_id uuid);
      create table class_student(student_id uuid, class_id uuid, joined_at timestamptz default now(), left_at timestamptz);
      create table vocab_test(id uuid primary key default gen_random_uuid(), week_id uuid, title text, is_active boolean default true);
      create table course_vocab_check(test_id uuid, student_id uuid, marked_items jsonb,online_rounds jsonb default '[]', primary key(test_id,student_id));
      insert into student default values; insert into class default values;
      insert into week(class_id) select id from class;
      insert into class_student(student_id,class_id) select student.id,class.id from student,class;
      insert into vocab_test(week_id,title) select id,'온라인' from week;`)
    for(const migration of ['20261210085900_course_identity','20261211160000_course_vocab_retry_notice',
      '20261211170000_vocab_retry_notice_home','20261211170001_course_kakao_retry_delivery',
      '20261212090000_paper_vocab_retry_notice','20261218210000_course_roster_recipients','20261222183000_online_vocabulary'])
      await db.exec(await readFile('supabase/migrations/'+migration+'.sql','utf8'))
    await db.exec(`
      insert into course_online_vocab(test_id,mode,items,published_at)
        select id,'written','[{"id":"1","options":[],"retryWord":"go","retryMeaning":"가다"}]',now() from vocab_test;
      insert into course_online_attempt(test_id,student_id,answers,status)
        select vocab_test.id,student.id,'["오답"]','failed' from vocab_test,student;`)
    const notices=async()=> (await db.query('select round_number,wrong_count from course_vocab_retry_notice')).rows
    expect(await notices()).toEqual([])
    await db.exec("update course_online_attempt set status='graded',verdicts='[false]'")
    expect(await notices()).toEqual([{round_number:1,wrong_count:1}])
    await expect(db.exec("update course_vocab_check set marked_items='[]'")).rejects.toThrow(/first_grade_locked/)
    await db.exec(`update course_vocab_check set online_rounds=online_rounds||'[[{"verdict":"correct"}]]'::jsonb`)
    expect(await notices()).toHaveLength(1)
  }finally{await db.close()}
},60000)
