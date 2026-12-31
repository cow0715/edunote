import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {afterAll,beforeAll,expect,it} from 'vitest'

const db=new PGlite()
const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const [owner,student,group,week,event]=[1,2,3,4,5].map(id)
const setup=`
  create role anon; create role authenticated; create role service_role;
  create table student(id uuid primary key,teacher_id uuid,phone text,mother_phone text,father_phone text);
  create table class(id uuid,teacher_id uuid,end_date date,archived_at timestamptz);
  create table class_student(student_id uuid,class_id uuid,joined_at timestamptz,left_at timestamptz);
  create table week(id uuid,class_id uuid);
  create table course_membership(student_id uuid,kakao_id text,kakao_phone text);
  create table course_contact_link(student_id uuid,relation text,kakao_id text,kakao_phone text,roster_phone text,method text,verified_at timestamptz default now());
  create table course_activity(id uuid,week_id uuid,student_id uuid,kind text,state text,staff_note text,updated_at timestamptz);
  create table attendance(id uuid,class_id uuid,student_id uuid,scanned_at timestamptz,qr_revision int);
  create table course_homework_sheet(id uuid,week_id uuid,student_id uuid,revision int);
  create table course_homework_notice(id uuid,sheet_id uuid,revision int,stage int);
  create table vocab_test(id uuid,week_id uuid,is_active boolean);
  create table course_vocab_retry_notice(test_id uuid,student_id uuid,round_number int,created_at timestamptz,delivery_status text default 'pending');
  create table course_vocab_check(test_id uuid);
  create table course_online_vocab(test_id uuid,published_at timestamptz);
  create table course_notice_hold(class_id uuid,student_id uuid,kind text,event_key text,detail text,created_at timestamptz default now(),unique(class_id,student_id,kind,event_key));
  create function course_roster_mobile(raw text) returns text language sql as $$select replace(raw,'-','')$$;
  insert into student values('${student}','${owner}','01011111111','01022222222','01033333333');
  insert into class values('${group}','${owner}',current_date+3,null);
  insert into class_student values('${student}','${group}',now()-interval '5 days',null);
  insert into week values('${week}','${group}');
  insert into vocab_test values('${event}','${week}',true);
  insert into course_homework_sheet values('${event}','${week}','${student}',1);
`
beforeAll(async()=>{
  await db.exec(setup)
  await db.exec(readFileSync('supabase/migrations/20261228193000_verified_notice_recipients.sql','utf8'))
  await db.exec(readFileSync('supabase/migrations/20261230140000_retire_online_first_exam.sql','utf8'))
  await db.exec(readFileSync('supabase/migrations/20261230160000_question_answer_notice.sql','utf8'))
},60000)
afterAll(async()=>{await db.close()})
async function check(kind:string,record=true,revision=0,teacher=owner){
  const result=await db.query<{recipient_role:string;reason:string|null;mobile:string|null}>(
    'select * from course_notice_recipients($1,$2,$3,$4,$5,$6) order by recipient_role',
    [teacher,kind,event,[student],record,revision])
  return result.rows.map(r=>[r.recipient_role,r.mobile??r.reason])
}
it('checks both guardians separately and rejects signups after arrival even for corrections',async()=>{
  await db.exec(`
    insert into course_contact_link values('${student}','mother','m','01022222222','01022222222','kakao');
    insert into attendance values('${event}','${group}','${student}',now(),0);`)
  expect(await check('attendance',false)).toEqual([['father','unregistered'],['mother','01022222222']])
  expect((await db.query('select * from course_notice_hold')).rows).toHaveLength(0)
  await check('attendance')
  await check('attendance')
  expect((await db.query('select blocked_reason from course_notice_hold')).rows).toEqual([{blocked_reason:'unregistered'}])
  await db.exec(`update attendance set qr_revision=1;
    insert into course_contact_link values('${student}','father','f','01033333333','01033333333','kakao');
    update course_contact_link set verified_at=now() where relation='mother';`)
  expect(await check('attendance',true,1)).toEqual([['father','before_signup'],['mother','01022222222']])
  await db.exec("update student set mother_phone='01099999999'")
  expect((await check('attendance',true,1))[1]).toEqual(['mother','phone_changed'])
  expect(await check('attendance',true,1,id(10))).toEqual([])
})
it('requires a matched account at event time and current enrollment for every student notice',async()=>{
  await db.exec(`insert into course_vocab_retry_notice values('${event}','${student}',1,now()-interval '1 day')`)
  expect(await check('vocab')).toEqual([['student','unregistered']])
  await db.exec(`insert into course_membership(student_id,kakao_id,kakao_phone) values('${student}','s','01011111111')`)
  expect(await check('vocab')).toEqual([['student','before_signup']])
  await db.exec(`insert into course_homework_notice(id,sheet_id,revision,stage) values('${event}','${event}',1,0);
    insert into course_online_vocab values('${event}',now());
    update course_vocab_retry_notice set created_at=now(),round_number=2;`)
  expect(await check('online')).toEqual([])
  for(const kind of ['vocab','homework'])expect(await check(kind)).toEqual([['student','01011111111']])
  await db.exec(`insert into course_activity values('${event}','${week}','${student}','question','confirmed','답변',now());
    insert into course_notice_hold(class_id,student_id,kind,event_key) values('${group}','${student}','answer','${event}')`)
  expect(await check('answer')).toEqual([])
  await db.exec("update course_notice_hold set answer_status='sending' where kind='answer'")
  expect(await check('answer')).toEqual([['student','01011111111']])
  expect(await check('answer',true,0,id(10))).toEqual([])
  await db.exec("update course_activity set updated_at=updated_at+interval '1 second'")
  expect(await check('answer')).toEqual([])
  await db.exec("update class_student set left_at=now()")
  expect(await check('homework')).toEqual([['student','inactive']])
  await db.exec("update class_student set left_at=null; update class set end_date=current_date-1")
  expect(await check('vocab')).toEqual([['student','inactive']])
  await db.exec("update class set end_date=current_date+1;update student set phone='01055555555'")
  expect(await check('vocab')).toEqual([['student','phone_changed']])
  await db.exec("update course_membership set kakao_phone='01055555555'")
  expect(await check('vocab')).toEqual([['student','before_signup']])
  await db.exec("update course_vocab_retry_notice set delivery_status='delivered'")
  expect(await check('vocab')).toEqual([])
  expect((await db.query("select has_function_privilege('authenticated','course_notice_recipients(uuid,text,uuid,uuid[],boolean,integer)','execute') as allowed")).rows).toEqual([{allowed:false}])
})

