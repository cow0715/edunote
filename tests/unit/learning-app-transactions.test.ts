import {afterAll,beforeAll,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {drizzle} from 'drizzle-orm/pglite'
import {sql} from 'drizzle-orm'
import type {TeacherTransaction} from '@/lib/db/transaction'
import {savePaper,finishFailedQuiz,correctKey} from '@/lib/services/learning-grade'
import {claimRetry,resolveRecipients} from '@/lib/services/learning-notices'
import {saveAttempt,saveActivity} from '@/lib/services/course-events'
import {addExam,syncClassExams,registerAndScan,loginAndScan} from '@/lib/services/course-roster'
import {saveClassQr,scanLesson} from '@/lib/services/lesson-attendance'
import {claimReceipts,applyReceipts,finishAttendance} from '@/lib/services/lesson-receipts'
import {resolveAnswerReview,type AnswerDraft} from '@/lib/week-answer-review'
import {confirmAnswers,startPhotoJob,savePhotoGrades} from '@/lib/services/assessment-save'
import type {CourseItem} from '@/lib/course-exam'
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
beforeAll(async()=>{
  db=new PGlite()
  await db.exec('create role service_role bypassrls; create role authenticated; create role anon;')
  for(const file of ['transaction-schema','compound-transaction-schema'])
    await db.exec(readFileSync('tests/fixtures/'+file+'.sql','utf8'))
  const migration=(name:string)=>readFileSync('supabase/migrations/'+name+'.sql','utf8')
  for(const file of ['20260929101449_server_transaction_role','20261019000002_expand_transaction_writes',
    '20261210085900_course_identity','20261210085901_course_portal_records'])await db.exec(migration(file))
  await db.exec('create table if not exists public.course_vocab_check'+migration('20261210090000_course_portal').split('create table if not exists public.course_vocab_check')[1].split('create index')[0])
  await db.exec(migration('20261211090000_course_exam_recipient'))
  for(const file of ['20261210114804_course_exam_package','20261210140000_course_vocab_online',
    '20261211160000_course_vocab_retry_notice','20261211170001_course_kakao_retry_delivery','20261211180000_course_homework_sheet',
    '20261213160000_course_mock_retries','20261216190000_course_exam_join_day','20261222183000_online_vocabulary',
    '20261230171000_homework_app_access'])await db.exec(migration(file))
  await db.exec(migration('20261022000001_question_pdf_presentation'))
  await db.exec(readFileSync('tests/fixtures/learning-tables.sql','utf8'))
  await db.exec(migration('20261217084000_course_week_extra').split('insert into storage')[0])
  await db.exec(migration('20261213180000_course_notice_center').split('create function public.claim_student')[0])
  await db.exec('alter table course_notice_hold add column blocked_reason text')
  await db.exec(migration('20261221090000_portal_direct_login'))
  await db.exec(migration('20261225160000_qr_sibling_review').split('create or replace function')[0])
  await db.exec(migration('20261230120000_class_qr_signup_arrival'))
  await db.exec(migration('20261230140000_retire_online_first_exam'))
  await db.exec(migration('20261230160000_question_answer_notice'))
  await db.exec(migration('20261230172000_learning_app_access'))
  await db.exec(migration('20261230130000_class_qr_login_arrival'))
  await db.exec(migration('20261230174000_learning_app_cutover'))
  const contacts=migration('20261213190000_course_contact_verification')
  await db.exec(contacts.slice(contacts.indexOf('create function public.course_roster_mobile'),contacts.indexOf('create function public.course_contact_changed')))
  await db.exec(migration('20261231140000_lesson_notice_jobs'))
  await db.exec(`update class set end_date='2099-01-01',learning_mode='csat' where id='${classId}';
    insert into week(id,class_id,week_number,start_date) values('${weekId}','${classId}',1,(now() at time zone 'Asia/Seoul')::date);
    insert into student(id,teacher_id,name,phone) values('${student}','${teacher}','test','01012345678');
    insert into class_student(class_id,student_id,joined_at) values('${classId}','${student}','2020-01-01');
    insert into course_membership(student_id,kakao_id,kakao_phone) values('${student}','account','01012345678');
    insert into vocab_test(id,week_id) values('${id(50)}','${weekId}'),('${id(51)}','${weekId}')`)
},60000)
afterAll(async()=>db.close())
const item={id:id(80),answer:'a',word:'a',why:'',issue:'',original:'a',prompt:'a',source:'word',retryWord:'a',retryMeaning:'A',options:['A','B']}
it('grades paper once, rejects inactive submissions and claims only one eligible event',async()=>{
  const test=id(50)
  const submit=()=>savePaper({test_id:test,student_id:student,marked_items:[{id:item.id,missed:true}],
    online_rounds:[[{id:item.id,word:'a',meaning:'A',answer:'B',paper:true,verdict:'wrong'}]]})
  await db.exec(`update vocab_test set is_active=false where id='${test}'`)
  await expect(submit()).rejects.toThrow()
  await db.exec(`update vocab_test set is_active=true where id='${test}'`)
  expect(await submit()).toEqual({error:null})
  expect((await submit()).error?.code).toBe('23505')
  expect((await db.query('select online_rounds from course_vocab_check')).rows).toMatchObject([{online_rounds:[[{answer:'B',verdict:'wrong'}]]}])
  expect(await claimRetry(test,student)).toMatchObject({phone:'01012345678',mistakes:1})
  expect(await claimRetry(test,student)).toBeNull()
  const check=()=>resolveRecipients(teacher,'vocab',test,[student,student],true,0)
  expect(await check()).toMatchObject([{mobile:'01012345678',reason:null}])
  await db.exec('update course_membership set notice_since=now()')
  expect(await check()).toMatchObject([{mobile:null,reason:'before_signup'}])
  expect((await db.query('select blocked_reason from course_notice_hold')).rows).toEqual([{blocked_reason:'before_signup'}])
})
it('rejects a stale grade and rolls back the grade if the retry event cannot be written',async()=>{
  const test=id(51)
  await savePaper({test_id:test,student_id:student,marked_items:[],online_rounds:[]})
  expect((await savePaper({test_id:test,student_id:student,marked_items:[],online_rounds:[]})).error?.code).toBe('23505')
  const fail=()=>finishFailedQuiz(test,student,0,[{id:item.id,word:'a',meaning:'A',verdict:'wrong'}])
  await db.exec(`alter table course_vocab_retry_notice add constraint reject_test check(test_id<>'${test}')`)
  await expect(fail()).rejects.toThrow()
  await db.exec('alter table course_vocab_retry_notice drop constraint reject_test')
  expect(await fail()).toBe(true)
  await expect(fail()).rejects.toThrow()
})
it('preserves attempts through reassignment, hides corrected keys and realigns review',async()=>{
  const items=Array.from({length:12},()=>({answer:1} as CourseItem))
  expect(await addExam(classId,{week_id:weekId,title:'mock',items})).toEqual({error:null})
  const exam=(await db.query<{exam_id:string}>('select exam_id from course_exam_recipient')).rows[0].exam_id
  await db.exec(`insert into course_attempt(exam_id,student_id,answers,retry_rounds) values('${exam}','${student}','[1,1,1,1,1,1,1,1,1,1,1,1]','[{"remaining":[]}]');
    update course_exam set results_public=true; update class_student set joined_at='2090-01-01'`)
  await syncClassExams(classId,student)
  await db.exec("update class_student set joined_at='2020-01-01'")
  await correctKey(classId,weekId,exam,items,items.map((q,i)=>i?q:{...q,answer:2}))
  expect((await db.query('select results_public,retry_rounds from course_exam,course_attempt')).rows)
    .toMatchObject([{results_public:false,retry_rounds:[{remaining:[1]}]}])
})
it('retains QR identity, deduplicates scans, and aggregates guardian receipts',async()=>{
  await saveClassQr({classId,teacher,expected:null,token:'test',rotate:false,open:false,starts:null,ends:null})
  const a=await scanLesson('test',student)
  expect(a.status).toBe('present')
  expect((await scanLesson('test',student)).status).toBe('duplicate')
  await db.exec(`update student set mother_phone='01022222222',father_phone='01033333333';
    insert into course_contact_link values('${student}','mother','guardian','01022222222',null,'sms','2020-01-01')`)
  const contacts=await resolveRecipients(teacher,'attendance',a.id!,[student],false,0)
  expect(contacts).toEqual(expect.arrayContaining([expect.objectContaining({recipient_role:'mother',mobile:'01022222222'}),
    expect.objectContaining({recipient_role:'father',mobile:null,reason:'unregistered'})]))
  expect(await resolveRecipients(teacher,'attendance',a.id!,[student],false,1)).toEqual([])
  await db.exec(`update attendance set qr_notice='sending';
    insert into attendance_delivery(attendance_id,revision,recipient,state,message_id)
    values('${a.id}',0,'first','accepted','m'),('${a.id}',0,'second','failed','f')`)
  await finishAttendance(classId,a.id!,0,'failed')
  expect((await db.query('select qr_notice from attendance')).rows).toEqual([{qr_notice:'accepted'}])
  expect(await claimReceipts(teacher)).toMatchObject([{mid:'m',overdue:false}])
  await applyReceipts(teacher,[{mid:'m',state:'delivered'}])
  expect((await db.query('select qr_partial,qr_notice from attendance')).rows).toEqual([{qr_partial:true,qr_notice:'failed'}])
})
it('binds initial photo grades to the original OCR input',async()=>{
  const job=await startPhotoJob(id(11),weekId,[student])
  await db.exec("update exam_photo_job_item set photo_path='photo',ocr_results='[]'")
  const save=(path:string)=>savePhotoGrades(id(11),weekId,job,[{student_id:student,exam_photo_path:path}])
  await expect(save('stale')).rejects.toThrow()
  await save('photo')
  await expect(save('photo')).rejects.toThrow()
})
it('confirms a reviewed key once, revalidating evidence under the week lock',async()=>{
  const draft={id:id(60),status:'review',sources:[],answers:[{question_number:1,sub_label:null,
    question_style:'objective',correct_answer:3,correct_answer_text:null,evidence_verified:true}],base_questions:[]} as unknown as AnswerDraft
  await db.exec(`insert into week_answer_draft(id,teacher_id,week_id,status,sources,answers,base_questions)
    values('${draft.id}','${teacher}','${weekId}','review','[]','${JSON.stringify(draft.answers)}','[]')`)
  const actions=[{index:0,reviewed:true}]
  const answers=resolveAnswerReview(draft,actions).map(q=>({...q,concept_tag_id:null}))
  await expect(confirmAnswers(id(11),weekId,draft,actions,[{...answers[0],correct_answer:4}])).rejects.toThrow()
  expect(await confirmAnswers(id(11),weekId,draft,actions,answers)).toMatchObject({questions_parsed:1})
  expect(await confirmAnswers(id(11),weekId,draft,actions,answers)).toMatchObject({already_confirmed:true})
  expect((await db.query('select correct_answer from exam_question')).rows).toEqual([{correct_answer:3}])
})
it('keeps cross-owner rows and authentication secrets inaccessible to the app role',async()=>{
  await db.exec(`insert into week(id,class_id,week_number,start_date) values('${id(71)}','${id(22)}',1,current_date);
    insert into course_exam(week_id,title,items) values('${id(71)}','foreign','${JSON.stringify(Array(12).fill({answer:1}))}')`)
  await drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role edunote_app`)
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(11)})},true)`)
    expect((await tx.execute(sql`select id from course_exam where title='foreign'`)).rows).toEqual([])
    expect((await tx.execute(sql`select has_column_privilege('course_membership','invite_hash','select') allowed`)).rows).toEqual([{allowed:false}])
  })
})
it('checks homework revision, identity and registration time down to a microsecond',async()=>{
  const sheet=id(81),event=id(82)
  await db.exec(`insert into course_homework_sheet(id,week_id,student_id,submitted,completed,remaining)
    values('${sheet}','${weekId}','${student}',true,'{}','{a}');
    insert into course_homework_notice(id,sheet_id,revision,stage,items,notice_created_at)
    values('${event}','${sheet}',0,0,'{a}','2025-02-01 01:00:00.000001Z');
    update course_membership set notice_since='2025-02-01 01:00:00.000002Z'`)
  const check=()=>resolveRecipients(teacher,'homework',event,[student],false,0)
  expect(await check()).toMatchObject([{mobile:null,reason:'before_signup'}])
  await db.exec("update course_membership set notice_since='2025-02-01 01:00:00Z'")
  expect(await check()).toMatchObject([{mobile:'01012345678',reason:null}])
  await db.exec(`update week set start_date='2019-12-31' where id='${weekId}'`)
  expect(await check()).toMatchObject([{mobile:null,reason:'inactive'}])
  await db.exec(`update week set start_date=(now() at time zone 'Asia/Seoul')::date where id='${weekId}'`)
  await db.exec("update student set phone='01099998888'")
  expect(await check()).toMatchObject([{mobile:null,reason:'phone_changed'}])
  await db.exec('update course_homework_sheet set revision=1')
  expect(await check()).toEqual([])
})

