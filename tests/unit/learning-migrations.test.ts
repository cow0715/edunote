import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {pgcrypto} from '@electric-sql/pglite/contrib/pgcrypto'
import {readFileSync,readdirSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {drizzle} from 'drizzle-orm/pglite'
import {sql} from 'drizzle-orm'
import type {TeacherTransaction} from '@/lib/db/transaction'
import {savePaper,finishFailedQuiz} from '@/lib/services/learning-grade'
import {addExam,registerAndScan,loginAndScan} from '@/lib/services/course-roster'
import {assignHomework,saveHomework} from '@/lib/services/homework-save'

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const classId=id(21),weekId=id(31),student=id(41),teacher=id(1)
vi.mock('server-only',()=>({}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  from:()=>({select(){return this},eq(){return this},single:async()=>({data:{teacher_id:teacher,auth_id:id(11)}})}),
})}))
let db:PGlite
vi.mock('@/lib/db/transaction',async load=>({
  ...await load<typeof import('@/lib/db/transaction')>(),
  withTeacherTransaction:(owner:string,work:(context:TeacherTransaction)=>Promise<unknown>)=>drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role edunote_app`)
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:owner})},true)`)
    return work({teacherId:id(1),tx:tx as unknown as TeacherTransaction['tx']})
  }),
}))

const root='supabase/migrations/'
const files=readdirSync(root).filter(f=>f.endsWith('.sql')).sort()
const qr='r'.repeat(32)
const identity={draft:'a'.repeat(64),kakao:'481',phone:'01012341111',session:'b'.repeat(64)}
const cutover=readFileSync(root+'20261230174000_learning_app_cutover.sql','utf8')
const legacyId=id(101)
async function verifyBeforeUpgrade(){
  // With either preparation file missing, legacy writers must remain available.
  await expect(db.exec(cutover)).rejects.toThrow('Learning application permissions are not ready')
  await db.exec('rollback')
  expect((await db.query(`select 1 from pg_proc where proname in
    ('login_and_scan_class_qr','finish_and_scan_course_class_qr')`)).rows).toHaveLength(2)
}
async function seedLegacy(){
  await db.exec(`
    insert into teacher(id,auth_id,email,name,approval_status) values
      ('${legacyId}','${id(102)}','legacy@example.invalid','Legacy','approved');
    insert into class(id,teacher_id,name,start_date,end_date,learning_mode)
      values('${legacyId}','${legacyId}','legacy',current_date-3,current_date+3,'csat');
    insert into week(id,class_id,week_number,start_date,course_policy)
      values('${legacyId}','${legacyId}',1,current_date,'{"mock":"ended","parent":"closed"}');
    insert into student(id,teacher_id,name) values ('${legacyId}','${legacyId}','Legacy');
    insert into class_student(class_id,student_id,joined_at) values('${legacyId}','${legacyId}',now()-interval '2 days');
    insert into course_exam(id,week_id,title,items) values
      ('${legacyId}','${legacyId}','old','${JSON.stringify(Array(12).fill({answer:1}))}');
    insert into course_attempt(exam_id,student_id,answers) values ('${legacyId}','${legacyId}','[1,2]');
    insert into course_homework_sheet(id,week_id,student_id,submitted,completed,remaining)
      values ('${legacyId}','${legacyId}','${legacyId}',true,'{A}','{B}');
    insert into course_homework_notice(sheet_id,revision,stage,items) values ('${legacyId}',0,0,'{B}');
  `)
}
async function legacySnapshot(){
  const result=await db.query(`select to_jsonb(w) w,to_jsonb(e) e,to_jsonb(a) a,to_jsonb(s) s,to_jsonb(n) n,
    jsonb_build_object('lesson_message_id',null,'lesson_status',null)||to_jsonb(h) h
    from week w join course_exam e on e.week_id=w.id join course_attempt a on a.exam_id=e.id
    join course_homework_sheet s on s.week_id=w.id join course_homework_notice n on n.sheet_id=s.id
    join course_notice_hold h on h.class_id=w.class_id where w.id=$1`,[legacyId])
  expect(result.rows).toHaveLength(1)
  return result.rows
}
beforeAll(async()=>{
  db=new PGlite({extensions:{pgcrypto}})
  await db.exec(readFileSync('tests/fixtures/isolated-supabase.sql','utf8'))
  let before:Awaited<ReturnType<typeof legacySnapshot>>|undefined
  for(const file of files){
    if(file.startsWith('20261230171000')){
      await seedLegacy()
      before=await legacySnapshot()
      await verifyBeforeUpgrade()
    }
    if(file.startsWith('20261230172000')||file.startsWith('20261230173000'))await verifyBeforeUpgrade()
    try{await db.exec(readFileSync(root+file,'utf8'))}
    catch(error){throw new Error(file,{cause:error})}
  }
  expect(await legacySnapshot()).toEqual(before)
  expect((await db.query('select 1 from lesson_notice_job')).rows).toHaveLength(0)
  await db.exec(`
    insert into teacher(id,auth_id,email,name,approval_status) values
      ('${teacher}','${id(11)}','a@example.invalid','A','approved'),
      ('${id(2)}','${id(12)}','b@example.invalid','B','approved');
    insert into class(id,teacher_id,name,start_date,end_date,learning_mode) values
      ('${classId}','${teacher}','A',current_date-3,current_date+3,'csat'),
      ('${id(22)}','${id(2)}','B',current_date-3,current_date+3,'csat');
    insert into week(id,class_id,week_number,start_date) values
      ('${weekId}','${classId}',1,(now() at time zone 'Asia/Seoul')::date),
      ('${id(32)}','${id(22)}',1,current_date);
    insert into student(id,teacher_id,name) values ('${student}','${teacher}','A'),('${id(42)}','${id(2)}','B');
    insert into class_student(class_id,student_id,joined_at) values
      ('${classId}','${student}',now()-interval '1 day'),('${id(22)}','${id(42)}',now()-interval '1 day');
    insert into vocab_test(id,week_id) values('${id(50)}','${weekId}');
    insert into course_class_qr(class_id,token,registration_open,expires_at) values('${classId}','${qr}',true,'infinity');
    insert into course_class_qr_draft(token_hash,qr_token,name,school,mother_phone,expires_at)
      values('${identity.draft}','${qr}','신규','학교','01011119999',now()+interval '1 hour')`)
},90000)
afterAll(async()=>db.close())

