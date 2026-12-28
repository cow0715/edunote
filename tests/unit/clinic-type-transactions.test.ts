import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { sql } from 'drizzle-orm'
import type { TeacherTransaction } from '@/lib/db/transaction'
import { resetConceptDefaults, DEFAULT_CATEGORIES } from '@/lib/services/concept-defaults'
import { saveClinicEnrollment, studentClinic } from '@/lib/services/clinic-enrollments'
vi.mock('server-only',()=>({}))
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const teacher=id(1), user=id(11), cls=id(21), student=id(41), slot=id(51), secondSlot=id(52)
const migration='supabase/migrations/20261023124035_clinic_type_transactions.sql'
describe('concept defaults and clinic enrollment transactions under RLS',()=>{
  let db:PGlite
  let orm:ReturnType<typeof drizzle>
  beforeAll(async()=>{
    db=new PGlite()
    for(const file of ['tests/fixtures/transaction-schema.sql','tests/fixtures/compound-transaction-schema.sql',
      'supabase/migrations/20260929101449_server_transaction_role.sql','supabase/migrations/20261019000002_expand_transaction_writes.sql'])
      await db.exec(readFileSync(file,'utf8'))
    await db.exec(`create table concept_category(exam_scope text default 'legacy',id uuid primary key default gen_random_uuid(),teacher_id uuid references teacher,name text not null,sort_order int default 0);
      alter table concept_tag add column exam_scope text default 'legacy',add column concept_category_id uuid references concept_category on delete set null,add column sort_order int default 0;
      alter table clinic_slot add column is_active boolean default true;
      create table tag_reference(id int primary key,concept_tag_id uuid references concept_tag on delete cascade);
      insert into student(id,teacher_id,name) values('${student}','${teacher}','own'),('${id(42)}','${id(2)}','foreign');
      insert into class_student(class_id,student_id) values('${cls}','${student}');
      insert into clinic_slot(id,teacher_id,is_active) values('${slot}','${teacher}',true),('${secondSlot}','${teacher}',true),('${id(53)}','${teacher}',false),('${id(54)}','${id(2)}',true);
      insert into concept_category(id,teacher_id,name) values('${id(61)}','${teacher}','old'),('${id(62)}','${id(2)}','foreign');
      insert into concept_tag(id,teacher_id,concept_category_id,name) values('${id(71)}','${teacher}','${id(61)}','old'),('${id(72)}','${id(2)}','${id(62)}','foreign');
      insert into tag_reference values(1,'${id(71)}');`)
    await db.exec(readFileSync(migration,'utf8'))
    await db.exec(`alter table clinic_slot add column weekday text default 'mon',add column starts_at time default '16:00',add column ends_at time default '17:00';
      update clinic_slot set weekday='wed' where id='${secondSlot}';
      update clinic_slot set weekday='fri' where id='${id(53)}';
      alter table clinic_slot add unique(teacher_id,weekday);
      create table clinic_attendance(teacher_id uuid,student_id uuid,date date,clinic_slot_id uuid,status text,unique(teacher_id,student_id,date));
    `)
    await db.exec(readFileSync('supabase/migrations/20261228000001_class_clinic_slots.sql','utf8'))
    await db.exec(`update clinic_slot set class_id='${cls}' where teacher_id='${teacher}'`)
    orm=drizzle(db)
  },30_000)
  afterAll(async()=>{await db?.close()})
  const run=<T>(work:(c:TeacherTransaction)=>Promise<T>)=>orm.transaction(async tx=>{
    await tx.execute(sql`set local role edunote_app`)
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:user})},true)`)
    return work({tx:tx as unknown as TeacherTransaction['tx'],teacherId:teacher})
  })
  it('rolls back deleted categories, tags and FK cascades on a later replacement failure',async()=>{
    await db.exec(`create function fail_tag() returns trigger language plpgsql as $$begin if new.name='가정법/조동사' then raise exception 'injected'; end if;return new;end$$;
      create trigger fail_tag before insert on concept_tag for each row execute function fail_tag();`)
    await expect(run(resetConceptDefaults)).rejects.toThrow()
    expect((await db.query('select name from concept_category order by name')).rows).toEqual([{name:'foreign'},{name:'old'}])
    expect((await db.query('select name from concept_tag order by name')).rows).toEqual([{name:'foreign'},{name:'old'}])
    expect((await db.query('select * from tag_reference')).rows).toEqual([{id:1,concept_tag_id:id(71)}])
    await db.exec('drop trigger fail_tag on concept_tag')
  })
  it('replaces only own defaults with the unchanged category/tag order and can repeat',async()=>{
    await db.exec(`insert into concept_category(teacher_id,name,exam_scope) values('${teacher}','csat','csat')`)
    await run(resetConceptDefaults)
    expect((await db.query("select name from concept_category where exam_scope='csat'")).rows).toEqual([{name:'csat'}])
    const rows=()=>db.query<{name:string;sort_order:number;tags:string[]}>(`select c.name,c.sort_order,json_agg(t.name order by t.sort_order) as tags from concept_category c join concept_tag t on t.concept_category_id=c.id where c.teacher_id='${teacher}' group by c.id order by c.sort_order`)
    expect((await rows()).rows.map(r=>({name:r.name,tags:r.tags}))).toEqual(DEFAULT_CATEGORIES)
    await run(resetConceptDefaults)
    expect((await rows()).rows).toHaveLength(3)
    expect((await db.query(`select name from concept_tag where teacher_id='${id(2)}'`)).rows).toEqual([{name:'foreign'}])
  })
  it('restricts category/tag writes and clinic inserts to owned records despite broad policies',async()=>{
    await expect(run(c=>c.tx.execute(sql`insert into concept_category(teacher_id,name) values(${id(2)}::uuid,'forged')`))).rejects.toThrow()
    await expect(run(c=>c.tx.execute(sql`insert into concept_tag(teacher_id,name) values(${id(2)}::uuid,'forged')`))).rejects.toThrow()
    for(const [t,s,k] of [[id(2),student,slot],[teacher,id(42),slot],[teacher,student,id(54)]])
      await expect(run(c=>c.tx.execute(sql`insert into clinic_enrollment(teacher_id,student_id,clinic_slot_id) values(${t}::uuid,${s}::uuid,${k}::uuid)`))).rejects.toThrow()
  })
  it('creates an enrollment with its joined slot and repeated requests do not duplicate it',async()=>{
    const first=await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-23'}))
    expect(first.enrollment).toMatchObject({student_id:student,clinic_slot_id:slot,end_date:null,clinic_slot:{id:slot}})
    const second=await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-24'}))
    expect(second.enrollment?.id).toBe(first.enrollment?.id)
    expect((await db.query('select * from clinic_enrollment')).rows).toHaveLength(1)
  })
  it('moves an open enrollment start earlier and reopens a previously ending overlap',async()=>{
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-01'}))
    expect((await db.query('select start_date::text from clinic_enrollment')).rows).toEqual([{start_date:'2026-10-01'}])
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-25',action:'unenroll'}))
    const reopened=await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-24'}))
    expect(reopened.enrollment?.end_date).toBeNull()
    expect((await db.query('select * from clinic_enrollment')).rows).toHaveLength(1)
  })
  it('rejects foreign/inactive slots, foreign/non-active students and invalid dates without writes',async()=>{
    const before=(await db.query('select * from clinic_enrollment')).rows
    for(const k of [id(53),id(54)])await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:k}))).rejects.toMatchObject({status:422})
    await expect(run(c=>saveClinicEnrollment(c,{student_id:id(42),clinic_slot_id:slot}))).rejects.toMatchObject({status:403})
    await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-02-30'}))).rejects.toMatchObject({status:400})
    await db.exec(`update class_student set left_at=now()`)
    await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot}))).rejects.toMatchObject({status:422})
    await db.exec('update class_student set left_at=null')
    expect((await db.query('select * from clinic_enrollment')).rows).toEqual(before)
  })
  it('rejects unscoped removal and rolls back failed slot removal, including future starts',async()=>{
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:secondSlot,start_date:'2026-11-10'}))
    await expect(run(c=>saveClinicEnrollment(c,{student_id:student,action:'unenroll'}))).rejects.toMatchObject({status:400})
    await db.exec(`create function fail_close() returns trigger language plpgsql as $$begin if new.clinic_slot_id='${secondSlot}' then raise exception 'injected';end if;return new;end$$;
      create trigger fail_close before update on clinic_enrollment for each row execute function fail_close();`)
    await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:secondSlot,start_date:'2026-10-26',action:'unenroll'}))).rejects.toThrow()
    expect((await db.query('select end_date from clinic_enrollment')).rows).toEqual([{end_date:null},{end_date:null}])
    await db.exec('drop trigger fail_close on clinic_enrollment')
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:secondSlot,start_date:'2026-10-26',action:'unenroll'}))
    expect((await db.query('select end_date::text from clinic_enrollment order by start_date')).rows).toEqual([{end_date:null},{end_date:'2026-11-10'}])
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-10-26',action:'unenroll'}))
  })
  it('does not create a partial enrollment when insert fails and migration is repeatable',async()=>{
    await db.exec(`create function fail_enroll() returns trigger language plpgsql as $$begin raise exception 'injected';end$$;
      create trigger fail_enroll before insert on clinic_enrollment for each row execute function fail_enroll();`)
    await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2026-12-01'}))).rejects.toThrow()
    expect((await db.query('select * from clinic_enrollment')).rows).toHaveLength(2)
    await db.exec('drop trigger fail_enroll on clinic_enrollment')
    await db.exec(readFileSync(migration,'utf8'))
  })
  it('shares recurring days with the teacher and rejects stale, inactive and foreign choices',async()=>{
    await db.exec(`delete from clinic_enrollment;`)
    const read=()=>run(c=>studentClinic(c,student))
    const save=(version:string,ids:string[])=>run(c=>studentClinic(c,student,{version,ids}))
    const initial=await read()
    expect(initial.slots.map(s=>s.id)).toEqual([slot,secondSlot])
    for(const ids of [[id(53)],[id(54)],[slot,slot]]) await expect(save(initial.version,ids)).rejects.toThrow()
    await db.exec("update clinic_slot set starts_at='16:15' where weekday='wed'")
    expect((await save(initial.version,[slot])).conflict).toBe(true)
    const fresh=await read()
    expect(fresh.slots.some(s=>s.enrolled)).toBe(false)
    const first=await save(fresh.version,[slot])
    // Simulate a conflicting assignment after the initial schedule was read.
    await db.exec(`create function close_new_assignment() returns trigger language plpgsql as $$
      begin new.end_date=new.start_date; return new; end $$;
      create trigger close_new_assignment before insert on clinic_enrollment for each row execute function close_new_assignment()`)
    try {
      await expect(save(first.version,[secondSlot])).rejects.toMatchObject({status:409})
      expect((await read()).version).toBe(first.version)
    } finally {
      await db.exec('drop trigger close_new_assignment on clinic_enrollment; drop function close_new_assignment()')
    }
    const changed=await save(first.version,[secondSlot])
    expect(changed.slots.map(s=>s.enrolled)).toEqual([false,true])
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot}))
    expect((await save(changed.version,[])).conflict).toBe(true)
    const both=await read()
    expect(both.slots.every(s=>s.enrolled)).toBe(true)
    expect((await save(both.version,[])).slots.every(s=>!s.enrolled)).toBe(true)
    await run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:slot,start_date:'2099-01-01'}))
    const future=await read()
    await expect(save(future.version,[slot])).rejects.toThrow('변경 예정')
    await db.exec('update class_student set left_at=now()')
    await expect(save(future.version,[secondSlot])).rejects.toMatchObject({status:422})
  })

  it('isolates class timetables, rejects shared assignments and separates same-day attendance',async()=>{
    const other=id(81), a=id(82), b=id(83)
    await db.exec(`
      update class_student set left_at=null where student_id='${student}';
      delete from clinic_enrollment;
      insert into class(id,teacher_id,name,start_date,end_date) values ('${other}','${teacher}','B',current_date,current_date+30);
    `)

    const read=()=>run(c=>studentClinic(c,student))
    const save=(version:string,ids:string[])=>run(c=>studentClinic(c,student,{version,ids}))
    const initial=await save((await read()).version,[slot])
    await db.exec(`update clinic_slot set class_id=null; insert into clinic_slot(id,teacher_id,class_id,weekday,starts_at) values
      ('${a}','${teacher}','${cls}','mon','15:00'),('${b}','${teacher}','${other}','mon','16:00')`)
    expect((await save(initial.version,[])).conflict).toBe(true)
    const fresh=await read()
    expect(fresh.slots.map(s=>s.id)).toEqual([a])
    for(const bad of [b,secondSlot,slot]){
      await expect(save(fresh.version,[bad])).rejects.toThrow()
      await expect(run(c=>saveClinicEnrollment(c,{student_id:student,clinic_slot_id:bad}))).rejects.toMatchObject({status:422})
    }
    expect((await save(fresh.version,[a])).slots.map(s=>s.id)).toEqual([a])
    await db.exec(`insert into class_student(class_id,student_id) values('${other}','${student}')`)
    const both=await save((await read()).version,[a,b])
    expect(both.slots.map(s=>s.enrolled)).toEqual([true,true])
    await db.exec(`insert into clinic_attendance values ('${teacher}','${student}',current_date,'${a}','present'),('${teacher}','${student}',current_date,'${b}','absent')`)
    await db.exec(`update clinic_slot set use_common=true,is_active=false where id='${a}'`)
    expect((await read()).slots.map(s=>s.id).sort()).toEqual([b])
    expect((await db.query('select * from clinic_attendance')).rows).toHaveLength(2)
    await expect(db.exec(`insert into clinic_slot(id,teacher_id,weekday) values ('${id(86)}','${teacher}','mon')`)).rejects.toThrow()
    await expect(db.exec(`insert into clinic_slot(id,teacher_id,class_id,weekday) values ('${id(87)}','${id(2)}','${cls}','mon')`)).rejects.toThrow()
  })
})
