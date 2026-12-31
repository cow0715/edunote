-- Install in both environments. Only schedule the dispatcher in production after routing is live.
begin;
create table public.lesson_delivery_tick (
  singleton boolean primary key default true check(singleton),
  issued_at timestamptz not null,
  claimed_at timestamptz,
  ticket_hash bytea,
  request_id bigint not null
);
alter table public.lesson_delivery_tick enable row level security;
revoke all on public.lesson_delivery_tick from public,anon,authenticated,service_role;

-- pg_net only receives a short-lived, single-purpose ticket. No reusable credentials.
create function public.dispatch_lesson_delivery_tick() returns void
language plpgsql security invoker set search_path='' as $$
declare
  ticket text;
  request_id bigint;
begin
  perform pg_advisory_xact_lock(21443,119);
  if exists(select from public.lesson_delivery_tick where issued_at>now()-interval '50 seconds') then return; end if;
  ticket := encode(extensions.gen_random_bytes(32),'hex');
  request_id := net.http_post(
    url := 'https://admin.chujihye.com/api/cron/lesson-notices',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer tick.'||ticket),
    body := '{}'::jsonb, timeout_milliseconds := 65000);
  insert into public.lesson_delivery_tick(singleton,issued_at,ticket_hash,request_id)
  values(true,now(),sha256(convert_to(ticket,'UTF8')),request_id)
  on conflict(singleton) do update set issued_at=excluded.issued_at,claimed_at=null,
    ticket_hash=excluded.ticket_hash,request_id=excluded.request_id;
end $$;
revoke all on function public.dispatch_lesson_delivery_tick() from public,anon,authenticated,service_role;

