begin;
-- Only new events are queued. Never replay preview holds or scan historical signups.
create table public.lesson_notice_job (
 id uuid primary key default gen_random_uuid(),
 student_id uuid not null references public.student on delete cascade,
 class_id uuid not null references public.class on delete cascade,
 kind text not null, source uuid not null, event_key text not null,
 created_at timestamptz not null default now(), due_at timestamptz not null default now(),
 claimed_at timestamptz, outcome text, unique(student_id,kind,event_key)
);
alter table public.lesson_notice_job enable row level security;
revoke all on public.lesson_notice_job from public,anon,authenticated;
grant select,update on public.lesson_notice_job to service_role;
create index lesson_notice_ready on public.lesson_notice_job(due_at) where claimed_at is null;
alter table public.course_notice_hold add column lesson_status text, add column lesson_message_id text;

alter table public.course_activity add column notify_on_publication boolean not null default false;
create function public.enqueue_lesson_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_table_name='course_membership' then
   if new.student_id is null or nullif(new.kakao_id,'') is null or (tg_op='UPDATE' and old.kakao_id is not null) then return new; end if;
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
   select new.student_id,cs.class_id,'guardian',new.id,new.id::text
   from public.class_student cs join public.class c on c.id=cs.class_id
   where cs.student_id=new.student_id and cs.left_at is null and cs.joined_at<=now()
     and c.archived_at is null and c.end_date >= (now() at time zone 'Asia/Seoul')::date
   order by cs.joined_at desc limit 1 on conflict do nothing;
 elsif tg_table_name='course_activity' then
   if not new.notify_on_publication or new.kind not in ('material','makeup') or (new.kind='makeup' and (new.url is null or new.student_id is null)) then return new; end if;
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key,due_at)
   select cs.student_id,w.class_id,new.kind,new.id,
     case when new.kind='material' then w.id::text||':'||floor(extract(epoch from now())/60)::text else new.id::text end,
     case when new.kind='material' then date_trunc('minute',now())+interval '1 minute' else now() end
   from public.week w join public.class_student cs on cs.class_id=w.class_id
   where w.id=new.week_id and cs.left_at is null and cs.joined_at<=now()
     and (cs.joined_at at time zone 'Asia/Seoul')::date<=w.start_date
     and (new.student_id is null or new.student_id=cs.student_id)
   on conflict do nothing;
 elsif tg_table_name='course_homework_notice' and new.stage=2 then
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
   select h.student_id,w.class_id,'again',new.id,h.id::text
   from public.course_homework_sheet h join public.week w on w.id=h.week_id
   where h.id=new.sheet_id and cardinality(new.items)>0 on conflict do nothing;
 end if;
 return new;
end;
$$;
revoke all on function public.enqueue_lesson_notice() from public,anon,authenticated;
-- QR creates enrollment after membership within the same transaction.
create constraint trigger lesson_signup after insert or update on public.course_membership
 deferrable initially deferred for each row execute function public.enqueue_lesson_notice();
create trigger lesson_publication after insert on public.course_activity
 for each row execute function public.enqueue_lesson_notice();
create trigger lesson_final_homework after insert on public.course_homework_notice
 for each row execute function public.enqueue_lesson_notice();

create function public.schedule_lesson_notices(p_teacher uuid,p_absence boolean) returns void
 language plpgsql security definer set search_path='' as $$
declare
 local_time timestamp:=now() at time zone 'Asia/Seoul';
 today date:=local_time::date;
