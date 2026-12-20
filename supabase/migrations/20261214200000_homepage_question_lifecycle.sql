-- Requires 20261214183000_homepage_ask_session.sql. Confirm the proposed
-- retention periods and deploy the server-only image handler before enabling.
begin;

alter table public.homepage_question
  add column if not exists deleted_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists first_answered_at timestamptz,
  add column if not exists photo_expires_at timestamptz,
  add column if not exists purge_attempted_at timestamptz;

-- Preserve existing approvals. Historical rows only have the last known
-- answer timestamp. New replies use a server-maintained first answer time.
update public.homepage_question
set expires_at = created_at + interval '1 year',
    first_answered_at = case when answer is not null then
      greatest(created_at, least(coalesce(answered_at, created_at), now())) end
where expires_at is null;

update public.homepage_question
set photo_expires_at = least(created_at + interval '90 days', first_answered_at + interval '30 days')
where photo is not null and photo_expires_at is null;

alter table public.homepage_question alter column expires_at set not null;

create or replace function public.homepage_question_deadlines()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.expires_at := new.created_at + interval '1 year';
    new.first_answered_at := null;
  else
    new.first_answered_at := old.first_answered_at;
  end if;
  if new.answer is not null and new.first_answered_at is null then
    new.first_answered_at := statement_timestamp();
  end if;
  new.photo_expires_at := case when new.photo is not null then
    least(new.created_at + interval '90 days', new.first_answered_at + interval '30 days') end;
  return new;
end $$;
revoke all on function public.homepage_question_deadlines() from public, anon, authenticated;
drop trigger if exists homepage_question_deadlines on public.homepage_question;
create trigger homepage_question_deadlines before insert or update of answer, photo
on public.homepage_question for each row execute function public.homepage_question_deadlines();

create index if not exists homepage_question_page on public.homepage_question
  (owner_key, created_at desc, id desc) where deleted_at is null;
create index if not exists homepage_question_expiry on public.homepage_question(expires_at);
create index if not exists homepage_photo_expiry on public.homepage_question(photo_expires_at)
  where photo is not null;

-- Staff can answer and moderate active rows. No browser session can bypass
-- the deletion queue, read owner keys, or sign arbitrary inquiry objects.
revoke delete on public.homepage_question from authenticated;
revoke insert, update, delete on public.homepage_question from service_role;
grant select(photo_expires_at) on public.homepage_question to authenticated;
drop policy if exists homepage_moderate on public.homepage_question;
create policy homepage_moderate on public.homepage_question for all to authenticated
using (
  deleted_at is null and expires_at > now()
  and exists (select 1 from public.homepage_editor where auth_id = (select auth.uid()))
);

drop policy if exists homepage_files_staff on storage.objects;
create policy homepage_files_staff on storage.objects for select to authenticated
using (
  bucket_id = 'homepage-files'
  and exists (select 1 from public.homepage_editor where auth_id = (select auth.uid()))
);
drop policy if exists homepage_inquiries_private on storage.objects;
create policy homepage_inquiries_private on storage.objects as restrictive for select to anon, authenticated
using (bucket_id <> 'homepage-inquiries');

