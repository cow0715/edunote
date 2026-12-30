import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const teacher = '00000000-0000-4000-8000-000000000001'
const group = '00000000-0000-4000-8000-000000000002'
const week = '00000000-0000-4000-8000-000000000003'
const token = 'q'.repeat(32)
const firstDraft = 'a'.repeat(64)
const migrations = [
  '20261210085900_course_identity.sql',
  '20261213180000_course_notice_center.sql',
  '20261213190000_course_contact_verification.sql',
  '20261221090000_portal_direct_login.sql',
  '20261224200000_course_class_qr_signup.sql',
  '20261225120000_course_class_qr_guardian_contacts.sql',
  '20261225160000_qr_sibling_review.sql',
]

describe('class QR registration persistence', () => {
  let db: PGlite

  beforeAll(async () => {
    db = new PGlite()
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create table teacher(id uuid primary key);
      create table "class"(id uuid primary key, teacher_id uuid not null, archived_at timestamptz, learning_mode text);
      create table week(id uuid primary key, class_id uuid not null, start_date date not null);
      create table student(id uuid primary key default gen_random_uuid(), teacher_id uuid, name text, phone text,
        share_token uuid default gen_random_uuid(), school text, mother_phone text, father_phone text);
      create table class_student(class_id uuid, student_id uuid, joined_at timestamptz, left_at timestamptz, unique(class_id,student_id));

    `)
    for (const file of migrations) {
      const body = readFileSync('supabase/migrations/' + file, 'utf8')
      await db.exec(file.includes('verification') ? body.split('create table public.course_contact_challenge')[0] : file.includes('notice_center') ? body.split('create function public.record_course_hold')[0] : body)
    }
    await db.exec('alter table course_membership add column kakao_phone text')
    await db.query('insert into teacher values($1)', [teacher])
    await db.query("insert into class values($1,$2,null,'csat')", [group,teacher])
    await db.query('insert into week values($1,$2,current_date-14)', [week,group])
    await db.query("select open_course_class_qr($1,$2,$3,$4,now()+interval '4 hours')", [teacher,group,week,token])
  }, 30_000)

  afterAll(async () => { await db?.close() })

  async function draft(key: string, name = '학생', phone = '01022223333') {
    await db.query("insert into course_class_qr_draft(token_hash,qr_token,name,school,guardian_phone,relation,expires_at) values($1,$2,$3,'테스트고',$4,'mother',now()+interval '20 minutes')", [key,token,name,phone])
  }

  async function finish(key: string, account = '100', phone = '01011112222', session = 'c'.repeat(64)) {
    return (await db.query<{ result: { status: string } }>('select finish_course_class_qr($1,$2,$3,$4) result',
      [key,account,phone,session])).rows[0].result
  }

  it('atomically creates the student, enrollment and session and consumes the draft', async () => {
    await draft(firstDraft)
    expect(await finish(firstDraft)).toMatchObject({ status: 'linked', class: group })
    expect(await finish(firstDraft)).toEqual({ status: 'expired' })
    const row = await db.query(`select s.name,s.school,s.phone,s.mother_phone,c.class_id,
      (c.joined_at at time zone 'Asia/Seoul')::date = w.start_date as starts_in_selected_week
      from student s join class_student c on c.student_id=s.id join week w on w.class_id=c.class_id`)
    expect(row.rows).toEqual([{ name:'학생', school:'테스트고', phone:'01011112222', mother_phone:'01022223333',
      class_id:group, starts_in_selected_week:true }])
  })

  it('rejects a different name, a conflicting guardian number, and a different Kakao identity', async () => {
    await draft('b'.repeat(64), '다른 이름')
    expect(await finish('b'.repeat(64),'100','01011112222','d'.repeat(64))).toEqual({ status:'mismatch' })
    await draft('d'.repeat(64), '학생', '01099998888')
    expect(await finish('d'.repeat(64),'100','01011112222','d'.repeat(64))).toEqual({ status:'guardian_mismatch' })
    expect((await db.query('select token_hash from course_session')).rows).toHaveLength(1)
    expect((await db.query('select mother_phone from student')).rows).toEqual([{ mother_phone:'01022223333' }])
    await draft('e'.repeat(64))
    expect(await finish('e'.repeat(64),'200')).toEqual({ status:'mismatch' })
  })

  it('accepts both guardian numbers in a single registration and writes the correct roles', async () => {
    await db.query(`insert into course_class_qr_draft(token_hash,qr_token,name,school,mother_phone,father_phone,expires_at)
      values($1,$2,'새 학생','테스트고','01066667777','01088889999',now()+interval '20 minutes')`, ['9'.repeat(64),token])
    expect(await finish('9'.repeat(64),'400','01044445555','0'.repeat(64))).toMatchObject({ status:'linked', class:group })
    expect((await db.query("select mother_phone,father_phone from student where name='새 학생'")).rows)
      .toEqual([{ mother_phone:'01066667777', father_phone:'01088889999' }])
  })

  it('keeps siblings private until teacher approval, then exposes both reports to one account', async () => {
    const children = async (id:string) => (await db.query<{name:string, report_token:string}>('select * from portal_guardian_children($1)',[id])).rows
    const login = async(id:string, phone:string|null, key:string) =>
      expect((await db.query("select portal_direct_login('parent',$1,$2,$3) result",[id,key.repeat(64),phone])).rows).toEqual([{result:'linked'}])
    await login('900','01066667777','a')
    await db.query(`insert into course_class_qr_draft(token_hash,qr_token,name,school,mother_phone,father_phone,expires_at)
      values($1,$2,'동생','테스트고','01066667777','01088889999',now()+interval '20 minutes')`, ['7'.repeat(64),token])
    expect(await finish('7'.repeat(64),'300','01044445556','8'.repeat(64))).toMatchObject({status:'linked'})
    await login('900','01066667777','b')
    expect((await children('900')).map(x=>x.name)).toEqual(['새 학생'])
    const review=async(owner:string,role:string,allow=true)=>(await db.query('select review_qr_family($1,id,$3) result from course_family_review where relation=$2',[owner,role,allow])).rows
    expect(await review(group,'mother')).toEqual([{result:false}])
    expect(await review(teacher,'mother')).toEqual([{result:true}])
    expect(await review(teacher,'mother')).toEqual([])
    await login('900',null,'c')
    expect(await review(teacher,'father')).toEqual([{result:true}])
    await login('901','01088889999','d')
    for(const id of ['900','901']){
      const rows=await children(id)
      expect(rows.map(x=>x.name).sort()).toEqual(['동생','새 학생'])
      expect(new Set(rows.map(x=>x.report_token)).size).toBe(2)
    }
    expect(await children('902')).toEqual([])
    await db.exec("update student set mother_phone=null where name='동생'")
    expect(await children('900')).toHaveLength(1)
    expect(await children('901')).toHaveLength(2)
    await draft('6'.repeat(64),'오입력','01066667777')
    expect(await finish('6'.repeat(64),'301','01044445557','6'.repeat(64))).toMatchObject({status:'linked'})
    expect(await review(teacher,'mother',false)).toEqual([{result:true}])
    expect(await children('900')).toHaveLength(1)
  })

  it('rejects using the student number as the guardian number and invalidates old QR drafts on rotation', async () => {
    await draft('f'.repeat(64), '학생','01011112222')
    expect(await finish('f'.repeat(64))).toEqual({ status:'guardian' })
    await db.query("select open_course_class_qr($1,$2,$3,$4,now()+interval '4 hours')", [teacher,group,week,'r'.repeat(32)])
    expect(await finish('f'.repeat(64))).toEqual({ status:'expired' })
    expect((await db.query('select id from student')).rows).toHaveLength(4)
  })
  it('keeps one fixed QR across settings, rejects stale and off-day scans, protects teacher decisions and queues one arrival',async()=>{
    await db.exec(`create table attendance(id uuid primary key default gen_random_uuid(),class_id uuid,student_id uuid,date date,status text,note text,unique(class_id,student_id,date));`)
    await db.exec(readFileSync('supabase/migrations/20261227190000_fixed_class_attendance.sql','utf8'))
    await db.exec(readFileSync('supabase/migrations/20261227200000_manual_attendance_notice.sql','utf8'))
    await db.exec(readFileSync('supabase/migrations/20261227210000_attendance_receipts.sql','utf8'))
    const code='x'.repeat(32)
    const save=async(value:string,allow:boolean,rotate=false)=>(await db.query<{token:string}>('select save_fixed_qr($1,$2,$3,$4,$5,null,null) token',[teacher,group,allow?week:null,value,rotate])).rows[0].token
    expect(await save(code,true)).toBe(code)
    expect(await save('z'.repeat(32),false)).toBe(code)
    const student=(await db.query<{id:string}>("select id from student where phone='01011112222'")).rows[0].id
    const scan=async(qr=code,id=student)=>(await db.query<{r:{id:string;status:string}}>('select scan_class_attendance($1,$2) r',[qr,id])).rows[0].r
    expect((await scan(token)).status).toBe('closed')
    expect((await scan(code,teacher)).status).toBe('other')
    expect((await scan()).status).toBe('holiday')
    const day="(now() at time zone 'Asia/Seoul')::date"
    await db.exec('update week set start_date='+day)
    const edit=async(status:string,notify=true)=>(await db.query<{r:unknown[]}>('select edit_class_attendance($1,'+day+',$2) r',[group,JSON.stringify([{student_id:student,status,notify}])])).rows[0].r
    await edit('absent')
    expect((await scan()).status).toBe('review')
    expect((await db.query('select status,qr_review from attendance')).rows).toEqual([{status:'absent',qr_review:true}])
    expect(await edit('late')).toMatchObject([{revision:0}])
    expect((await scan()).status).toBe('duplicate')
    await db.exec("insert into attendance_delivery(attendance_id,revision,recipient,state) select id,0,'hash','accepted' from attendance; update attendance set qr_notice='accepted'")
    expect(await edit('absent')).toMatchObject([{previous:'late',revision:1}])
    expect((await scan()).status).toBe('review')
    expect(await edit('present',false)).toEqual([])
    await db.exec('delete from attendance')
    expect((await Promise.all([scan(),scan()])).map(r=>r.status)).toEqual(['present','duplicate'])
    expect((await db.query('select status,qr_notice from attendance')).rows).toEqual([{status:'present',qr_notice:'pending'}])
    await db.exec('delete from attendance')
    const manual=async(status:string,time='00:00',date=day)=>(await db.query<{r:unknown[]}>('select edit_class_attendance($1,'+date+',$2) r',
      [group,JSON.stringify([{student_id:student,status,notify:true,arrivalTime:time}])])).rows[0].r
    await expect(manual('absent')).rejects.toThrow('invalid manual arrival')
    await expect(manual('present','25:01')).rejects.toThrow('invalid manual arrival')
    await expect(manual('present','00:00',day+'-1')).rejects.toThrow('invalid manual arrival')
    expect(await manual('present')).toMatchObject([{revision:0}])
    expect(await manual('present')).toEqual([])
    expect((await scan()).status).toBe('duplicate')
    expect((await db.query("select manual_arrival,to_char(scanned_at at time zone 'Asia/Seoul','HH24:MI') as arrival,qr_notice from attendance")).rows)
      .toEqual([{manual_arrival:true,arrival:'00:00',qr_notice:'pending'}])
    await db.exec("insert into attendance_delivery(attendance_id,revision,recipient,state) select id,0,'hash','accepted' from attendance; update attendance set qr_notice='accepted'")
    expect(await edit('absent')).toMatchObject([{previous:'present',revision:1}])
    await db.exec('delete from attendance')
    expect(await edit('absent',false)).toEqual([])
    expect(await manual('late')).toMatchObject([{revision:0}])
    expect((await scan()).status).toBe('duplicate')
    await db.exec(`insert into attendance_delivery(attendance_id,revision,recipient,state,message_id)
      select id,0,recipient,'accepted',recipient from attendance cross join (values ('a'),('b')) t(recipient);
      update attendance set qr_notice='accepted'`)
    expect((await db.query('select mid from claim_attendance_receipts()')).rows).toHaveLength(2)
    expect((await db.query('select mid from claim_attendance_receipts()')).rows).toHaveLength(0)
    const apply=async(mid:string,state:string)=>db.query('select apply_attendance_receipts($1)',[JSON.stringify([{mid,state}])])
    const summary=async()=>(await db.query('select qr_notice,qr_partial from attendance')).rows[0]
    await apply('a','delivered')
    expect(await summary()).toMatchObject({qr_notice:'accepted'})
    await apply('b','failed')
    expect(await summary()).toEqual({qr_notice:'failed',qr_partial:true})
    await db.exec("update attendance_delivery set message_id='c',state='accepted',next_check=now() where recipient='b';update attendance set qr_notice='accepted'")
    await apply('b','failed')
    expect(await summary()).toMatchObject({qr_notice:'accepted'})
    await apply('c','delivered')
    expect(await summary()).toEqual({qr_notice:'delivered',qr_partial:false})
    await save('z'.repeat(32),true,true)
    expect((await scan()).status).toBe('closed')
  })

  it('preserves a live temporary print and drafts, rechecks the KST schedule and keeps attendance independent',async()=>{
    const day="(now() at time zone 'Asia/Seoul')::date"
    const student=(await db.query<{id:string}>("select id from student where phone='01011112222'")).rows[0].id
    await db.query("select open_course_class_qr($1,$2,$3,$4,now()+interval '4 hours')",[teacher,group,week,token])
    await draft(firstDraft,'신규','01077778888')
    await db.exec(`
      create table clinic_slot(id uuid,teacher_id uuid,class_id uuid,weekday text,starts_at time,ends_at time,is_active boolean,use_common boolean);
      create table clinic_enrollment(teacher_id uuid,student_id uuid,clinic_slot_id uuid,start_date date,end_date date);
      create table clinic_attendance(teacher_id uuid,student_id uuid,clinic_slot_id uuid,date date,status text,scanned_at timestamptz,qr_review boolean,unique(teacher_id,student_id,date,clinic_slot_id));
      delete from attendance;
    `)
    await db.exec(readFileSync('supabase/migrations/20261229000002_preserve_class_qr.sql','utf8'))
    const save=async(open:boolean,rotate=false,expected=token)=>(await db.query<{t:string}>(
      "select save_fixed_qr($1,$2,$3,$4,$5,$6,null,null) t",[teacher,group,expected,rotate?'j'.repeat(32):null,rotate,open])).rows[0].t
    const scan=async()=>(await db.query<{r:{status:string}}>('select scan_lesson_attendance($1,$2) r',[token,student])).rows[0].r.status
    expect((await db.query("select token,registration_open,expires_at<'infinity' as temporary from course_class_qr")).rows)
      .toEqual([{token,registration_open:true,temporary:true}])
    expect(await scan()).toBe('present')
    expect(await save(false)).toBe(token)
    expect(await scan()).toBe('duplicate')
    const register=()=>finish(firstDraft,'700','01033334444','5'.repeat(64))
    expect(await register()).toEqual({status:'closed'})
    expect(await save(true)).toBe(token)
    await db.exec('update week set start_date='+day+'-7')
    expect(await register()).toEqual({status:'unscheduled'})
    await db.exec('delete from week')
    expect(await register()).toEqual({status:'unscheduled'})
    expect((await db.query("select id from student where name='신규'")).rows).toHaveLength(0)
    const schedule=async(offset:number)=>(await db.query<{d:string}>('insert into week values(gen_random_uuid(),$1,'+day+'+$2::int) returning start_date::text d',[group,offset])).rows[0].d
    await schedule(-2)
    await schedule(7)
    const next=await schedule(3)
    expect(await register()).toMatchObject({status:'linked',start_date:next})
    expect((await db.query(`select w.start_date::text as d from class_student cs join student s on cs.student_id=s.id
      join week w on w.class_id=cs.class_id where s.name='신규' and cs.joined_at<=now()
      and w.start_date>=(cs.joined_at at time zone 'Asia/Seoul')::date order by w.start_date limit 1`)).rows).toEqual([{d:next}])
    const today=await schedule(0)
    await draft(firstDraft,'오늘','01077779999')
    expect(await finish(firstDraft,'701','01033335555','4'.repeat(64))).toMatchObject({status:'linked',start_date:today})
    const roster=async()=>(await db.query('select * from class_student order by student_id')).rows
    const before=await roster()
    await draft(firstDraft)
    expect(await finish(firstDraft,'100','01011112222','3'.repeat(64))).toMatchObject({status:'existing'})
    expect(await roster()).toEqual(before)
    await draft(firstDraft)
    await expect(save(true,false,'stale')).rejects.toThrow('QR changed')
    expect(await save(false,true)).toBe('j'.repeat(32))
    expect(await scan()).toBe('closed')
    expect(await finish(firstDraft)).toEqual({status:'expired'})
    expect((await db.query('select registration_open from course_class_qr')).rows).toEqual([{registration_open:true}])
    expect(await roster()).toEqual(before)
  })
  it('links an existing roster student and scans a closed class without new signup or changed enrollment',async()=>{
    const qr='j'.repeat(32)
    const sid=(await db.query<{id:string}>("insert into student(teacher_id,name,phone) values($1,'미연결','01060001234') returning id",[teacher])).rows[0].id
    await db.query("insert into class_student values($1,$2,now()-interval '5 days',null)",[group,sid])
    await db.query("select save_fixed_qr($1,$2,$3,null,false,false,null,null)",[teacher,group,qr])
    const login=async(phone:string|null)=>(await db.query("select portal_direct_login('student','987654',$1,$2) as status",['2'.repeat(64),phone])).rows[0]
    const roster=async()=>(await db.query('select * from class_student order by student_id')).rows
    const before=await roster()
    expect(await login(null)).toEqual({status:'consent'})
    expect(await login('01099990000')).toEqual({status:'mismatch'})
    expect(await login('01060001234')).toEqual({status:'linked'})
    const scan=async()=>(await db.query("select scan_lesson_attendance($1,$2)->>'status' as status",[qr,sid])).rows[0]
    expect(await scan()).toEqual({status:'present'})
    expect(await scan()).toEqual({status:'duplicate'})
    expect(await roster()).toEqual(before)
    expect((await db.query('select school,mother_phone from student where id=$1',[sid])).rows).toEqual([{school:null,mother_phone:null}])
  })

  const currentQr='j'.repeat(32)
  async function application(n:number){
    const key='aa'+String(n).repeat(62)
    await db.query("insert into course_class_qr_draft(token_hash,qr_token,name,school,mother_phone,expires_at) values($1,$2,'학생중간','학교',$3,now()+interval '20 minutes')",[key,currentQr,'0109000000'+n])
    return async(account='9999'+n)=>(await db.query<{r:{student:string;status:string;attendance:{status:string}}}>(
      'select finish_and_scan_course_class_qr($1,$2,$3,$4) r',[key,account,'0108000000'+n,'bb'+String(n).repeat(62)])).rows[0].r
  }

  it('links an unlinked roster student through the signup form even after closure, preserving blank contacts and dates',async()=>{
    await db.exec(readFileSync('supabase/migrations/20261230120000_class_qr_signup_arrival.sql','utf8'))
    const id=(await db.query<{id:string}>("insert into student(teacher_id,name,phone) values($1,'학생중간','01080000006') returning id",[teacher])).rows[0].id
    await db.query("insert into class_student values($1,$2,now()-interval '5 days',null)",[group,id])
    const before=async()=>(await db.query('select joined_at,school,mother_phone,father_phone from class_student join student on student.id=student_id where student_id=$1',[id])).rows
    const roster=await before()
    const apply=await application(6)
    expect(await apply()).toMatchObject({status:'existing',student:id,attendance:{status:'present'}})
    expect(await before()).toEqual(roster)
    expect(await apply()).toEqual({status:'expired'})
    expect((await db.query("select kakao_id from course_membership where student_id=$1",[id])).rows).toEqual([{kakao_id:'99996'}])
    const other=await application(6)
    expect(await other('111111')).toEqual({status:'mismatch'})
    expect(await before()).toEqual(roster)
  })

  it('rolls back signup on arrival failure, then commits exactly one arrival without a browser scan',async()=>{
    const apply=await application(7)
    expect(await apply()).toEqual({status:'closed'})
    await db.query('select save_fixed_qr($1,$2,$3,null,false,true,null,null)',[teacher,group,currentQr])
    await db.exec("alter table attendance add constraint fail_scan check(status <> 'present') not valid")
    await expect(apply()).rejects.toThrow(/fail_scan/)
    expect((await db.query("select id from student where phone='01080000007'")).rows).toEqual([])
    await db.exec('alter table attendance drop constraint fail_scan')
    const result=await apply()
    expect(result).toMatchObject({status:'linked',attendance:{status:'present'}})
    expect((await db.query("select scan_lesson_attendance($1,$2)->>'status' as status",[currentQr,result.student])).rows).toEqual([{status:'duplicate'}])
    expect((await db.query('select qr_notice from attendance where student_id=$1',[result.student])).rows).toEqual([{qr_notice:'pending'}])
  })

  it('ignores submitted family fields on an open class and keeps an already recorded arrival',async()=>{
    const id=(await db.query<{id:string}>("insert into student(teacher_id,name,phone,mother_phone) values($1,'학생중간','01080000009','01050009999') returning id",[teacher])).rows[0].id
    await db.query("insert into class_student values($1,$2,now()-interval '3 days',null)",[group,id])
    await db.query('select scan_lesson_attendance($1,$2)',[currentQr,id])
    const apply=await application(9)
    expect(await apply()).toMatchObject({status:'existing',attendance:{status:'duplicate'}})
    expect((await db.query('select school,mother_phone from student where id=$1',[id])).rows).toEqual([{school:null,mother_phone:'01050009999'}])
  })

  it('atomically links the roster and scans a closed class without any client request',async()=>{
    await db.exec(readFileSync('supabase/migrations/20261230130000_class_qr_login_arrival.sql','utf8'))
    const sid=(await db.query<{id:string}>("insert into student(teacher_id,name,phone) values($1,'직접연결','01060112233') returning id",[teacher])).rows[0].id
    await db.query("insert into class_student values($1,$2,now()-interval '3 days',null)",[group,sid])
    const open=(yes:boolean)=>db.query('select save_fixed_qr($1,$2,$3,null,false,$4,null,null)',[teacher,group,currentQr,yes])
    await open(false)
    const login=async(phone:string|null,key='aa',qr=currentQr)=>(await db.query<{r:unknown}>(
      "select login_and_scan_class_qr($1,'410070',$2,$3) r",[qr,key+'e'.repeat(62),phone])).rows[0].r
    expect(await login(null)).toEqual({status:'consent'})
    expect(await login('01099990000')).toEqual({status:'mismatch'})
    await expect(login('01060112233','aa',token)).rejects.toThrow('QR expired')
    await db.exec("alter table attendance add constraint fail_direct check(status <> 'present') not valid")
    await expect(login('01060112233')).rejects.toThrow(/fail_direct/)
    expect((await db.query("select * from course_session where kakao_id='410070'")).rows).toEqual([])
    expect((await db.query("select * from course_membership where student_id=$1",[sid])).rows).toEqual([])
    await db.exec('alter table attendance drop constraint fail_direct')
    expect(await login('01060112233')).toMatchObject({status:'linked',attendance:{status:'present'}})
    expect(await login(null,'ab')).toMatchObject({status:'linked',attendance:{status:'duplicate'}})
    expect((await db.query('select qr_notice from attendance where student_id=$1',[sid])).rows).toEqual([{qr_notice:'pending'}])
    await open(true)
  })

  it('registers between lessons without creating attendance',async()=>{
    await db.exec("delete from week where start_date=(now() at time zone 'Asia/Seoul')::date")
    const apply=await application(8)
    const result=await apply()
    expect(result).toMatchObject({status:'linked',attendance:{status:'holiday'}})
    expect((await db.query('select id from attendance where student_id=$1',[result.student])).rows).toEqual([])
  })
})
