import 'server-only'
import {sql} from 'drizzle-orm'
import {koreanKakaoMobile} from '@/lib/course-kakao-phone'
import {courseTransaction,rows,recordHold} from './course-transaction'

type Kind='answer'|'attendance'|'homework'|'vocab'
type Role='student'|'mother'|'father'
type Candidate={
  sid:string;class_id:string;target:Role;lesson:string|null;joined_day:string|null;stage:number;archived_at:Date|null;end_date:string|null
  happened:string|null;joined_at:string|null;phone:string|null;student_mobile:string|null
  member_id:string|null;member_phone:string|null;member_since:string|null
  link_id:string|null;link_since:string|null;roster_phone:string|null;kakao_phone:string|null;method:string|null
}

export function eligibility(r:Candidate,now:Date,instant:string){
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(now)
  const student=r.target==='student'
  const phone=koreanKakaoMobile(r.phone)
  if(r.archived_at||r.end_date&&r.end_date<day||!r.joined_at||r.joined_at>instant||r.happened&&r.joined_at>r.happened)return 'inactive'
  if(student&&(!r.lesson||!r.joined_day||r.joined_day>r.lesson))return 'inactive'
  if(!phone||!student&&phone===koreanKakaoMobile(r.student_mobile))return 'no_phone'
  if(!(student?r.member_id:r.link_id))return 'unregistered'
  if(!r.happened||r.happened>instant)return 'before_signup'
  if(student){
    if(!r.member_since)return 'phone_changed'
    if(r.member_since>r.happened)return 'before_signup'
    if(r.member_phone===phone)return null
    if(r.link_id!==r.member_id)return 'phone_changed'
  }
  if(r.roster_phone!==phone||r.method!=='sms'&&r.kakao_phone!==phone)return 'phone_changed'
  if(!r.link_since||r.link_since>r.happened)return 'before_signup'
  return null
}

