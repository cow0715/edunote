-- Read-only checks for course deployment and the production publication RPC.
with required(name) as (values
  ('public.course_activity'),
  ('public.course_attempt'),
  ('public.course_exam'),
  ('public.course_exam_recipient'),
  ('public.course_homework_notice'),
  ('public.course_homework_sheet'),
  ('public.course_membership'),
  ('public.course_session'),
  ('public.course_vocab_check'),
  ('public.course_vocab_retry_notice')
)
select name as requirement, to_regclass(name) is not null as ready from required
union all
select 'exam_question.concept_analysis', exists (
  select 1 from information_schema.columns where table_schema='public'
    and table_name='exam_question' and column_name='concept_analysis' and data_type='jsonb'
)
union all
select 'book_pdf_publish', exists (
  select 1 from pg_proc where pronamespace='public'::regnamespace and proname='book_pdf_publish'
);
