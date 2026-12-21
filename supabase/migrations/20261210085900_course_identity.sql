create table if not exists public.course_session (
  token_hash text primary key,
  kakao_id text not null,
  expires_at timestamptz not null
);
create table if not exists public.course_membership (
  id uuid primary key default gen_random_uuid(),
  student_id uuid unique references public.student(id) on delete cascade,
  class_id uuid references public.class(id) on delete cascade,
  kakao_id text,
  invite_hash text unique,
  invite_expires timestamptz,
  check ((student_id is null) <> (class_id is null)),
  unique (class_id, kakao_id)
);
create unique index if not exists course_one_student_per_account on public.course_membership(kakao_id) where student_id is not null;
create index if not exists course_session_expiry on public.course_session(expires_at);
alter table public.course_session enable row level security;
alter table public.course_membership enable row level security;
revoke all on public.course_session, public.course_membership from public, anon, authenticated;
grant select, insert, update, delete on public.course_session, public.course_membership to service_role;