it('delays only the chosen teacher channel and leaves the original event time unchanged',async()=>{
  await db.exec('begin')
  try{
    await db.exec(`insert into course_notice_settings(teacher_id,scope,config) values
      ('${teacher}','dispatch:absent','{"delay":30,"audience":"mother","paused":false}');
      insert into lesson_notice_job(student_id,class_id,kind,source,event_key) values
      ('${student}','${classId}','absent','${weekId}','test-delay'),
      ('${student}','${classId}','makeup','${weekId}','test-delay');`)
    const result=await db.query("select kind,extract(epoch from due_at-created_at)::int seconds from lesson_notice_job where event_key='test-delay' order by kind")
    expect(result.rows).toEqual([{kind:'absent',seconds:1800},{kind:'makeup',seconds:0}])
  }finally{await db.exec('rollback')}
})

it('applies every migration including both historical vocabulary changes, with no new version collisions',async()=>{
  const stamps=files.map(f=>f.split('_')[0])
  expect(stamps.filter((s,i)=>stamps.indexOf(s)!==i)).toEqual([])
  expect((await db.query(`select 1 from information_schema.columns where table_schema='public' and
    (table_name,column_name) in (('vocab_word','example_sentence'),('student_vocab_answer','retake_answer'),
    ('exam_photo_job_item','finalized_grade_version'),('week_score','vocab_retake_correct'),
    ('vocab_word','example_translation'),('student_vocab_answer','retake_is_correct'))`)).rows).toHaveLength(6)
  const removed=[...cutover.matchAll(/drop (?:function|trigger) if exists (?:public\.)?(\w+)/g)].map(m=>m[1])
  expect(removed).toHaveLength(42)
  expect(removed).toEqual(expect.arrayContaining(["capture_answer_version","guard_paper_vocab_submission","paper_vocab_submission_guard"]))
  expect((await db.query(`select proname from pg_proc where pronamespace='public'::regnamespace and proname=any($1::text[])
    union all select tgname from pg_trigger where tgname=any($1::text[])`,[removed])).rows).toEqual([])
})