it('rolls back signup, enrollment, session and scan on assignment failure, then retries the original draft',async()=>{
  const identity={draft:'a'.repeat(64),kakao:'481',phone:'01012341111',session:'b'.repeat(64)}
  const createDraft=()=>db.exec(`insert into course_class_qr_draft(token_hash,qr_token,name,school,mother_phone,expires_at)
    values('${identity.draft}','signup','신규','학교','01011119999',now()+interval '1 hour')`)
  const register=()=>registerAndScan(classId,'signup',identity)
  await db.exec(`insert into course_class_qr(class_id,token,registration_open,expires_at) values('${classId}','signup',true,'infinity')
    on conflict(class_id) do update set token='signup',registration_open=true;
    insert into week(id,class_id,week_number,start_date) values('${id(93)}','${classId}',9,current_date-5);
    insert into course_exam(id,week_id,title,items) values
    ('${id(94)}','${id(93)}','past','${JSON.stringify(Array(12).fill({answer:1}))}'),
    ('${id(95)}','${weekId}','today','${JSON.stringify(Array(12).fill({answer:1}))}');
    alter table course_exam_recipient add constraint reject_assignment check(exam_id<>'${id(95)}')`)
  await createDraft()
  await expect(register()).rejects.toThrow()
  expect((await db.query("select id from student where name='신규'")).rows).toEqual([])
  expect((await db.query("select 1 from course_session where kakao_id='481'")).rows).toEqual([])
  expect((await db.query('select 1 from course_class_qr_draft')).rows).toHaveLength(1)
  await db.exec('alter table course_exam_recipient drop constraint reject_assignment')
  await expect(registerAndScan(classId,'rotated',identity)).rejects.toThrow()
  expect((await db.query("select id from student where name='신규'")).rows).toEqual([])
  expect((await db.query("select 1 from course_exam_recipient where exam_id=$1",[id(95)])).rows).toHaveLength(0)
  const result=await register()
  expect(result).toMatchObject({status:'linked',attendance:{status:'present'}})
  if(!('student' in result))throw Error('missing student')
  const assigned=()=>db.query<{exam_id:string}>('select exam_id from course_exam_recipient where student_id=$1',[result.student])
  expect((await assigned()).rows.map(r=>r.exam_id)).toContain(id(95))
  expect((await assigned()).rows.map(r=>r.exam_id)).not.toContain(id(94))
  expect(await register()).toMatchObject({status:'expired'})
  await db.exec(`delete from course_exam_recipient where exam_id='${id(95)}' and student_id='${result.student}'`)
  identity.session='c'.repeat(64)
  await createDraft()
  expect(await register()).toMatchObject({status:'existing',attendance:{status:'duplicate'}})
  expect((await assigned()).rows.filter(r=>r.exam_id===id(95))).toHaveLength(1)
  expect((await db.query('select 1 from attendance where student_id=$1',[result.student])).rows).toHaveLength(1)
})

