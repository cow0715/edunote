import { PGlite } from '@electric-sql/pglite'
import { readFile } from 'node:fs/promises'
import { expect,it } from 'vitest'

it('records questions once, keeps paper receipt separate and notifies only outstanding items',async()=>{
  const db=new PGlite()
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create table week(id uuid primary key default gen_random_uuid());
      create table student(id uuid primary key default gen_random_uuid());
      create table course_activity(week_id uuid,student_id uuid,kind text,title text);
      insert into week default values; insert into student default values;`)
    await db.exec(await readFile('supabase/migrations/20261211180000_course_homework_sheet.sql','utf8'))
    const save=(rev:number,done:string[],missing:string[],question='',submitted=true)=>db.query(
      'select save_homework_sheet((select id from week),(select id from student),$1,$2,$3,$4,$5)',
      [rev,submitted,done,missing,question])
    await save(-1,[],[], '',false)
    await save(0,['독해'],['단어','듣기'],'3번 풀이')
    await expect(save(0,[],[],'중복 질문')).rejects.toThrow()
    await save(1,['듣기'],[])
    await save(2,['단어'],[])
    expect((await db.query('select title from course_activity')).rows).toEqual([{title:'3번 풀이'}])
    expect((await db.query('select items from course_homework_notice order by revision')).rows)
      .toEqual([{items:['단어','듣기']},{items:['단어']}])
    expect((await db.query('select submitted,remaining from course_homework_sheet')).rows).toEqual([{submitted:true,remaining:[]}])
    const recheckWeek=(await db.query<{id:string}>('insert into week default values returning id')).rows[0].id
    const confirm=(revision:number)=>db.query(
      'select save_homework_sheet($1,(select id from student),$2,true,$3,$4,$5)',
      [recheckWeek,revision,[],revision===-1?['독해']:[],''])
    await confirm(-1)
    await expect(confirm(-1)).rejects.toThrow()
    await confirm(0)
    await expect(confirm(0)).rejects.toThrow()
    await confirm(1)
    await expect(confirm(2)).rejects.toThrow()
    expect((await db.query('select stage,items,status from course_homework_notice n join course_homework_sheet h on h.id=n.sheet_id where week_id=$1 order by stage',[recheckWeek])).rows)
      .toEqual([0,1,2].map(stage=>({stage,items:['독해'],status:stage===2?'pending':'superseded'})))
    await db.exec('alter table course_activity add column staff_note text, add column state text')
    await db.exec(await readFile('supabase/migrations/20261211190000_course_learning_log.sql','utf8'))
    const log={correct:'0',questions:[{number:'2',text:'②의 근거',answer:'둘째 문장'},{number:'5',text:'어휘 질문',answer:''}]}
    const week=(await db.query<{id:string}>('insert into week default values returning id')).rows[0].id
    await db.query("select save_course_learning_log($1,(select id from student),-1,true,'{}','{}','',$2)",[week,log])
    expect((await db.query('select learning_log from course_homework_sheet where week_id=$1',[week])).rows).toEqual([{learning_log:log}])
    expect((await db.query('select state,staff_note from course_activity where week_id=$1 order by title',[week])).rows)
      .toEqual([{state:'confirmed',staff_note:'둘째 문장'},{state:'open',staff_note:null}])
  } finally { await db.close() }
},60000)
