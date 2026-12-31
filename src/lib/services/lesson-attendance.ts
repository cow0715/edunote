import 'server-only'
import {sql} from 'drizzle-orm'
import {SaveError} from '@/lib/db/errors'
import {lockClass,withTeacherTransaction,type TeacherTransaction} from '@/lib/db/transaction'
import {courseTransaction,recordHold,rows} from './course-transaction'

type Edit={student_id:string;status:string;note?:string|null;expected?:string;arrivalTime?:string;notify?:boolean;retry?:boolean}
type Event={id:string;revision:number;previous?:string}
type Attendance={id:string;status:string;scanned_at:Date|null;qr_notice:string|null;qr_review:boolean;qr_claimed_at:Date|null;qr_revision:number;qr_previous:string}
const conflict=()=>new SaveError('출결이 변경되었습니다. 새로고침 후 확인해 주세요.',409)
async function clock(ctx:TeacherTransaction){
  const [time]=await rows<{now:Date;day:string}>(ctx,sql`select now() as now,(now() at time zone 'Asia/Seoul')::date::text as day`)
  return time
}
export function editAttendance(group:string,date:string,input:Edit[],user?:string){
  async function save(ctx:TeacherTransaction){
    const c=await lockClass(ctx,group)
    const {day,now}=await clock(ctx)
    const events:Event[]=[]
    if(!/^\d{4}-\d\d-\d\d$/.test(date)||new Set(input.map(r=>r.student_id)).size!==input.length)throw conflict()
    for(const r of [...input].sort((a,b)=>a.student_id.localeCompare(b.student_id))){
      const sid=r.student_id
      const [member]=await rows<{joined_at:Date;left_at:Date|null}>(ctx,sql`select joined_at,left_at from public.class_student
        where class_id=${group} and student_id=${sid} for share`)
      if(!member||!['present','late','absent'].includes(r.status))throw conflict()
      const [a]=await rows<Attendance>(ctx,sql`select * from public.attendance where class_id=${group}
        and student_id=${sid} and date=${date} for update`)
      if(a&&r.expected!==undefined&&a.status!==r.expected)throw conflict()
      if(r.arrivalTime!==undefined){
        const arrival=new Date(date+'T'+r.arrivalTime+':00+09:00')
        if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(r.arrivalTime)||date!==day||arrival>now||r.notify!==true||
          r.status==='absent'||c.archived_at||member.left_at||member.joined_at>now||
          !(await rows(ctx,sql`select id from public.week where class_id=${group} and start_date=${date}`)).length)throw conflict()
        if(a?.scanned_at){
          if(a.status!==r.status)throw conflict()
          continue
        }
        const [saved]=await rows<{id:string}>(ctx,sql`insert into public.attendance(class_id,student_id,date,status,note,scanned_at,manual_arrival,qr_notice)
          values(${group},${sid},${date},${r.status},${r.note??null},${arrival.toISOString()},true,'pending')
          on conflict(class_id,student_id,date) do update set status=excluded.status,scanned_at=excluded.scanned_at,manual_arrival=true,
          qr_notice='pending',qr_revision=0,qr_review=false,qr_partial=false where attendance.scanned_at is null returning id`)
        if(!saved)throw conflict()
        events.push({id:saved.id,revision:0})
        continue
      }
      if(!a){
        const [saved]=await rows<{id:string}>(ctx,sql`insert into public.attendance(class_id,student_id,date,status,note)
          values(${group},${sid},${date},${r.status},${r.note??null}) returning id`)
        if(r.status==='absent')await recordHold(ctx,group,sid,'absent',saved.id,date)
        continue
      }
      if(a.status===r.status&&!a.qr_review){
        if(r.retry===true&&['failed','no_phone'].includes(a.qr_notice??'')&&date===day){
          await ctx.tx.execute(sql`update public.attendance set qr_notice='pending',qr_partial=false where id=${a.id}`)
          events.push({id:a.id,revision:a.qr_revision,previous:a.qr_previous})
        }
        continue
      }
      if(a.qr_notice==='sending'){
        if(a.qr_claimed_at&&now.getTime()-a.qr_claimed_at.getTime()<120000)throw conflict()
        a.qr_notice='unknown'
      }
      const send=r.notify===true&&!!a.scanned_at&&(a.qr_review&&r.status!=='absent'||a.status!==r.status&&
        !!(await rows(ctx,sql`select 1 from public.attendance_delivery where attendance_id=${a.id}
          and state in ('accepted','delivered','unknown') limit 1`)).length)
      const revision=a.qr_review?0:a.qr_revision+1
      const notice=send?'pending':['pending','failed','no_phone'].includes(a.qr_notice??'')?'skipped':a.qr_notice
      await ctx.tx.execute(sql`update public.attendance set status=${r.status},qr_review=false,qr_revision=${revision},
        qr_previous=${a.status},qr_notice=${notice},qr_partial=false where id=${a.id}`)
      if(r.status==='absent')await recordHold(ctx,group,sid,'absent',a.id,date)
      if(send)events.push({id:a.id,revision,previous:a.status})
    }
    return events
  }
  return user?withTeacherTransaction(user,save):courseTransaction({classId:group},save)
}

type Choice={id:string;time:string;label:string}
type Scan={status:string;choices?:Choice[];kind?:string;time?:string;id?:string}
type Window={id:string;starts:string|null;ends:string|null}
export function scanLesson(token:string,student:string,target?:string):Promise<Scan>{
  return courseTransaction({student},ctx=>scanInTransaction(ctx,token,student,target))
}

