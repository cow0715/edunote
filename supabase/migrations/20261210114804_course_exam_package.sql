begin;
alter table public.course_exam
  add column if not exists package_name text,
  add column if not exists package_digest text,
  add column if not exists package_review jsonb;
create unique index if not exists course_exam_week_package
  on public.course_exam(week_id,package_name) where package_name is not null;
commit;
