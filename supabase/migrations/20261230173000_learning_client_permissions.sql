-- No data changes. Browser roles never need whole-table maintenance rights.
begin;
revoke truncate, references, trigger on
  public.attendance, public.class, public.class_period, public.class_student,
  public.clinic_attendance, public.clinic_enrollment, public.clinic_slot,
  public.concept_category, public.concept_tag, public.dev_compare_history,
  public.exam_bank, public.exam_bank_question, public.exam_bank_question_vocab,
  public.exam_question, public.exam_question_tag,
  public.message_log, public.mock_exam, public.mock_exam_ocr_job, public.mock_exam_question,
  public.mock_exam_report, public.mock_exam_result,
  public.mock_exam_student_answer, public.prompts, public.report_card, public.student,
  public.student_answer, public.student_vocab_answer, public.teacher, public.teacher_memos,
  public.vocab_collection, public.vocab_collection_item, public.vocab_test,
  public.vocab_test_item, public.vocab_variant_cache, public.vocab_word,
  public.vocab_word_variant, public.week, public.week_score
  from public, anon, authenticated;

-- The exported baseline omits dashboard policies installed separately on some
-- databases. Fill only missing reads. Fence public read policies independently.
-- Legacy auxiliary tables are absent on the 89-entry installation.
-- Do not create empty replacements or skip any other relation.
do $$
begin
  if to_regclass('public.exam_question_choice') is not null then
    alter table public.exam_question_choice enable row level security;
    revoke all on public.exam_question_choice from public, anon;
    revoke truncate, references, trigger on public.exam_question_choice from authenticated;
  end if;
  if to_regclass('public.mock_exam_question_tag') is not null then
    alter table public.mock_exam_question_tag enable row level security;
    revoke all on public.mock_exam_question_tag from public, anon;
    revoke truncate, references, trigger on public.mock_exam_question_tag from authenticated;
  end if;
end $$;
alter table public.dev_compare_history enable row level security;
alter table public.message_log enable row level security;
alter table public.teacher_memos enable row level security;
alter table public.prompts enable row level security;
revoke all on public.dev_compare_history, public.message_log, public.teacher_memos,
  public.prompts from public, anon;
revoke update, delete on public.message_log from authenticated;
revoke delete on public.prompts from authenticated;

do $$
declare
  scope record;
begin
  for scope in select * from (values
    ('teacher', 'auth_id=(select auth.uid())'),
    ('class', 'teacher_id in (select id from public.teacher where auth_id=(select auth.uid()) and approval_status=''approved'')'),
    ('student', 'teacher_id in (select id from public.teacher where auth_id=(select auth.uid()) and approval_status=''approved'')'),
    ('week', 'class_id in (select id from public.class)'),
    ('class_student', 'class_id in (select id from public.class) and student_id in (select id from public.student)'),
    ('attendance', 'class_id in (select id from public.class) and student_id in (select id from public.student)'),
    ('week_score', 'week_id in (select id from public.week) and student_id in (select id from public.student)'),
    ('exam_question', 'week_id in (select id from public.week)'),
    ('vocab_word', 'week_id in (select id from public.week)'),
    ('student_answer', 'week_score_id in (select id from public.week_score)'),
    ('student_vocab_answer', 'week_score_id in (select id from public.week_score)')
  ) as scopes(tbl,expr) loop
    execute format('create policy learning_owner_read_limit on public.%I as restrictive for select to authenticated using (%s)',scope.tbl,scope.expr);
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=scope.tbl
      and permissive='PERMISSIVE' and cmd in ('ALL','SELECT') and roles && array['authenticated','public']::name[]) then
      execute format('create policy learning_owner_read on public.%I for select to authenticated using (%s)',scope.tbl,scope.expr);
    end if;
  end loop;
end $$;

-- Preserve approved staff access through the authenticated dashboard.
-- Restrictive policies also bound pre-existing permissive client policies.
do $$
declare
  scope record;
begin
  for scope in select * from (values
    ('teacher_memos', 'teacher_id in (select id from public.teacher where auth_id=(select auth.uid()) and approval_status=''approved'') and student_id in (select id from public.student)'),
    ('message_log', 'student_id in (select id from public.student) and (week_id is null or week_id in (select id from public.week))'),
    ('dev_compare_history', 'teacher_id in (select id from public.teacher where auth_id=(select auth.uid()) and approval_status=''approved'')'),
    ('prompts', 'exists (select 1 from public.teacher where auth_id=(select auth.uid()) and approval_status=''approved'')'),
    ('exam_question_choice', 'exam_question_id in (select id from public.exam_question)')
  ) as scopes(tbl,expr) loop
    if scope.tbl='exam_question_choice' and to_regclass('public.exam_question_choice') is null then
      continue;
    end if;
    execute format('create policy learning_client_limit on public.%I as restrictive for all to authenticated using (%s) with check (%s)',scope.tbl,scope.expr,scope.expr);
    if not exists(select 1 from pg_policies where schemaname='public' and tablename=scope.tbl
      and permissive='PERMISSIVE' and roles && array['authenticated','public']::name[]) then
      execute format('create policy learning_client_owner on public.%I for all to authenticated using (%s) with check (%s)',scope.tbl,scope.expr,scope.expr);
    end if;
  end loop;
end $$;
commit;
