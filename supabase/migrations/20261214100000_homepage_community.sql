-- Private by default. Visitors can only read a moderated projection, never owner IDs or photos.
create table if not exists public.homepage_question (
  id uuid primary key default gen_random_uuid(),
  owner_key text not null,
  category text not null check (category in ('학습','교재','수업','기타')),
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null check (length(trim(body)) between 1 and 2500),
  photo text check (photo ~ '^[0-9a-f-]{36}[.]webp$'),
  requested_public boolean not null default false,
  published boolean not null default false,
  answer text check (length(trim(answer)) between 1 and 4000),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check (not published or (requested_public and answer is not null))
);
create index if not exists homepage_question_owner on public.homepage_question(owner_key,created_at desc);
create index if not exists homepage_question_created on public.homepage_question(created_at desc);
alter table public.homepage_question enable row level security;
revoke all on public.homepage_question from public,anon,authenticated;
grant select(id,category,title,body,photo,requested_public,published,answer,created_at,answered_at),
  update(answer,answered_at,published),delete on public.homepage_question to authenticated;
grant select,insert,delete on public.homepage_question to service_role;
drop policy if exists homepage_moderate on public.homepage_question;
create policy homepage_moderate on public.homepage_question for all to authenticated
using (exists(select 1 from public.homepage_editor where auth_id=(select auth.uid())))
with check (exists(select 1 from public.homepage_editor where auth_id=(select auth.uid())));

create or replace function public.homepage_answers()
returns table(id uuid,category text,title text,body text,answer text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
  select q.id,q.category,q.title,q.body,q.answer,q.created_at
  from public.homepage_question q
  where q.published and q.requested_public and q.answer is not null
  order by q.created_at desc
$$;
revoke all on function public.homepage_answers() from public;
grant execute on function public.homepage_answers() to anon,authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types) values
('homepage-files','homepage-files',false,10485760,array['application/pdf','audio/mpeg']),
('homepage-inquiries','homepage-inquiries',false,2097152,array['image/webp'])
on conflict (id) do nothing;
drop policy if exists homepage_files_insert on storage.objects;
create policy homepage_files_insert on storage.objects for insert to authenticated
with check (bucket_id='homepage-files' and name ~ '^[a-f0-9-]{36}[.](pdf|mp3)$'
 and exists(select 1 from public.homepage_editor where auth_id=(select auth.uid())));
drop policy if exists homepage_files_staff on storage.objects;
create policy homepage_files_staff on storage.objects for select to authenticated
using (bucket_id in ('homepage-files','homepage-inquiries')
 and exists(select 1 from public.homepage_editor where auth_id=(select auth.uid())));
drop policy if exists homepage_files_live on storage.objects;
create policy homepage_files_live on storage.objects for select to anon,authenticated
using (bucket_id='homepage-files' and exists(
  select 1 from public.homepage_document d, lateral jsonb_array_elements(d.body->'blocks') b
  where d.kind='public' and b->>'section' in ('resource','notice') and b->>'visible'='true'
  and b->'fields'->>'file'=storage.objects.name
));
