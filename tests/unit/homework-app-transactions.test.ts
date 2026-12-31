import {afterAll,beforeAll,beforeEach,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {PGlite} from '@electric-sql/pglite'
import {drizzle} from 'drizzle-orm/pglite'
import {sql} from 'drizzle-orm'
import type {TeacherTransaction} from '@/lib/db/transaction'
import {courseAction} from '@/app/course/actions'
import {assignHomework} from '@/lib/services/homework-save'

const id=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
const classId=id(21),weekId=id(31),student=id(41),tasks=['A','B','C']
const notify=vi.hoisted(()=>vi.fn())
vi.mock('server-only',()=>({}))
vi.mock('next/cache',()=>({revalidatePath:vi.fn()}))
vi.mock('next/server',async load=>({...await load<typeof import('next/server')>(),after:(work:()=>Promise<void>)=>work()}))
vi.mock('@/lib/course-retry-delivery',()=>({dispatchHomeworkNotice:notify}))
vi.mock('@/lib/course-access',()=>({
  staffClasses:async()=>({teacher:true,classes:[{id:classId}]}),activeClasses:async()=>[classId],
  enrollmentStarts:async()=>new Map([[classId,'2020-01-01']]),studentAccount:async()=>student,
}))
vi.mock('@/lib/supabase/service',()=>({createServiceClient:()=>({
  from:(name:string)=>({
    select(){return this},eq(){return this},
    single:async()=>({data:{teacher_id:id(1),auth_id:id(11)}}),
    maybeSingle:async()=>({data:name==='week'?{id:weekId,start_date:'2025-01-01',course_tasks:tasks}:null}),
  }),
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
  for(const file of ['tests/fixtures/transaction-schema','tests/fixtures/compound-transaction-schema',
    ...['20260929101449_server_transaction_role','20261019000002_expand_transaction_writes',
      '20261210085901_course_portal_records','20261211180000_course_homework_sheet',
      '20261217090000_course_week_tasks','20261230131000_homework_app_access'].map(f=>'supabase/migrations/'+f)])
    await db.exec(readFileSync(file+'.sql','utf8'))
  await db.exec(`create table course_notice_hold(class_id uuid,student_id uuid,kind text,event_key text,detail text,blocked_reason text,unique(class_id,student_id,kind,event_key)); grant select,insert,update on course_notice_hold to edunote_app;
    insert into week(id,class_id,week_number,start_date) values('${weekId}','${classId}',1,'2025-01-01');
    insert into week(id,class_id,week_number,start_date) values('${id(32)}','${id(22)}',1,'2025-01-01');
    insert into student(id,teacher_id,name) values('${student}','${id(1)}','synthetic');
    insert into class_student(class_id,student_id,joined_at) values('${classId}','${student}','2020-01-01')`)
})
afterAll(async()=>db.close())
beforeEach(async()=>{
  notify.mockClear()
  await db.exec('delete from course_homework_sheet; alter table course_homework_notice drop constraint if exists reject_notice')
  await assignHomework({classId,weekId},tasks)
})
async function save(done:string[],revision?:number,staff=false,missingRevision?:number,recheck=false){
  const f=new FormData()
  for(const [k,v] of Object.entries({classId,weekId,studentId:staff?student:'other',op:staff?'correctHomework':'studentHomework',
    taskVersion:JSON.stringify(tasks)})) f.set(k,v)
  if(revision!==undefined)f.set('revision',String(revision))
  if(missingRevision!==undefined)f.set('missingRevision',String(missingRevision))
  if(recheck)f.set('recheck','yes')
  for(const item of done)f.append('doneTask',item)
  return courseAction({ok:false,message:''},f)
}
const sheet=async()=>(await db.query('select student_id,completed,remaining,checks,revision from course_homework_sheet')).rows
const notices=async()=>(await db.query('select id,revision,stage,items,status from course_homework_notice order by revision')).rows
it.each(['csat','legacy'])('학생 본인만 최초 제출하고 중복 요청은 알림을 반복하지 않는다 (%s)',async mode=>{
  await db.query('update class set learning_mode=$1',[mode])
  expect((await save(['A'])).ok).toBe(true)
  expect((await save(['A'])).ok).toBe(false)
  expect(await sheet()).toEqual([{student_id:student,completed:['A'],remaining:['B','C'],revision:0,checks:0}])
  const events=await notices()
  expect(events).toMatchObject([{revision:0,stage:0,items:['B','C']}])
  expect(notify).toHaveBeenCalledExactlyOnceWith((events[0] as {id:string}).id,student)
  await expect(assignHomework({classId,weekId},['changed'])).rejects.toThrow()
  await db.exec('update course_homework_sheet set revision=2,submitted=false,completed=\'{}\',remaining=\'{}\'')
  expect((await save(tasks,undefined,false,1)).ok).toBe(false)
  expect((await save(tasks,undefined,false,2)).ok).toBe(true)
  expect(await sheet()).toMatchObject([{revision:3,remaining:[]}])
  expect(notify).toHaveBeenCalledTimes(1)
})
it('정정 후 미완료인 경우 두 번만 확인 알림을 기록하고 학생 추가 제출을 보존한다',async()=>{
  expect((await save(tasks)).ok).toBe(true)
  expect((await save(['A'],0,true)).ok).toBe(true)
  expect((await save(['B'],0,true)).ok).toBe(false)
  expect((await save(['B'],1)).ok).toBe(true)
  expect(await sheet()).toMatchObject([{completed:['A','B']}])
  expect((await save(['B'],2,true)).ok).toBe(true)
  expect((await save(['C'],3,true)).ok).toBe(true)
  expect((await save(['A','B'],4)).ok).toBe(true)
  expect(await sheet()).toMatchObject([{remaining:[]}])
  expect(await notices()).toMatchObject([{revision:1,stage:1,items:['B','C']},{revision:3,stage:2,items:['A','C']}])
  expect(notify).toHaveBeenCalledTimes(2)
})
it('rolls back the entire correction on notice failure and retries the same revision once',async()=>{
  expect((await save(['A'])).ok).toBe(true)
  await db.exec('alter table course_homework_notice add constraint reject_notice check(stage=0)')
  expect((await save([],0,true)).ok).toBe(false)
  expect(await sheet()).toMatchObject([{revision:0,checks:0,completed:['A']}])
  expect(await notices()).toMatchObject([{status:'pending'}])
  expect(notify).toHaveBeenCalledTimes(1)
  await db.exec('alter table course_homework_notice drop constraint reject_notice')
  expect((await save([],0,true)).ok).toBe(true)
  expect((await save([],0,true)).ok).toBe(false)
  expect((await save([],1,true,undefined,true)).ok).toBe(true)
  expect((await save([],2,true,undefined,true)).ok).toBe(false)
  expect(await notices()).toMatchObject([{stage:0,status:'superseded'},{stage:1,status:'superseded'},{stage:2,status:'pending'}])
  expect(notify).toHaveBeenCalledTimes(3)
})

it('denies writes outside the owner scope or after enrollment ends',async()=>{
  await expect(assignHomework({weekId:id(32),classId:id(22)},tasks)).rejects.toThrow()
  await db.exec('update class_student set left_at=now()')
  try{
    expect((await save([])).ok).toBe(false)
    expect(await sheet()).toEqual([])
    expect(notify).not.toHaveBeenCalled()
  }finally{await db.exec('update class_student set left_at=null')}
})

it('keeps the existing paper record and adds its question and confirmation together',async()=>{
  const {saveHomework}=await import('@/lib/services/homework-save')
  await assignHomework({classId,weekId},[])
  await db.query("insert into course_homework_sheet(week_id,student_id,submitted,remaining,completed) values($1,$2,true,'{A,B}','{C}')",[weekId,student])
  const form=new FormData()
  for(const [key,value] of Object.entries({revision:'0',submitted:'yes',completed:'B',question:'풀이 질문'}))form.set(key,value)
  const write=()=>saveHomework({classId,weekId,student,mode:'paper',form})
  const notice=await write()
  await expect(write()).rejects.toThrow()
  expect(await sheet()).toMatchObject([{completed:['C','B'],remaining:['A'],checks:1}])
  expect(await notices()).toMatchObject([{id:notice,stage:1,items:['A']}])
  expect((await db.query('select kind,title from course_activity')).rows).toEqual([{kind:'question',title:'풀이 질문'}])
})
