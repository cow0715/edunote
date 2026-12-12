begin;

-- The student/assistant portal uses opaque server sessions. None of these
-- records (including the answer key) is available through public Data API roles.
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
create table if not exists public.course_exam (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.week(id) on delete cascade,
  title text not null,
  items jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) in (12,45)),
  results_public boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists public.course_attempt (
  exam_id uuid not null references public.course_exam(id) on delete cascade,
  student_id uuid not null references public.student(id) on delete cascade,
  answers jsonb not null,
  submitted_at timestamptz not null default now(),
  primary key (exam_id, student_id)
);
create table if not exists public.course_activity (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.week(id) on delete cascade,
  kind text not null check (kind in ('material','homework','makeup','question')),
  title text not null,
  url text,
  student_id uuid references public.student(id) on delete cascade,
  response text,
  state text not null default 'open' check (state in ('open','submitted','confirmed','revise')),
  staff_note text,
  followups integer not null default 0 check (followups between 0 and 2),
  updated_at timestamptz not null default now(),
  check ((kind = 'material') = (student_id is null))
);
create table if not exists public.course_vocab_check (
  test_id uuid not null references public.vocab_test(id) on delete cascade,
  student_id uuid not null references public.student(id) on delete cascade,
  marked_items jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (test_id, student_id)
);
alter table public.course_vocab_check enable row level security;
revoke all on public.course_vocab_check from public, anon, authenticated;
grant select,insert,update,delete on public.course_vocab_check to service_role;

create index if not exists course_exam_week on public.course_exam(week_id);
create index if not exists course_activity_week on public.course_activity(week_id);
create index if not exists course_session_expiry on public.course_session(expires_at);
alter table public.course_session enable row level security;
alter table public.course_membership enable row level security;
alter table public.course_exam enable row level security;
alter table public.course_attempt enable row level security;
alter table public.course_activity enable row level security;
revoke all on public.course_session, public.course_membership, public.course_exam,
  public.course_attempt, public.course_activity from public, anon, authenticated;
grant select,insert,update,delete on public.course_session, public.course_membership,
  public.course_exam, public.course_attempt, public.course_activity to service_role;

-- Anonymous reports already resolve a scoped token on the server. Keep those
-- reports accessible while closing anonymous access to the underlying roster.
do $$
declare rel text;
begin
  foreach rel in array array['student','class_student','class','week','week_score','attendance',
    'student_answer','student_vocab_answer','exam_question','vocab_word']
  loop
    execute format('create policy course_deny_anonymous on public.%I as restrictive for all to anon using (false) with check (false)', rel);
    execute format('create policy course_require_staff on public.%I as restrictive for all to authenticated using (exists (select 1 from public.teacher t where t.auth_id = (select auth.uid()) and t.approval_status = ''approved''))', rel);
  end loop;
end $$;
-- Staff invitations and approval changes are issued by the service role.
-- Self-service teacher signup must always start pending and non-admin.
create policy course_teacher_signup on public.teacher as restrictive for insert to authenticated
  with check (auth_id = (select auth.uid()) and approval_status = 'pending' and not is_admin);
revoke update on public.teacher from public, anon, authenticated;
grant update (name, academy_name, academy_english_name, academy_address, academy_phone, director_name)
  on public.teacher to authenticated;
create policy course_protect_files on storage.objects as restrictive for all to anon, authenticated
  using (bucket_id not in ('backup','exam-pdf-temp','exam-photos','vocab-photos','pdf-import-sources','answer-sheets')
    or exists (select 1 from public.teacher where auth_id = (select auth.uid()) and approval_status = 'approved'));
commit;