create function public.claim_lesson_delivery_tick(p_ticket text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_ticket is null or p_ticket !~ '^[0-9a-f]{64}$' then return false; end if;
  update public.lesson_delivery_tick set claimed_at=clock_timestamp(),ticket_hash=null
  where singleton and claimed_at is null and issued_at>clock_timestamp()-interval '55 seconds'
    and ticket_hash=sha256(convert_to(p_ticket,'UTF8'));
  return found;
end $$;
revoke all on function public.claim_lesson_delivery_tick(text) from public,anon,authenticated;
grant execute on function public.claim_lesson_delivery_tick(text) to service_role;


create table public.lesson_runner_state(
 singleton boolean primary key default true check(singleton),
 finished_at timestamptz not null, outcome text not null, claimed integer not null
);
alter table public.lesson_runner_state enable row level security;
revoke all on public.lesson_runner_state from public,anon,authenticated;
grant select,insert,update on public.lesson_runner_state to service_role;

-- Delay the notification only. Never move the underlying attendance time.
create function public.apply_notice_delay() returns trigger
language plpgsql security definer set search_path='' as $$
declare minutes integer;
begin
 if new.kind in ('guardian','material','makeup','again','absent') then
  select (s.config->>'delay')::integer into minutes
   from public.course_notice_settings s join public.class c on c.teacher_id=s.teacher_id
   where c.id=new.class_id and s.scope='dispatch:'||new.kind and s.config->>'delay' in ('30','60');
  if minutes is not null then
   new.due_at:=greatest(new.due_at,new.created_at+make_interval(mins=>minutes));
  end if;
 end if;
 return new;
end;
$$;
revoke all on function public.apply_notice_delay() from public,anon,authenticated;
create trigger apply_notice_delay before insert on public.lesson_notice_job
 for each row execute function public.apply_notice_delay();

create or replace function public.schedule_lesson_notices(p_teacher uuid,p_absence boolean) returns void
 language plpgsql security definer set search_path='' as $$
declare
 local_time timestamp:=now() at time zone 'Asia/Seoul';
 today date:=local_time::date;
 weekly jsonb;
 overdue jsonb;
 lead_days integer;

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
 if extract(minute from local_time)>=15 then return; end if;
 select config::jsonb into weekly from public.course_notice_settings where teacher_id=p_teacher and scope='dispatch:weekly';
 select config::jsonb into overdue from public.course_notice_settings where teacher_id=p_teacher and scope='dispatch:overdue';
 lead_days:=case when overdue->>'days'='2' then 2 else 1 end;
 if extract(isodow from today)=coalesce((weekly->>'weekday')::integer,7) then
   insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
   select distinct on (cs.student_id,c.id) cs.student_id,c.id,'weekly',w.id,c.id::text||':'||date_trunc('week',local_time)::date
   from public.class c join public.week w on w.class_id=c.id
   join public.class_student cs on cs.class_id=c.id and cs.left_at is null
   where c.teacher_id=p_teacher and c.archived_at is null and c.end_date>=today and extract(hour from local_time)=coalesce((weekly->>'hour')::integer,18)
    and w.start_date between today-6 and today and (cs.joined_at at time zone 'Asia/Seoul')::date<=w.start_date
    and exists(select 1 from public.attendance a where a.class_id=c.id and a.student_id=cs.student_id and a.date=w.start_date and not a.qr_review)
   order by cs.student_id,c.id,w.start_date desc on conflict do nothing;
 end if;

 insert into public.lesson_notice_job(student_id,class_id,kind,source,event_key)
 select v.student_id,c.id,'overdue',t.id,t.id::text||':'||(today+lead_days)
 from public.course_vocab_check v join public.vocab_test t on t.id=v.test_id and t.is_active
 join public.week w on w.id=t.week_id join public.class c on c.id=w.class_id
 left join public.course_notice_settings o on o.teacher_id=c.teacher_id and o.scope='retry:vocab:'||w.id
 left join public.course_notice_settings b on b.teacher_id=c.teacher_id and b.scope=c.id::text
 left join public.course_notice_settings g on g.teacher_id=c.teacher_id and g.scope='all'
 where c.teacher_id=p_teacher and c.archived_at is null and c.end_date>=today and extract(hour from local_time)=coalesce((overdue->>'hour')::integer,18)
   and coalesce(nullif(left(o.config->>'deadline',10),'')::date,
     w.start_date+coalesce((coalesce(b.config,g.config)#>>'{rules,vocab,retryDays}')::int,3))=today+lead_days
 on conflict do nothing;
end;
$$;
revoke all on function public.schedule_lesson_notices(uuid,boolean) from public,anon,authenticated;
grant execute on function public.schedule_lesson_notices(uuid,boolean) to service_role;


alter table public.message_log add column if not exists scheduled_at timestamptz,
 add column if not exists provider_message_id text;

create or replace function public.observe_schedule(p_job text, p_result text)
returns table(problem text, reason text)
language plpgsql security definer set search_path='' as $$
declare
  lesson_ok timestamptz;
  lesson_active boolean;
begin
  if p_job is null or p_job='lesson-notices' or p_result is null or p_result not in ('ok','skipped','failed')
    then raise exception 'Invalid observation'; end if;
  perform pg_advisory_xact_lock(21443, 117);
  if not exists(select from public.schedule_health where job=p_job)
    then raise exception 'Unknown schedule'; end if;

  -- Only a completed application run may advance the success timestamp.
  if to_regclass('cron.job_run_details') is not null then
    select j.active into lesson_active from cron.job j where j.jobname='edunote-lesson-notices';
    select finished_at into lesson_ok from public.lesson_runner_state where outcome='ok';
    update public.schedule_health h set last_seen=coalesce(lesson_ok,h.last_seen),
      last_success=coalesce(lesson_ok,h.last_success),
      outcome=case when not lesson_active then 'skipped' when lesson_ok is not null then 'ok' else 'failed' end
      where h.job='lesson-notices';
  end if;

  -- Check gaps before updating the caller, including the first run after an outage.
  return query
    update public.schedule_health h set warned_at=now()
    where (h.warned_at is null or h.warned_at<now()-interval '24 hours')
      and (h.job<>'lesson-notices' or (to_regclass('cron.job_run_details') is not null and lesson_active is distinct from false))
      and coalesce(h.last_seen,h.since)<now() - case h.job
        when 'lesson-notices' then interval '15 minutes'
        when 'talk-reviews' then interval '65 minutes'
        else interval '28 hours' end
    returning h.job,'overdue'::text;

  update public.schedule_health h set last_seen=now(),outcome=p_result,
    last_success=case when p_result='ok' then now() else h.last_success end,
    consecutive_failures=case when p_result='failed' then h.consecutive_failures+1 else 0 end
    where h.job=p_job;
end $$;
revoke all on function public.observe_schedule(text,text) from public,anon,authenticated;
grant execute on function public.observe_schedule(text,text) to service_role;
commit;