it('isolates owners after applying all policies and restricts authentication and grading columns',async()=>{
  const auth='public.authenticate_student_qr(uuid,text,text,text,text,text)'
  expect((await db.query(`select rolname from pg_roles where rolname in ('anon','authenticated','service_role','edunote_app')
    and has_function_privilege(rolname,$1,'execute')`,[auth])).rows).toEqual([{rolname:'edunote_app'}])
  for(const role of ['anon','authenticated','edunote_app']){
    expect((await db.query(`select 1 from pg_class where relnamespace='public'::regnamespace
      and relname in ('course_session','course_class_qr_draft') and has_any_column_privilege($1,oid,'SELECT,INSERT,UPDATE')`,[role])).rows).toEqual([])
  }
  await drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role edunote_app`)
    expect((await tx.execute(sql`select id from week`)).rows).toEqual([])
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
    expect((await tx.execute(sql`select id from week`)).rows).toEqual([{id:weekId}])
    expect((await tx.execute(sql`update week set homework_total=9 where id=${id(32)} returning id`)).rows).toEqual([])
    expect((await tx.execute(sql`select has_column_privilege('course_vocab_check','marked_items','update') allowed`)).rows).toEqual([{allowed:false}])
  })
})

it('persists student homework, supersedes the pending notice and preserves the original grade',async()=>{
  const tasks=['A','B']
  await assignHomework({classId,weekId},tasks)
  const form=new FormData()
  form.set('taskVersion',JSON.stringify(tasks))
  form.set('doneTask','A')
  const submit=()=>saveHomework({classId,weekId,student,mode:'student',form})
  expect(await submit()).toBeTruthy()
  form.set('revision','0')
  form.append('doneTask','B')
  expect(await submit()).toBeNull()
  expect((await db.query('select status from course_homework_notice where sheet_id<>$1',[legacyId])).rows).toEqual([{status:'superseded'}])
  const test=id(50)
  await expect(savePaper({test_id:test,student_id:student,marked_items:[],online_rounds:[]})).rejects.toThrow(/입력 설정/)
  await db.exec(`update week set course_policy=course_policy || '{"vocab":"open"}'::jsonb where id='${weekId}'`)
  expect(await savePaper({test_id:test,student_id:student,marked_items:[],online_rounds:[]})).toEqual({error:null})
  expect(await finishFailedQuiz(test,student,0,[{id:id(80),word:'a',meaning:'A',verdict:'wrong'}])).toBe(true)
  expect((await db.query('select 1 from course_vocab_retry_notice')).rows).toHaveLength(1)
})

it('uses real QR, membership and session constraints through signup and repeat login',async()=>{
  expect(await addExam(classId,{week_id:weekId,title:'test',items:Array(12).fill({answer:1})})).toEqual({error:null})
  const result=await registerAndScan(classId,qr,identity)
  expect(result).toMatchObject({status:'linked',attendance:{status:'present'}})
  if(!('student' in result))throw Error('missing student')
  expect(await loginAndScan(classId,qr,{kakao:identity.kakao,session:'c'.repeat(64),phone:null})).toMatchObject({status:'linked',attendance:{status:'duplicate'}})
  expect((await db.query('select 1 from course_exam_recipient where student_id=$1',[result.student])).rows).toHaveLength(1)
})

it('keeps private answers and credentials inaccessible to clients and rejects suspended staff',async()=>{
  for(const role of ['anon','authenticated']){
    expect((await db.query(`select relname from pg_class where relnamespace='public'::regnamespace
      and relname in ('course_attempt','course_exam','course_homework_sheet','course_homework_notice',
        'course_online_attempt','course_vocab_check','course_membership','course_notice_hold')
      and has_any_column_privilege($1,oid,'SELECT,INSERT,UPDATE')`,[role])).rows).toEqual([])
  }
  for(const name of ['portal_direct_login','finish_course_class_qr']){
    const signature='public.'+name+'(text,text,text,text)'
    expect((await db.query(`select rolname from pg_roles where rolname in ('anon','authenticated','service_role','edunote_app')
      and has_function_privilege(rolname,$1,'execute')`,[signature])).rows).toEqual([{rolname:'service_role'}])
  }
  await db.exec(`update teacher set approval_status='blocked' where id='${teacher}'`)
  try{
    await drizzle(db).transaction(async tx=>{
      await tx.execute(sql`set local role edunote_app`)
      await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
      expect((await tx.execute(sql`select id from week`)).rows).toEqual([])
      expect((await tx.execute(sql`select id from course_exam`)).rows).toEqual([])
    })
    await expect(drizzle(db).transaction(async tx=>{
      await tx.execute(sql`set local role edunote_app`)
      await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
      await tx.execute(sql`select public.authenticate_student_qr(${classId},${qr},null,'481',${'e'.repeat(64)},null)`)
    })).rejects.toMatchObject({cause:{message:'Invalid student QR context'}})
  }finally{
    await db.exec(`update teacher set approval_status='approved' where id='${teacher}'`)
  }
})

it('limits dashboard reads and memo writes to the approved owner, including legacy client grants',async()=>{
  for(const role of ['anon','authenticated']){
    expect((await db.query(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r'
      and (has_table_privilege($1,oid,'TRUNCATE') or (not relrowsecurity and has_any_column_privilege($1,oid,'SELECT')))`,[role])).rows).toEqual([])
  }
  await db.exec(`insert into message_log(student_id,message) values ('${student}','A'),('${id(42)}','B');
    insert into teacher_memos(teacher_id,student_id,content) values ('${id(2)}','${id(42)}','B')`)
  await drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role authenticated`)
    expect((await tx.execute(sql`select message from message_log`)).rows).toEqual([])
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
    expect((await tx.execute(sql`select id from teacher`)).rows).toEqual([{id:teacher}])
    expect((await tx.execute(sql`select id from class`)).rows).toEqual([{id:classId}])
    expect((await tx.execute(sql`select message from message_log`)).rows).toEqual([{message:'A'}])
    await tx.execute(sql`insert into teacher_memos(teacher_id,student_id,content) values (${teacher},${student},'A')`)
    expect((await tx.execute(sql`select content from teacher_memos`)).rows).toEqual([{content:'A'}])
  })
  await expect(drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role authenticated`)
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
    await tx.execute(sql`insert into teacher_memos(teacher_id,student_id,content) values (${teacher},${id(42)},'invalid')`)
  })).rejects.toMatchObject({cause:{code:'42501'}})
})

