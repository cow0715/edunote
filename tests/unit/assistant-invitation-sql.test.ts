import { readFile } from 'node:fs/promises'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('requires a live invitation, the matching phone and an active class before creating a session', async()=>{
  const db=new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table student(id uuid primary key);
      create table class(id uuid primary key default gen_random_uuid(),archived_at timestamptz);
      insert into class default values;
    `)
    await db.exec(await readFile('supabase/migrations/20261210085900_course_identity.sql','utf8'))
    await db.exec(`
      create function public.save_course_kakao_login(text,text,boolean,text) returns void language sql as $$
        insert into public.course_session(token_hash,kakao_id,expires_at) values($1,$2,now()+interval '7 days')
      $$;
    `)
    await db.exec(await readFile('supabase/migrations/20261221110000_assistant_phone_invitations.sql','utf8'))
    const classId=(await db.query<{id:string}>('select id from class')).rows[0].id
    const phone='01000000000'
    const link='a'.repeat(64), session='b'.repeat(64)
    const claim=async (hash=link,mobile=phone,token=session)=>(await db.query<{result:string}>(
      "select accept_assistant_invitation($1,$2,'123',$3) as result",[hash,mobile,token])).rows[0].result
    await db.query("insert into course_membership(class_id,assistant_phone,assistant_link_hash,invite_expires) values($1,$2,$3,now()+interval '1 day')",[classId,phone,link])
    expect(await claim(link,'01011111111')).toBe('mismatch')
    expect(await claim('c'.repeat(64))).toBe('expired')
    await db.exec('update class set archived_at=now()')
    expect(await claim()).toBe('expired')
    await db.exec("update class set archived_at=null; update course_membership set invite_expires=now()-interval '1 minute'")
    expect(await claim()).toBe('expired')
    expect((await db.query('select * from course_session')).rows).toHaveLength(0)
    await db.exec("update course_membership set invite_expires=now()+interval '1 day'")
    expect(await claim()).toBe(classId)
    expect(await claim(link,phone,'d'.repeat(64))).toBe('expired')
    expect((await db.query('select class_id,kakao_id,assistant_link_hash from course_membership')).rows)
      .toEqual([{class_id:classId,kakao_id:'123',assistant_link_hash:null}])
    expect((await db.query('select token_hash from course_session')).rows).toEqual([{token_hash:session}])
  } finally {await db.close()}
},30000)