it('commits attempts, review rounds and forecast rows together, including after a rejected write',async()=>{
  const items=Array.from({length:12},()=>({answer:1,points:2,type:'독해'} as CourseItem))
  const exam=id(90),answers=Array(12).fill(2)
  await db.exec(`insert into course_exam(id,week_id,title,items) values('${exam}','${weekId}','retry','${JSON.stringify(items)}');
    insert into course_exam_recipient(exam_id,student_id) values('${exam}','${student}')`)
  const submission={classId,weekId,student,exam,items,answers}
  const reject=(n:number)=>db.exec(`alter table course_notice_hold add constraint reject_mock check(event_key<>'${exam}:${n}')`)
  const allow=()=>db.exec('alter table course_notice_hold drop constraint reject_mock')
  await reject(0)
  await expect(saveAttempt(submission)).rejects.toThrow()
  await allow()
  expect(await saveAttempt(submission)).toBe(true)
  expect(await saveAttempt(submission)).toBe(false)
  const review={rounds:[],round:{answers:[1],remaining:[2],submittedAt:new Date().toISOString()},practice:true}
  await reject(1)
  await expect(saveAttempt(submission,review)).rejects.toThrow()
  await allow()
  expect(await saveAttempt(submission,review)).toBe(true)
  expect(await saveAttempt(submission,review)).toBe(false)
  expect((await db.query("select 1 from course_notice_hold where event_key like $1",[exam+':%'])).rows).toHaveLength(2)
})
it('rolls back makeup and question confirmation when the forecast cannot be recorded',async()=>{
  const makeup={kind:'makeup' as const,notify:true,student,url:'https://example.invalid',title:'보강'}
  await db.exec(`insert into course_activity(id,week_id,student_id,kind,title,updated_at)
    values('${id(91)}','${weekId}','${student}','question','질문','2025-01-01Z');
    alter table course_notice_hold add constraint reject_activity check(kind not in ('makeup','answer'))`)
  const answer={kind:'question' as const,id:id(91),version:'2025-01-01T00:00:00Z',state:'confirmed' as const,note:'답변'}
  await expect(saveActivity(classId,weekId,makeup)).rejects.toThrow()
  await expect(saveActivity(classId,weekId,answer)).rejects.toThrow()
  expect((await db.query("select kind,state from course_activity")).rows).toEqual([{kind:'question',state:'open'}])
  await db.exec('alter table course_notice_hold drop constraint reject_activity')
  await saveActivity(classId,weekId,makeup)
  expect((await db.query("select 1 from lesson_notice_job where kind='makeup'")).rows).toHaveLength(1)
  const first=await saveActivity(classId,weekId,answer)
  expect(first?.student_id).toBe(student)
  const eligible=()=>resolveRecipients(teacher,'answer',answer.id,[student],true,0)
  expect(await eligible()).toEqual([])
  await db.exec("update course_notice_hold set answer_status='sending' where kind='answer'")
  expect(await eligible()).toMatchObject([{sid:student}])
  expect(await saveActivity(classId,weekId,{...answer,version:first!.version,note:'수정'})).toBeUndefined()
  expect(await eligible()).toEqual([])
  await expect(saveActivity(classId,weekId,answer)).rejects.toThrow()
  expect((await db.query("select 1 from course_notice_hold where kind in ('answer','makeup')")).rows).toHaveLength(2)
})

