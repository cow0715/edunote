-- Apply AFTER the homepage worktree's 20261214200000_homepage_question_lifecycle.sql.
-- One app per environment, as in course_session and homepage_ask_session.
begin;

create table if not exists public.kakao_unlink_job (
  id uuid primary key default gen_random_uuid(),
  app_id text not null check (app_id ~ '^[1-9][0-9]{0,18}$'),
  owner_key text not null unique check (owner_key ~ '^[a-f0-9]{64}$'),
  kakao_id text check (kakao_id ~ '^[1-9][0-9]{0,18}$'),
  confirmed boolean not null default false,
  lease uuid,
  next_attempt_at timestamptz not null default now(),
  attempts integer not null default 0,
  completed_at timestamptz,
  check ((completed_at is null) = (kakao_id is not null)),
  check (kakao_id is null or owner_key = encode(sha256(convert_to('homepage-question:' || kakao_id, 'UTF8')), 'hex'))
);
create index if not exists kakao_unlink_due on public.kakao_unlink_job(next_attempt_at) where completed_at is null;
alter table public.kakao_unlink_job enable row level security;
revoke all on public.kakao_unlink_job from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.kakao_unlink_job to service_role;

create or replace function public.queue_kakao_unlink(p_app text, p_kakao text)
returns uuid language plpgsql set search_path = '' as $$
declare
  owner_hash text := encode(sha256(convert_to('homepage-question:' || p_kakao, 'UTF8')), 'hex');
  job_id uuid;
begin
  insert into public.kakao_unlink_job(app_id, owner_key, kakao_id)
  values (p_app, owner_hash, p_kakao)
  on conflict(owner_key) do update set owner_key = excluded.owner_key
    where kakao_unlink_job.app_id = excluded.app_id and kakao_unlink_job.completed_at is null
  returning id into job_id;
  return job_id;
end $$;

-- A dead worker leaves a renewable lease. A new lease fences its old Kakao response.
create or replace function public.claim_kakao_unlink(p_app text, p_id uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare job public.kakao_unlink_job;
begin
  if p_id is null then
    delete from public.kakao_unlink_job where completed_at < now() - interval '30 days';
  end if;
  update public.kakao_unlink_job set
    lease = gen_random_uuid(), next_attempt_at = now() + interval '1 minute', attempts = attempts + 1
  where id = (
    select j.id from public.kakao_unlink_job j
    where j.app_id = p_app and j.completed_at is null and (p_id is null or j.id = p_id)
      and j.next_attempt_at <= now()
    order by j.next_attempt_at, j.id limit 1 for update skip locked
  ) returning * into job;
  if not found then return null; end if;
  return jsonb_build_object('id',job.id,'kakao_id',job.kakao_id,'lease',job.lease,'confirmed',job.confirmed);
end $$;

create or replace function public.verify_kakao_unlink(p_id uuid, p_lease uuid, p_unlinked boolean)
returns boolean language plpgsql set search_path = '' as $$
begin
  if p_unlinked then
    update public.kakao_unlink_job set confirmed = true
      where id = p_id and lease = p_lease and completed_at is null;
    return found;
  end if;
  -- A live Kakao link supersedes a delayed notification. Never clear a confirmed job.
  delete from public.kakao_unlink_job where id = p_id and lease = p_lease and not confirmed;
  return false;
end $$;

-- Serialize fresh logins with the decision and the actual cleanup. A login that wins
-- the race invalidates the in-flight status lookup. Only confirmed work blocks a login.
create or replace function public.kakao_unlink_login_guard()
returns trigger language plpgsql set search_path = '' as $$
declare owner_hash text; job public.kakao_unlink_job;
begin
  if tg_table_name = 'homepage_ask_session' then
    owner_hash := new.owner_key;
  else
    if new.kakao_id is null then return new; end if;
    owner_hash := encode(sha256(convert_to('homepage-question:' || new.kakao_id, 'UTF8')), 'hex');
  end if;
  select * into job from public.kakao_unlink_job where owner_key = owner_hash for update;
  if not found then return new; end if;
  if job.completed_at is not null then
    delete from public.kakao_unlink_job where id = job.id;
  elsif job.confirmed then
    raise exception 'Kakao unlink in progress';
  elsif job.lease is not null then
    update public.kakao_unlink_job set lease = null, next_attempt_at = now() where id = job.id;
  end if;
  return new;
end $$;

do $$
declare rel text;
begin
  foreach rel in array array['homepage_ask_session','course_session','course_guardian_session',
      'course_contact_challenge','course_contact_link','course_membership'] loop
    execute format('drop trigger if exists kakao_unlink_login_guard on public.%I', rel);
    execute format('create trigger kakao_unlink_login_guard before insert%s on public.%I
      for each row execute function public.kakao_unlink_login_guard()',
      case when rel in ('course_contact_link','course_membership') then ' or update of kakao_id' else '' end, rel);
  end loop;
end $$;

-- Keep the original homepage implementation intact. Its public entrypoint now
-- performs the two cleanups and consumes the approval in a single transaction.
-- A delayed worker calling the one-argument API after a new login is a no-op.
create schema if not exists kakao_unlink_private;
revoke all on schema kakao_unlink_private from public, anon, authenticated;
grant usage on schema kakao_unlink_private to service_role;
do $$
begin
  if to_regprocedure('kakao_unlink_private.homepage_unlink_ask(text)') is null then
    alter function public.homepage_unlink_ask(text) set schema kakao_unlink_private;
  end if;
end $$;
create or replace function public.homepage_unlink_ask(p_owner text)
returns void language plpgsql security invoker set search_path = '' as $$
declare job public.kakao_unlink_job;
begin
  select * into job from public.kakao_unlink_job
    where owner_key = p_owner and confirmed and completed_at is null for update;
  if not found then return; end if;

  perform kakao_unlink_private.homepage_unlink_ask(p_owner);
  delete from public.course_contact_challenge where kakao_id = job.kakao_id;
  delete from public.course_session where kakao_id = job.kakao_id;
  delete from public.course_guardian_session where kakao_id = job.kakao_id;
  delete from public.course_contact_link where kakao_id = job.kakao_id;
  delete from public.course_membership where kakao_id = job.kakao_id;
  update public.kakao_unlink_job set kakao_id = null, completed_at = now(), lease = null where id = job.id;
end $$;

revoke all on function public.queue_kakao_unlink(text,text), public.claim_kakao_unlink(text,uuid),
  public.verify_kakao_unlink(uuid,uuid,boolean), public.kakao_unlink_login_guard(),
  public.homepage_unlink_ask(text), kakao_unlink_private.homepage_unlink_ask(text) from public, anon, authenticated;
grant execute on function public.queue_kakao_unlink(text,text), public.claim_kakao_unlink(text,uuid),
  public.verify_kakao_unlink(uuid,uuid,boolean), public.homepage_unlink_ask(text),
  kakao_unlink_private.homepage_unlink_ask(text) to service_role;
commit;