export function resolveRecipients(teacher:string,kind:Kind,event:string,students:string[],record:boolean,revision:number){
  const ids=sql.param([...new Set(students)])
  const source={
    attendance:sql`select student_id,class_id,date lesson,scanned_at happened,qr_revision stage from public.attendance
      where id=${event} and qr_revision=${revision}`,
    homework:sql`select h.student_id,w.class_id,w.start_date lesson,n.notice_created_at happened,n.stage
      from public.course_homework_notice n join public.course_homework_sheet h on h.id=n.sheet_id
      join public.week w on w.id=h.week_id where n.id=${event} and n.revision=h.revision`,
    vocab:sql`select n.student_id,w.class_id,w.start_date lesson,n.created_at happened,n.round_number stage from public.course_vocab_retry_notice n
      join public.vocab_test t on t.id=n.test_id join public.week w on w.id=t.week_id
      join public.course_vocab_check q on q.test_id=n.test_id and q.student_id=n.student_id
      where n.test_id=${event} and t.is_active and n.delivery_status in ('pending','sending')
      and (n.delivery_status='pending' or jsonb_array_length(q.online_rounds)=n.round_number)`,
    answer:sql`select a.student_id,w.class_id,w.start_date lesson,h.created_at happened,0 stage
      from public.course_activity a join public.week w on w.id=a.week_id
      join public.course_notice_hold h on h.class_id=w.class_id and h.student_id=a.student_id
        and h.kind='answer' and h.event_key=a.id::text and h.answer_status='sending'
      where a.id=${event} and a.kind='question' and a.state='confirmed'
        and nullif(btrim(a.staff_note),'') is not null and h.answer_version=a.updated_at`,
  }[kind]
  return courseTransaction({teacher},async ctx=>{
    const candidates=await rows<Candidate & {now:Date;instant:string}>(ctx,sql`
      with events as (${source})
      select now() as now,to_char(now() at time zone 'UTC','YYYYMMDDHH24MISSUS') instant,e.student_id sid,e.class_id,to_char(e.happened at time zone 'UTC','YYYYMMDDHH24MISSUS') happened,e.stage,c.archived_at,c.end_date::text,to_char(cs.joined_at at time zone 'UTC','YYYYMMDDHH24MISSUS') joined_at,
        e.lesson::text,to_char(cs.joined_at at time zone 'Asia/Seoul','YYYY-MM-DD') joined_day,
        m.kakao_id member_id,m.kakao_phone member_phone,to_char(m.notice_since at time zone 'UTC','YYYYMMDDHH24MISSUS') member_since,
        l.kakao_id link_id,l.roster_phone,l.kakao_phone,l.method,to_char(l.notice_since at time zone 'UTC','YYYYMMDDHH24MISSUS') link_since,
        role.name target,s.phone student_mobile,case role.name when 'student' then s.phone when 'mother' then s.mother_phone else s.father_phone end phone
      from events e join public.class c on c.id=e.class_id and c.teacher_id=${teacher}
      join public.student s on s.id=e.student_id and s.teacher_id=${teacher}
      left join public.class_student cs on cs.class_id=c.id and cs.student_id=s.id and cs.left_at is null
      left join public.course_membership m on m.student_id=s.id
      cross join (values ('student'),('mother'),('father')) role(name)
      left join public.course_contact_link l on l.student_id=s.id and l.relation=role.name
      where e.student_id=any(${ids}::uuid[]) and (role.name<>'student')=${kind==='attendance'}`)
    const result=[]
    for(const r of candidates){
      const reason=eligibility(r,r.now,r.instant)
      if(record&&reason&&(r.target==='student'||r.phone?.trim())){
        const channel=kind==='answer'?'answer':kind==='vocab'?'vocab':kind==='homework'?['homework','check','again'][r.stage]:'blocked'
        const key=kind==='answer'?event:kind==='vocab'?event+':'+r.stage:kind==='homework'?event:[kind,event,revision,r.target].join(':')
        const label=kind==='answer'?'질문 답변':kind==='vocab'?'단어 재시험':kind==='homework'?'숙제 확인':
          (revision?'출결 정정':'등원')+' · '+(r.target==='mother'?'어머니':'아버지')
        await recordHold(ctx,r.class_id,r.sid,channel,key,label,reason)
      }
      result.push({stage:r.stage,class_id:r.class_id,sid:r.sid,recipient_role:r.target,mobile:reason?null:koreanKakaoMobile(r.phone),reason})
    }
    return result
  })
}

export function claimRetry(test:string,student:string){
  return courseTransaction({student},async ctx=>{
    const [r]=await rows<{phone:string;title:string;mistakes:number;eligible:boolean}>(ctx,sql`
      select s.phone,n.test_title title,n.wrong_count mistakes,
        (t.is_active and c.archived_at is null and cs.id is not null and m.id is not null
         and (cs.joined_at at time zone 'Asia/Seoul')::date<=w.start_date
         and jsonb_array_length(q.online_rounds)=n.round_number) eligible
      from public.course_vocab_retry_notice n join public.student s on s.id=n.student_id
      join public.course_vocab_check q on q.student_id=s.id and q.test_id=n.test_id
      join public.vocab_test t on t.id=n.test_id join public.week w on w.id=t.week_id
      join public.class c on c.id=w.class_id
      left join public.course_membership m on m.student_id=s.id and m.id=n.membership_id
      left join public.class_student cs on cs.student_id=s.id and cs.class_id=c.id and cs.left_at is null and cs.joined_at<=now()
      where n.student_id=${student} and n.test_id=${test} and n.delivery_status='pending' for update of n`)
    if(!r)return null
    const phone=r.eligible?koreanKakaoMobile(r.phone):null
    const status=!r.eligible?'skipped':phone?'sending':'no_phone'
    const updated=await ctx.tx.execute(sql`update public.course_vocab_retry_notice set delivery_status=${status},
      phone_last4=${phone?.slice(-4)??null},status_updated_at=now() where test_id=${test} and student_id=${student}
      and delivery_status='pending' returning test_id`)
    return phone&&updated.rows.length?{phone,title:r.title,mistakes:r.mistakes}:null
  })
}