it('restricts the QR identity boundary and retires both legacy scan wrappers',async()=>{
  const auth='public.authenticate_student_qr(uuid,text,text,text,text,text)'
  expect((await db.query(`select rolname from pg_roles where rolname in ('anon','authenticated','service_role','edunote_app')
    and has_function_privilege(rolname,$1,'execute')`,[auth])).rows).toEqual([{rolname:'edunote_app'}])
  expect((await db.query(`select prosecdef,proconfig,proowner='edunote_app'::regrole as owned
    from pg_proc where oid=$1::regprocedure`,[auth])).rows).toEqual([{prosecdef:true,proconfig:['search_path=""'],owned:false}])
  for(const name of ['portal_direct_login','finish_course_class_qr']){
    expect((await db.query("select has_function_privilege('edunote_app',$1,'execute') allowed",
      ['public.'+name+'(text,text,text,text)'])).rows).toEqual([{allowed:false}])
  }
  expect((await db.query("select 1 from pg_proc where proname in ('login_and_scan_class_qr','finish_and_scan_course_class_qr')")).rows).toEqual([])
})

it('commits QR login and arrival together, rejects a foreign owner and does not repeat attendance',async()=>{
  const sid=id(120),session='d'.repeat(64)
  await db.exec(`insert into student(id,teacher_id,name,phone) values('${sid}','${teacher}','로그인','01010203040');
    insert into class_student(class_id,student_id,joined_at) values('${classId}','${sid}','2020-01-01');
    insert into course_class_qr(class_id,token,registration_open,expires_at) values('${classId}','login',false,'infinity')
      on conflict(class_id) do update set token='login',registration_open=false,starts=null,ends=null,expires_at='infinity';
    alter table attendance add constraint reject_login check(student_id<>'${sid}')`)
  const login=(phone:string|null,key=session)=>loginAndScan(classId,'login',{kakao:'782',phone,session:key})
  await expect(drizzle(db).transaction(async tx=>{
    await tx.execute(sql`set local role edunote_app`)
    await tx.execute(sql`select set_config('request.jwt.claims',${JSON.stringify({sub:id(12)})},true)`)
    await tx.execute(sql`select public.authenticate_student_qr(${classId},'login',null,'782',${session},null)`)
  })).rejects.toThrow()
  expect(await login(null)).toEqual({status:'consent'})
  await expect(login('01010203040')).rejects.toThrow()
  expect((await db.query("select 1 from course_session where kakao_id='782'")).rows).toHaveLength(0)
  expect((await db.query("select 1 from course_membership where kakao_id='782'")).rows).toHaveLength(0)
  await db.exec('alter table attendance drop constraint reject_login')
  expect(await login('01010203040')).toMatchObject({status:'linked',attendance:{status:'present'}})
  expect(await login(null,'e'.repeat(64))).toMatchObject({status:'linked',attendance:{status:'duplicate'}})
  expect((await db.query('select 1 from attendance where student_id=$1',[sid])).rows).toHaveLength(1)
})
