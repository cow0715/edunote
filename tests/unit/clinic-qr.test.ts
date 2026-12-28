import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { expect, it } from 'vitest'

it('rechecks the fixed QR, enrollment and time window before recording only the chosen lesson',async()=>{
  const db=new PGlite()
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table class(id uuid primary key,teacher_id uuid,archived_at timestamptz,learning_mode text);
      create table student(id uuid primary key,teacher_id uuid);
      create table course_class_qr(token text,class_id uuid,expires_at timestamptz,starts time,ends time);
      create table class_student(class_id uuid,student_id uuid,joined_at timestamptz default now(),left_at timestamptz);
      create table week(class_id uuid,start_date date);
      create table attendance(id uuid default gen_random_uuid(),class_id uuid,student_id uuid,date date,status text,scanned_at timestamptz,qr_revision integer,qr_review boolean,qr_notice text,unique(class_id,student_id,date));
      create table clinic_slot(id uuid primary key,teacher_id uuid,weekday text,starts_at time,ends_at time,is_active boolean default true,unique(teacher_id,weekday));
      create table clinic_enrollment(teacher_id uuid,student_id uuid,clinic_slot_id uuid,start_date date,end_date date);
      create table clinic_attendance(teacher_id uuid,student_id uuid,clinic_slot_id uuid,date date,status text,unique(teacher_id,student_id,date));
    `)
    const sql=(name:string)=>readFileSync('supabase/migrations/'+name+'.sql','utf8')
    const regular=sql('20261227190000_fixed_class_attendance')
    await db.exec(regular.slice(regular.indexOf('create function public.scan_class_attendance'),regular.indexOf('-- Use the same row lock')))
    await db.exec(sql('20261228000001_class_clinic_slots'))
    await db.exec(sql('20261228000002_clinic_qr_attendance'))
    await db.exec(sql('20261229000001_class_only_clinic'))
    const id=(n:number)=>'00000000-0000-4000-8000-00000000000'+n
    const teacher=id(1),student=id(2),cls=id(3),other=id(4),slot=id(5)
    await db.exec(`
      set timezone='Asia/Seoul';
      insert into class values ('${cls}','${teacher}',null,'csat'),('${other}','${teacher}',null,'csat');
      insert into student values ('${student}','${teacher}');
      insert into course_class_qr values ('qr','${cls}','infinity',null,null);
      insert into class_student(class_id,student_id) values ('${cls}','${student}');
      insert into clinic_slot(id,teacher_id,class_id,weekday,starts_at,ends_at)
        values ('${slot}','${teacher}','${other}',lower(to_char(current_date,'Dy')),'00:00','23:59');
    `)
    const scan=async(target:string|null=null,token='qr')=>(await db.query<{r:{status:string;choices?:unknown[];kind?:string}}>(
      'select scan_lesson_attendance($1,$2,$3) r',[token,student,target])).rows[0].r
    expect((await scan(null,'old')).status).toBe('closed')
    expect((await scan()).status).toBe('holiday')
    await db.exec(`insert into clinic_enrollment values ('${teacher}','${student}','${slot}',current_date,null)`)
    expect((await scan(slot)).status).toBe('changed')
    await db.exec(`update clinic_slot set class_id='${cls}'; insert into week values ('${cls}',current_date)`)
    expect((await scan()).choices).toHaveLength(2)
    expect((await db.query('select * from attendance')).rows).toHaveLength(0)
    expect((await db.query('select * from clinic_attendance')).rows).toHaveLength(0)
    await db.exec('update clinic_enrollment set end_date=current_date')
    expect((await scan(slot)).status).toBe('changed')
    expect((await scan()).status).toBe('present')
    await db.exec('update clinic_enrollment set end_date=null')
    expect(await scan(slot)).toMatchObject({status:'present',kind:'clinic'})
    expect((await scan('regular')).status).toBe('duplicate')
    await db.exec('delete from week')
    expect((await scan()).status).toBe('duplicate')
    expect((await db.query('select * from clinic_attendance')).rows).toHaveLength(1)
    await db.exec("update clinic_attendance set scanned_at=null,status='absent'; update clinic_slot set class_id=null,is_active=false")
    expect((await scan()).status).toBe('holiday')
    await expect(db.exec('update clinic_slot set is_active=true')).rejects.toThrow()
    await db.exec(`update clinic_slot set class_id='${cls}',is_active=true`)
    expect((await scan()).status).toBe('review')
    expect((await db.query('select status,qr_review from clinic_attendance')).rows).toEqual([{status:'absent',qr_review:true}])
    await db.exec("update clinic_slot set starts_at=case when localtime<'12:00' then time '20:00' else time '02:00' end, ends_at=case when localtime<'12:00' then time '21:00' else time '03:00' end")
    expect((await scan()).status).toBe('outside')
    await db.exec('update class_student set left_at=now()')
    expect((await scan()).status).toBe('other')
  } finally {await db.close()}
},30000)