export async function scanInTransaction(ctx:TeacherTransaction,token:string,student:string,target?:string):Promise<Scan>{
  const {day,now}=await clock(ctx)
  const [qr]=await rows<Window>(ctx,sql`select c.id,q.starts::text,q.ends::text from public.course_class_qr q
    join public.class c on c.id=q.class_id where q.token=${token} and q.expires_at>now()
    and c.archived_at is null and c.learning_mode='csat' for update of c`)
  if(!qr)return {status:'closed'}
  const enrolled=await rows(ctx,sql`select id from public.class_student where class_id=${qr.id} and student_id=${student}
    and left_at is null and joined_at<=now() for share`)
  if(!enrolled.length)return {status:'other'}
  const regular=await rows(ctx,sql`select id from public.week where class_id=${qr.id} and start_date=${day} for share`)
  const weekday=['sun','mon','tue','wed','thu','fri','sat'][new Date(day).getUTCDay()]
  const slots=await rows<Window>(ctx,sql`select s.id,s.starts_at::text starts,s.ends_at::text ends from public.clinic_slot s
    join public.clinic_enrollment e on e.clinic_slot_id=s.id and e.teacher_id=s.teacher_id where s.teacher_id=${ctx.teacherId}
    and s.weekday=${weekday} and s.is_active and not s.use_common and e.student_id=${student} and e.start_date<=${day}
    and (e.end_date is null or e.end_date>${day}) and s.class_id=${qr.id} order by s.starts_at,s.id for share of s,e`)
  const windows=regular.length?[{...qr,id:'regular'},...slots]:slots
  const stamp=(t:string)=>Date.parse(day+'T'+t+'+09:00')
  const choices=windows.filter((v,i)=>windows.findIndex(w=>w.id===v.id)===i&&
    (!v.starts||v.ends&&now.getTime()>=stamp(v.starts)-3600000&&now.getTime()<=stamp(v.ends)+1800000))
    .map(v=>({id:v.id,label:v.id==='regular'?'정규수업':'클리닉',time:v.starts&&v.ends?v.starts.slice(0,5)+'–'+v.ends.slice(0,5):''}))
  if(target&&!choices.some(v=>v.id===target))return {status:'changed'}
  if(!choices.length)return {status:windows.length?'outside':'holiday'}
  if(!target&&choices.length>1)return {status:'choose',choices}
  const slot=target??choices[0].id
  const clinic=slot!=='regular'
  const status=qr.starts&&now.getTime()>stamp(qr.starts)?'late':'present'
  const result=await rows<Attendance>(ctx,clinic?sql`
    insert into public.clinic_attendance as old(teacher_id,student_id,clinic_slot_id,date,status,scanned_at)
    values(${ctx.teacherId},${student},${slot},${day},'present',now())
    on conflict(teacher_id,student_id,date,clinic_slot_id) do update set scanned_at=now(),qr_review=old.status='absent'
    where old.scanned_at is null returning *`:sql`
    insert into public.attendance as old(class_id,student_id,date,status,scanned_at,qr_notice)
    values(${qr.id},${student},${day},${status},now(),'pending')
    on conflict(class_id,student_id,date) do update set scanned_at=now(),qr_revision=0,qr_review=old.status='absent',
    qr_notice=case when old.status<>'absent' then 'pending' end,qr_partial=false where old.scanned_at is null returning *`)
  const a=result[0]??(await rows<Attendance>(ctx,clinic?sql`select * from public.clinic_attendance where teacher_id=${ctx.teacherId}
    and student_id=${student} and date=${day} and clinic_slot_id=${slot}`:sql`select * from public.attendance
    where class_id=${qr.id} and student_id=${student} and date=${day}`))[0]
  return {...(clinic?{kind:'clinic'}:{id:a.id}),status:a.status==='absent'?'review':!result.length?'duplicate':clinic?'present':a.status,
    time:a.scanned_at?.toLocaleTimeString('sv-SE',{timeZone:'Asia/Seoul'}).slice(0,5)}
}

type QrEdit={teacher:string;classId:string;expected:string|null;token:string|null;rotate:boolean;open:boolean;starts:string|null;ends:string|null}
export function saveClassQr(edit:QrEdit){
  const {classId,expected,token,rotate}=edit
  return courseTransaction({teacher:edit.teacher},async ctx=>{
    const c=await lockClass(ctx,classId)
    if(c.archived_at||c.learning_mode!=='csat')throw conflict()
    const [current]=await rows<{token:string;registration_open:boolean;starts:string|null;ends:string|null}>(ctx,sql`
      select token,registration_open,starts::text,ends::text from public.course_class_qr
      where class_id=${classId} and expires_at>now() for update`)
    if((current?.token??null)!==expected||rotate&&!current)throw conflict()
    if(current&&!rotate){
      await ctx.tx.execute(sql`update public.course_class_qr set registration_open=${edit.open},starts=${edit.starts},
        ends=${edit.ends},expires_at='infinity' where class_id=${classId}`)
      return
    }
    if(!token)throw conflict()
    await ctx.tx.execute(sql`delete from public.course_class_qr where class_id=${classId}`)
    await ctx.tx.execute(sql`insert into public.course_class_qr(class_id,token,expires_at,registration_open,starts,ends)
      values(${classId},${token},'infinity',${current?current.registration_open:edit.open},
        ${current?current.starts:edit.starts},${current?current.ends:edit.ends})`)
  })
}