it('upgrades the dashboard without optional tables and protects comparison history',async()=>{
  const model=new PGlite({extensions:{pgcrypto}})
  try{
    await model.exec(readFileSync('tests/fixtures/isolated-supabase.sql','utf8'))
    for(const file of files){
      if(file.startsWith('20261230170000')){
        await model.exec(`
          drop table exam_question_choice,mock_exam_question_tag;
          alter table dev_compare_history disable row level security;
          drop policy "본인 히스토리만 접근" on dev_compare_history;
          grant all on dev_compare_history,prompts to anon,authenticated;
        `)
      }
      await model.exec(readFileSync(root+file,'utf8'))
    }
    expect((await model.query(`select relname from pg_class where relnamespace='public'::regnamespace
      and (relname in ('exam_question_choice','mock_exam_question_tag') or
        (relname in ('prompts','dev_compare_history') and
          (not relrowsecurity or has_any_column_privilege('anon',oid,'SELECT,INSERT,UPDATE')
           or has_table_privilege('anon',oid,'DELETE,TRUNCATE') or has_table_privilege('authenticated',oid,'TRUNCATE'))))`)).rows).toEqual([])
    await model.exec(`
      insert into teacher(id,auth_id,email,name,approval_status) values
        ('${teacher}','${id(11)}','a@example.invalid','A','approved'),
        ('${id(2)}','${id(12)}','b@example.invalid','B','approved');
      insert into dev_compare_history(teacher_id,fn_id,fn_label) values ('${id(2)}','B','B');
      set role authenticated;
      set request.jwt.claims='{"sub":"${id(11)}"}';
      insert into dev_compare_history(teacher_id,fn_id,fn_label) values ('${teacher}','A','A');
      update dev_compare_history set note='mine';
    `)
    expect((await model.query('select fn_id,note from dev_compare_history')).rows).toEqual([{fn_id:'A',note:'mine'}])
    await expect(model.exec(`update dev_compare_history set teacher_id='${id(2)}'`)).rejects.toMatchObject({code:'42501'})
    expect((await model.query('delete from dev_compare_history returning fn_id')).rows).toEqual([{fn_id:'A'}])
    await model.exec('reset role')
    expect((await model.query('select fn_id,note from dev_compare_history')).rows).toEqual([{fn_id:'B',note:''}])
  }finally{await model.close()}
},60000)