create or replace function public.homepage_answers()
returns table(id uuid,category text,title text,body text,answer text,created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select q.id,q.category,q.title,q.body,q.answer,q.created_at
  from public.homepage_question q
  where q.deleted_at is null and q.expires_at > now()
    and q.published and q.requested_public and q.answer is not null
  order by q.created_at desc, q.id desc
$$;
revoke all on function public.homepage_answers() from public;
grant execute on function public.homepage_answers() to anon, authenticated;

-- Re-check the session after any upload. A concurrent unlink either removes
-- the session first or waits here and then queues the newly inserted row.
create or replace function public.homepage_submit_question(
  p_token_hash text, p_owner text, p_category text, p_title text, p_body text, p_photo text, p_public boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.homepage_ask_session
  where token_hash = p_token_hash and owner_key = p_owner and expires_at > now()
  for share;
  if not found then return false; end if;
  insert into public.homepage_question(
    owner_key, category, title, body, photo, requested_public, public_consent_at, public_consent_version
  ) values (
    p_owner, p_category, p_title, p_body, p_photo,
    coalesce(p_public, false), case when p_public then now() end, case when p_public then 'ask-v1' end
  );
  return true;
end $$;

create or replace function public.homepage_withdraw_question(p_id uuid, p_owner text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.homepage_question
  set requested_public = false, published = false
  where id = p_id and owner_key = p_owner and deleted_at is null and expires_at > now();
  return found;
end $$;

-- Null owner is reserved for the server route after checking the approved
-- editor. Repeated deletion requests before purge return the same success.
create or replace function public.homepage_delete_question(p_id uuid, p_owner text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.homepage_question
  set deleted_at = coalesce(deleted_at, now()), requested_public = false, published = false
  where id = p_id and (p_owner is null or owner_key = p_owner)
    and (deleted_at is not null or expires_at > now());
  return found;
end $$;

create or replace function public.homepage_unlink_ask(p_owner text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.homepage_ask_session where owner_key = p_owner;
  update public.homepage_question
  set deleted_at = now(), requested_public = false, published = false
  where owner_key = p_owner and deleted_at is null;
end $$;

-- A short lease prevents simultaneous workers from taking the same file.
-- Failed requests remain due. Unattempted work precedes retries.
create or replace function public.homepage_purge_due(p_limit integer)
returns table(id uuid,photo text) language plpgsql security definer set search_path = '' as $$
begin
  delete from public.homepage_ask_session where expires_at <= now();
  return query
    with due as (
      select q.id from public.homepage_question q
      where (q.deleted_at is not null or q.expires_at <= now()
             or (q.photo is not null and q.photo_expires_at <= now()))
        and (q.purge_attempted_at is null or q.purge_attempted_at <= now() - interval '1 minute')
      order by q.purge_attempted_at nulls first, q.created_at, q.id
      limit greatest(0,least(coalesce(p_limit,0),100))
      for update skip locked
    )
    update public.homepage_question q set purge_attempted_at = now()
    from due where q.id = due.id
    returning q.id, q.photo;
end $$;

-- Called only after the Storage API confirms deletion or the absence of
-- the expected object. Never delete storage.objects metadata directly.
create or replace function public.homepage_purge_finish(p_id uuid, p_photo text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_photo is not null and exists (
    select 1 from storage.objects where bucket_id = 'homepage-inquiries' and name = p_photo
  ) then return false; end if;
  delete from public.homepage_question
  where id = p_id and photo is not distinct from p_photo
    and (deleted_at is not null or expires_at <= now());
  if found then return true; end if;
  update public.homepage_question set photo = null, purge_attempted_at = null
  where id = p_id and photo = p_photo and photo_expires_at <= now();
  return found;
end $$;

create or replace function public.homepage_orphan_photos()
returns table(photo text) language sql stable security definer set search_path = '' as $$
  select o.name from storage.objects o
  where o.bucket_id = 'homepage-inquiries'
    and o.name ~ '^[0-9a-f-]{36}[.]webp$'
    and o.created_at < now() - interval '24 hours'
    and not exists (select 1 from public.homepage_question q where q.photo = o.name)
  order by o.created_at, o.name limit 30
$$;

revoke all on function
  public.homepage_submit_question(text,text,text,text,text,text,boolean),
  public.homepage_orphan_photos(),
  public.homepage_withdraw_question(uuid,text),
  public.homepage_delete_question(uuid,text),
  public.homepage_unlink_ask(text),
  public.homepage_purge_due(integer),
  public.homepage_purge_finish(uuid,text)
from public, anon, authenticated;
grant execute on function
  public.homepage_submit_question(text,text,text,text,text,text,boolean),
  public.homepage_orphan_photos(),
  public.homepage_withdraw_question(uuid,text),
  public.homepage_delete_question(uuid,text),
  public.homepage_unlink_ask(text),
  public.homepage_purge_due(integer),
  public.homepage_purge_finish(uuid,text)
to service_role;

commit;