begin
 if p_absence then
   with inserted as (
     insert into public.attendance(class_id,student_id,date,status,note)
     select c.id,cs.student_id,w.start_date,'absent','수업 종료 30분 후 자동 결석'
     from public.class c join public.week w on w.class_id=c.id
     join public.course_class_qr q on q.class_id=c.id
     join public.class_student cs on cs.class_id=c.id
     where c.teacher_id=p_teacher and c.archived_at is null and w.start_date between c.start_date and c.end_date
       and w.start_date between today-1 and today and q.starts<q.ends
       and local_time>=w.start_date+q.ends+interval '30 minutes'
       and local_time<w.start_date+q.ends+interval '45 minutes'
       and cs.left_at is null and cs.joined_at<=((w.start_date+q.ends) at time zone 'Asia/Seoul')
       and cs.created_at<=((w.start_date+q.ends) at time zone 'Asia/Seoul')
     on conflict(class_id,student_id,date) do nothing returning *
   )
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
    select student_id,class_id,'absent',id,id::text from inserted on conflict do nothing;
 end if;
 if local_time::time<time '18:00' or local_time::time>=time '18:15' then return; end if;

 if extract(isodow from today)=7 then
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
   select distinct on (cs.student_id,c.id) cs.student_id,c.id,'weekly',w.id,c.id::text||':'||today
   from public.class c join public.week w on w.class_id=c.id
   join public.class_student cs on cs.class_id=c.id and cs.left_at is null
   where c.teacher_id=p_teacher and c.archived_at is null and c.end_date>=today
    and w.start_date between today-6 and today and (cs.joined_at at time zone 'Asia/Seoul')::date<=w.start_date
    and exists(select 1 from public.attendance a where a.class_id=c.id and a.student_id=cs.student_id and a.date=w.start_date and not a.qr_review)
   order by cs.student_id,c.id,w.start_date desc on conflict do nothing;
 end if;

 insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
 select v.student_id,c.id,'overdue',t.id,t.id::text||':'||today
 from public.course_vocab_check v join public.vocab_test t on t.id=v.test_id and t.is_active
 join public.week w on w.id=t.week_id join public.class c on c.id=w.class_id
 left join public.course_notice_settings o on o.teacher_id=c.teacher_id and o.scope='retry:vocab:'||w.id
 left join public.course_notice_settings b on b.teacher_id=c.teacher_id and b.scope=c.id::text
 left join public.course_notice_settings g on g.teacher_id=c.teacher_id and g.scope='all'
 where c.teacher_id=p_teacher and c.archived_at is null and c.end_date>=today
   and coalesce(nullif(left(o.config->>'deadline',10),'')::date,
     w.start_date+coalesce((coalesce(b.config,g.config)#>>'{rules,vocab,retryDays}')::int,3))=today+1
 on conflict do nothing;
end;
$$;
revoke all on function public.schedule_lesson_notices(uuid,boolean) from public,anon,authenticated;
grant execute on function public.schedule_lesson_notices(uuid,boolean) to service_role;

-- Atomically reserve work. Failed or uncertain provider requests are not reclaimed.
create function public.claim_lesson_notices(p_teacher uuid,p_member text default null)
 returns setof public.lesson_notice_job language sql security definer set search_path='' as $$
 with candidates as (
  select j.id from public.lesson_notice_job j join public.class c on c.id=j.class_id
  where c.teacher_id=p_teacher and j.claimed_at is null and j.due_at<=now() and j.due_at>now()-interval '15 minutes'
   and (p_member is null or (j.kind='guardian' and exists(
    select 1 from public.course_membership m where m.id=j.source and m.student_id=j.student_id and m.kakao_id=p_member)))
  order by j.due_at limit 40 for update of j skip locked
 )
 update public.lesson_notice_job j set claimed_at=now(),outcome='unknown'
 from candidates where candidates.id=j.id returning j.*;
$$;
revoke all on function public.claim_lesson_notices(uuid,text) from public,anon,authenticated;
grant execute on function public.claim_lesson_notices(uuid,text) to service_role;

create function public.lesson_notice_targets(p_job uuid,p_teacher uuid)
 returns table(role_name text,phone text,student_name text) language sql stable security definer set search_path='' as $$
 select distinct on (n.phone) r.role_name,n.phone,s.name
 from public.lesson_notice_job j join public.class c on c.id=j.class_id and c.teacher_id=p_teacher
 join public.student s on s.id=j.student_id and s.teacher_id=c.teacher_id
 join public.class_student cs on cs.student_id=s.id and cs.class_id=c.id
 join public.course_membership m on m.student_id=s.id
 cross join (values('student'),('mother'),('father')) r(role_name)
 left join public.course_contact_link l on l.student_id=s.id and l.relation=r.role_name
 cross join lateral (select public.course_roster_mobile(case r.role_name when 'student' then s.phone when 'mother' then s.mother_phone else s.father_phone end) phone) n
 where j.id=p_job and j.claimed_at is not null and j.outcome='unknown'
  and c.archived_at is null and c.end_date>=(j.created_at at time zone 'Asia/Seoul')::date
  and cs.left_at is null and cs.joined_at<=j.created_at and m.notice_since<=j.created_at and nullif(m.kakao_id,'') is not null
  and n.phone ~ '^01[016789][0-9]{7,8}$'
  and (case when j.kind in ('absent','weekly','again','guardian') then r.role_name<>'student' and n.phone is distinct from public.course_roster_mobile(s.phone)
       else r.role_name='student' end)
  and (case when j.kind='guardian' then m.id=j.source and not exists(
      select 1 from public.course_contact_link x where x.student_id=s.id and x.roster_phone=n.phone and x.relation in ('mother','father'))
    when r.role_name='student' and m.kakao_phone=n.phone then true
    else (r.role_name<>'student' or l.kakao_id=m.kakao_id) and nullif(l.kakao_id,'') is not null
     and l.notice_since<=j.created_at and l.roster_phone=n.phone and (l.method='sms' or l.kakao_phone=n.phone) end)
 order by n.phone,r.role_name desc;
$$;
revoke all on function public.lesson_notice_targets(uuid,uuid) from public,anon,authenticated;
grant execute on function public.lesson_notice_targets(uuid,uuid) to service_role;
commit;
