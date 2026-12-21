begin;
create table if not exists public.course_online_vocab (
  test_id uuid primary key references public.vocab_test(id) on delete cascade,
  mode text not null check(mode in ('written','choice')),
  items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)>0),
  revision uuid not null default gen_random_uuid(),
  grading_rules text,
  published_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.course_online_attempt (
  test_id uuid references public.course_online_vocab(test_id) on delete cascade,
  student_id uuid references public.student(id) on delete cascade,
  revision integer not null default 1,
  answers jsonb not null check(jsonb_typeof(answers)='array'),
  status text not null check(status in ('draft','submitted','grading','failed','graded')),
  submitted_at timestamptz,
  lease uuid,
  updated_at timestamptz not null default now(),
  verdicts jsonb,
  primary key(test_id,student_id)
);
create index if not exists online_grading_queue on public.course_online_attempt(updated_at)
  where status in ('submitted','grading');
create table if not exists public.course_online_notice (
  test_id uuid references public.course_online_vocab(test_id) on delete cascade,
  student_id uuid references public.student(id) on delete cascade,
  status text not null check(status in ('sending','accepted','delivered','failed','unknown','skipped')),
  message_id text,
  updated_at timestamptz not null default now(),
  primary key(test_id,student_id)
);
alter table public.course_online_vocab enable row level security;
alter table public.course_online_attempt enable row level security;
alter table public.course_online_notice enable row level security;
revoke all on public.course_online_vocab,public.course_online_attempt,public.course_online_notice from public,anon,authenticated;
grant select,insert,update,delete on public.course_online_vocab,public.course_online_attempt,public.course_online_notice to service_role;

-- Serialize paper submissions, publishing and replacement against the same test.
create or replace function public.guard_online_vocab() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='vocab_test' then
    if old.is_active and not new.is_active and exists(select 1 from public.course_online_vocab where test_id=old.id and published_at is not null)
    then raise exception 'online_vocab_published'; end if;
    return new;
  end if;
  perform 1 from public.vocab_test where id=new.test_id and is_active for update;
  if not found then
    if tg_table_name='course_vocab_check' and tg_op='UPDATE' then return new; end if;
    raise exception 'inactive_vocab_test';
  end if;
  if tg_table_name='course_online_vocab' then
    if tg_op='UPDATE' and old.published_at is not null then raise exception 'online_vocab_locked'; end if;
    if exists(select 1 from public.course_vocab_check where test_id=new.test_id) then raise exception 'existing_vocab_result'; end if;
  elsif exists(select 1 from public.course_online_vocab where test_id=new.test_id and published_at is not null) then
    if tg_op='INSERT' then
      if not exists(select 1 from public.course_online_attempt where test_id=new.test_id and student_id=new.student_id and status='graded')
      then raise exception 'online_vocab_only'; end if;
    elsif new.marked_items is distinct from old.marked_items or new.online_rounds->0 is distinct from old.online_rounds->0 then
      raise exception 'first_grade_locked';
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_online_vocab() from public,anon,authenticated;
create trigger online_vocab_guard before insert or update on public.course_online_vocab for each row execute function public.guard_online_vocab();
create trigger online_vocab_check_guard before insert or update on public.course_vocab_check for each row execute function public.guard_online_vocab();
create trigger online_vocab_test_guard before update of is_active on public.vocab_test for each row execute function public.guard_online_vocab();

-- Finalization and the existing course result / retake queue commit together.
create or replace function public.finish_online_vocab() returns trigger language plpgsql set search_path='' as $$
declare
  questions jsonb;
  marks jsonb;
  first_round jsonb;
begin
  if old.status='graded' or new.status<>'graded' then return new; end if;
  select items into strict questions from public.course_online_vocab where test_id=new.test_id and published_at is not null;
  if new.verdicts is null or jsonb_array_length(new.verdicts)<>jsonb_array_length(questions)
    or exists(select 1 from jsonb_array_elements(new.verdicts) v where jsonb_typeof(v)<>'boolean')
  then raise exception 'invalid_verdicts'; end if;
  select jsonb_agg(jsonb_build_object('id',q->>'id','number',n,'missed',not ok) order by n),
         jsonb_agg(jsonb_build_object('id',q->>'id','word',q->>'retryWord','meaning',q->>'retryMeaning',
          'answer',case when jsonb_array_length(q->'options')>0
            then coalesce((q->'options')->>(nullif(new.answers->>(n-1),'')::integer-1),'')
            else new.answers->>(n-1) end,
          'verdict',case when ok then 'correct' else 'wrong' end) order by n)
  into marks,first_round from (
    select q,ord::int n,(new.verdicts->>(ord::int-1))::boolean ok from jsonb_array_elements(questions) with ordinality as parts(q,ord)
  ) s;
  insert into public.course_vocab_check(test_id,student_id,marked_items,online_rounds)
  values(new.test_id,new.student_id,marks,jsonb_build_array(first_round));
  return new;
end $$;
revoke all on function public.finish_online_vocab() from public,anon,authenticated;
create trigger online_vocab_finish after update of status on public.course_online_attempt for each row execute function public.finish_online_vocab();
commit;
