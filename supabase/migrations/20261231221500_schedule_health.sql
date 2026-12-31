-- Results only. No request data, credentials, URLs or message bodies.
begin;
create table public.schedule_health (
  job text primary key check (job in ('kakao-unlink','course-retry-notices','rotate-share-tokens','sync-costs','kakao-alerts','maintenance','talk-reviews','schedule-health','lesson-notices')),
  since timestamptz not null default now(),
  last_seen timestamptz,
  last_success timestamptz,
  outcome text check (outcome in ('ok','skipped','failed')),
  consecutive_failures integer not null default 0,
  warned_at timestamptz
);
alter table public.schedule_health enable row level security;
revoke all on public.schedule_health from public,anon,authenticated,service_role;
grant select on public.schedule_health to service_role;
insert into public.schedule_health(job) values
 ('kakao-unlink'),('course-retry-notices'),('rotate-share-tokens'),('sync-costs'),
 ('kakao-alerts'),('maintenance'),('talk-reviews'),('schedule-health'),('lesson-notices');

create function public.observe_schedule(p_job text, p_result text)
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

  -- A database cron success only confirms SQL execution, never delivery.
  if to_regclass('cron.job_run_details') is not null then
    select j.active, (select max(d.end_time) from cron.job_run_details d
      where d.jobid=j.jobid and d.status='succeeded')
    into lesson_active,lesson_ok from cron.job j where j.jobname='edunote-lesson-notices';
    update public.schedule_health set last_seen=lesson_ok, last_success=lesson_ok,
      outcome=case when not lesson_active then 'skipped' when lesson_ok is not null then 'ok' end
      where job='lesson-notices';
  end if;

  -- Check gaps before updating the caller, including the first run after an outage.
  return query
    update public.schedule_health h set warned_at=now()
    where (h.warned_at is null or h.warned_at<now()-interval '24 hours')
      and (h.job<>'lesson-notices' or (to_regclass('cron.job_run_details') is not null and lesson_active is distinct from false))
      and coalesce(h.last_seen,h.since)<now() - case h.job
        when 'lesson-notices' then interval '15 minutes'
        when 'talk-reviews' then interval '8 hours'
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
