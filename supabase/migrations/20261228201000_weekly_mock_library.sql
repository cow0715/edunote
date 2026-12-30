begin;
-- Teacher-only EX2 library. No student publication or grade side effects.
create table if not exists public.weekly_mock_material (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.teacher(id) on delete cascade,
  course text not null check (length(trim(course)) between 1 and 80),
  title text not null,
  paper_no int not null check (paper_no > 0),
  form text not null,
  item_count int not null check (item_count between 1 and 200),
  external_id text,
  fingerprint text not null,
  source_hash text not null,
  content_hash text not null check (length(content_hash) = 64),
  document_bytes int not null check (document_bytes between 1 and 12582912),
  source_path text not null unique,
  document jsonb not null,
  manifest jsonb,
  preview jsonb not null,
  approved_at timestamptz not null default now(),
  unique (teacher_id, fingerprint),
  unique (teacher_id, external_id),
  check (jsonb_typeof(document->'items') = 'array' and jsonb_array_length(document->'items') = item_count)
);
alter table public.weekly_mock_material enable row level security;
revoke all on public.weekly_mock_material from public, anon, authenticated;
grant select, insert on public.weekly_mock_material to service_role;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('weekly-mock-ex2','weekly-mock-ex2',false,33554432,array['application/zip'])
on conflict (id) do nothing;
alter table public.weekly_mock_material add column if not exists source_format text not null default 'ex2' check(source_format in ('ex2','pdf'));
do $$ begin if exists(select 1 from storage.buckets where id='weekly-mock-ex2' and public is distinct from false) then raise exception 'Private bucket required'; end if; end $$;
drop policy if exists weekly_mock_ex2_private on storage.objects;
create policy weekly_mock_ex2_private on storage.objects as restrictive for all to anon,authenticated using (bucket_id <> 'weekly-mock-ex2') with check (bucket_id <> 'weekly-mock-ex2');

create table if not exists public.weekly_mock_work (
  id uuid primary key,
  teacher_id uuid not null references public.teacher(id) on delete cascade,
  filename text not null check(length(filename) between 1 and 255),
  course text check(length(course)<=80),
  stage text not null default 'upload' check(stage in
    ('upload','inspect','review','confirm','blocked','closed','deleting')),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '14 days'
);
create index if not exists weekly_mock_work_owner on public.weekly_mock_work(teacher_id,updated_at desc);
create index if not exists weekly_mock_work_expiry on public.weekly_mock_work(expires_at);
alter table public.weekly_mock_work enable row level security;
revoke all on public.weekly_mock_work from public,anon,authenticated;
grant select,insert,update,delete on public.weekly_mock_work to service_role;

-- Approval consumes the work row atomically. Cleanup must first lock that same row.
create or replace function public.finish_weekly_mock_work() returns trigger
language plpgsql set search_path='' as $$
begin
  delete from public.weekly_mock_work w
    where w.teacher_id=new.teacher_id
      and w.id=left(split_part(new.source_path,'/',2),36)::uuid
      and new.source_path=w.teacher_id::text||'/'||w.id::text||'.zip'
      and w.stage='confirm' and w.expires_at>now();
  if not found then raise exception 'weekly mock work expired or unavailable' using errcode='P0001'; end if;
  return new;
end $$;
revoke all on function public.finish_weekly_mock_work() from public,anon,authenticated;
drop trigger if exists finish_weekly_mock_work on public.weekly_mock_material;
create trigger finish_weekly_mock_work after insert on public.weekly_mock_material
for each row when (new.source_format='ex2') execute function public.finish_weekly_mock_work();

-- A crashed job leaves a non-resumable claim. Retry it after two hours.
create or replace function public.claim_expired_weekly_mocks()
returns table(id uuid,teacher_id uuid) language sql set search_path='' as $$
  with candidates as (
    select w.id from public.weekly_mock_work w
    where w.expires_at<=now()
      and not exists(select from public.weekly_mock_material m
        where m.source_path=w.teacher_id::text||'/'||w.id::text||'.zip')
    order by w.expires_at limit 100 for update of w skip locked
  )
  update public.weekly_mock_work w set stage='deleting',expires_at=now()+interval '2 hours'
    from candidates c where w.id=c.id
    returning w.id,w.teacher_id;
$$;
revoke all on function public.claim_expired_weekly_mocks() from public,anon,authenticated;
grant execute on function public.claim_expired_weekly_mocks() to service_role;

-- Small server-generated projection, never indexed from user-provided JSON.
alter table public.weekly_mock_material add column if not exists catalog jsonb;
create index if not exists weekly_mock_catalog_order on public.weekly_mock_material(teacher_id,approved_at desc,id);
alter table public.weekly_mock_work add column if not exists origin text not null default 'unknown'
 check(origin in ('unknown','manual_upload','drive'));
-- Original EX2 kind is immutable. Existing half papers keep their slot.
create unique index if not exists weekly_mock_kind_slot on public.weekly_mock_material
  (teacher_id,lower(regexp_replace(course,'[[:space:]]+','','g')),
   (coalesce(document #>> '{material,kind}', 'half_mock')),paper_no,upper(form));

alter table public.weekly_mock_work
 add column if not exists preview_kind text check (preview_kind in ('half_mock','full_mock')),
 add column if not exists preview_no integer,
 add column if not exists preview_form text;
commit;
