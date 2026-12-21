-- Preview only. Recording the decision and its notice share the grading transaction.
create table if not exists public.course_vocab_retry_notice (
  test_id uuid not null,
  student_id uuid not null,
  round_number integer not null check (round_number > 0),
  message text not null,
  created_at timestamptz not null default now(),
  primary key (test_id, student_id),
  foreign key (test_id, student_id) references public.course_vocab_check(test_id, student_id) on delete cascade
);
alter table public.course_vocab_retry_notice enable row level security;
revoke all on public.course_vocab_retry_notice from public, anon, authenticated;
grant select, insert on public.course_vocab_retry_notice to service_role;

create or replace function public.record_vocab_retry_notice()
returns trigger language plpgsql set search_path = '' as $$
declare
  n integer := jsonb_array_length(new.online_rounds);
  total integer;
  correct integer;
  finalized integer;
begin
  if n = 0 then return new; end if;
  select count(*), count(*) filter (where item->>'verdict' = 'correct'),
         count(*) filter (where item->>'verdict' in ('correct','wrong'))
    into total, correct, finalized
    from jsonb_array_elements(new.online_rounds->(n-1)) item;
  if total = 0 or finalized <> total then return new; end if;
  -- Online test requires 90%, subsequent wrong-only rounds require 100%.
  if (n = 1 and correct * 10 >= total * 9) or correct = total then return new; end if;
  insert into public.course_vocab_retry_notice(test_id,student_id,round_number,message)
    select t.id,new.student_id,n,
      format('%s 재시험 안내%s채점이 완료되었습니다. 틀린 단어 %s개를 복습한 뒤 EduNote의 단어 탭에서 재시험을 시작해 주세요.',
             t.title,chr(10),total-correct)
    from public.vocab_test t where t.id = new.test_id and t.is_active
    on conflict (test_id,student_id) do nothing;
  return new;
end;
$$;
revoke all on function public.record_vocab_retry_notice() from public, anon, authenticated;
create trigger course_vocab_retry_notice_after_grade
after update of online_rounds on public.course_vocab_check
for each row when (old.online_rounds is distinct from new.online_rounds)
execute function public.record_vocab_retry_notice();