it('checks SMS identity, current sheet revision and guardian role independently',async()=>{
 await db.exec('begin')
 try{
   await db.exec(`truncate course_membership,course_contact_link,course_homework_notice,attendance;
     update student set phone='01011111111',mother_phone='01022222222',father_phone='01011111111';
     update class set end_date=current_date+2;update class_student set left_at=null;
     insert into course_membership(student_id,kakao_id,kakao_phone) values('${student}','s',null);
     insert into course_contact_link(student_id,relation,kakao_id,kakao_phone,roster_phone,method) values
      ('${student}','student','s',null,'01011111111','sms'),('${student}','mother','m','01011111111','01011111111','kakao');
     insert into attendance values('${event}','${group}','${student}',now(),0);
     insert into course_homework_notice(id,sheet_id,revision,stage) values('${event}','${event}',1,0)`)
   for(const stage of [0,1,2]){
     await db.exec('update course_homework_notice set stage='+stage)
     expect(await check('homework',false)).toEqual([['student','01011111111']])
   }
   expect(await check('attendance',false)).toEqual([['father','no_phone'],['mother','phone_changed']])
   await db.exec("update course_membership set kakao_id='new'")
   expect(await check('homework',false)).toEqual([['student','phone_changed']])
   await db.exec('update course_homework_sheet set revision=2')
   expect(await check('homework',false)).toEqual([])
 }finally{await db.exec('rollback')}
})
