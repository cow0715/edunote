-- Assign one existing approved account separately. No access to student tables.
begin;
create table if not exists public.homepage_editor (
  auth_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.homepage_document (
  kind text primary key check (kind in ('draft','public')),
  revision uuid not null default gen_random_uuid(),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 200000),
  updated_at timestamptz not null default now()
);
-- Immutable, size-limited images kept outside the page JSON. Images become
-- readable only while referenced by the published snapshot.
create table if not exists public.homepage_media (
  id uuid primary key default gen_random_uuid(),
  data text not null check (
    octet_length(data) <= 2700000 and data ~ '^data:image/webp;base64,UklGR[A-Za-z0-9+/]+=*$'
  ),
  created_at timestamptz not null default now()
);
alter table public.homepage_editor enable row level security;
alter table public.homepage_document enable row level security;
alter table public.homepage_media enable row level security;
revoke all on public.homepage_editor, public.homepage_document, public.homepage_media from public, anon, authenticated;
grant select on public.homepage_editor to authenticated;
grant select on public.homepage_document, public.homepage_media to anon, authenticated;
grant insert, update on public.homepage_document to authenticated;
grant insert on public.homepage_media to authenticated;

drop policy if exists homepage_owner on public.homepage_editor;
create policy homepage_owner on public.homepage_editor for select to authenticated
using (auth_id = (select auth.uid()) and exists (
  select 1 from public.teacher t where t.auth_id = (select auth.uid()) and t.approval_status = 'approved'
));
drop policy if exists homepage_read on public.homepage_document;
create policy homepage_read on public.homepage_document for select to anon, authenticated
using (kind = 'public');
drop policy if exists homepage_write on public.homepage_document;
create policy homepage_write on public.homepage_document for all to authenticated
using (exists (select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())))
with check (exists (select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())));
drop policy if exists homepage_image_read on public.homepage_media;
create policy homepage_image_read on public.homepage_media for select to anon, authenticated
using (exists (
  select 1 from public.homepage_document d where d.kind = 'public'
    and (d.body -> 'blocks') @> jsonb_build_array(jsonb_build_object('image', homepage_media.id::text, 'visible', true))
));
drop policy if exists homepage_image_manage on public.homepage_media;
create policy homepage_image_manage on public.homepage_media for all to authenticated
using (exists (select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())))
with check (exists (select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())));

-- Match both snapshots on every write so a stale tab cannot publish an older draft.
create or replace function public.save_homepage(
  expected uuid, draft jsonb, published jsonb, publish boolean
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare next_version uuid := gen_random_uuid();
begin
  if not exists (select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())) then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(7126102937);
  if expected is distinct from (select revision from public.homepage_document where kind = 'draft') then
    raise exception 'homepage_conflict';
  end if;
  insert into public.homepage_document (kind,revision,body) values ('draft',next_version,draft)
    on conflict (kind) do update set body=excluded.body,revision=excluded.revision,updated_at=now();
  if publish then
    insert into public.homepage_document (kind,revision,body) values ('public',next_version,published)
      on conflict (kind) do update set body=excluded.body,revision=excluded.revision,updated_at=now();
  end if;
  return next_version;
end $$;
revoke all on function public.save_homepage(uuid,jsonb,jsonb,boolean) from public, anon;
grant execute on function public.save_homepage(uuid,jsonb,jsonb,boolean) to authenticated;
commit;

