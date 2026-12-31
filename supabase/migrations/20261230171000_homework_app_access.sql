-- Permissions only. Homework decisions and transaction boundaries live in the server app.
begin;
do $$
begin
  if exists (select from pg_class where oid in (
      'public.course_homework_sheet'::regclass, 'public.course_homework_notice'::regclass, 'public.course_activity'::regclass)
      and not relrowsecurity)
    or exists (select from pg_roles where rolname='edunote_app'
      and (rolsuper or rolbypassrls or rolcreaterole or rolcreatedb)) then
    raise exception 'Unsafe application role or missing row security';
  end if;
end $$;
grant select (id, week_id, student_id, submitted, checks, revision, completed, remaining),
  insert (week_id, student_id, submitted, completed, remaining),
  update (submitted, completed, remaining, checks, revision)
  on public.course_homework_sheet to edunote_app;
grant select (id, sheet_id, revision, status), insert (sheet_id, revision, stage, items), update (status)
  on public.course_homework_notice to edunote_app;
grant insert (week_id, student_id, kind, title) on public.course_activity to edunote_app;

-- week, class_student and student are already restricted to the approved owner by RLS.
create policy homework_app_sheet on public.course_homework_sheet for all to edunote_app
  using (exists (select 1 from public.week w join public.student s on s.id=course_homework_sheet.student_id
    where w.id=course_homework_sheet.week_id))
  with check (exists (select 1 from public.week w join public.class_student cs on cs.class_id=w.class_id
    where w.id=course_homework_sheet.week_id and cs.student_id=course_homework_sheet.student_id and cs.left_at is null));
create policy homework_app_notice_read on public.course_homework_notice for select to edunote_app
  using (exists (select 1 from public.course_homework_sheet h where h.id=sheet_id));
create policy homework_app_notice_add on public.course_homework_notice for insert to edunote_app
  with check (exists (select 1 from public.course_homework_sheet h
    where h.id=sheet_id and h.revision=course_homework_notice.revision));
create policy homework_app_notice_replace on public.course_homework_notice for update to edunote_app
  using (status='pending' and exists (select 1 from public.course_homework_sheet h where h.id=sheet_id))
  with check (status='superseded' and exists (select 1 from public.course_homework_sheet h where h.id=sheet_id));
create policy homework_app_question on public.course_activity for insert to edunote_app
  with check (kind='question' and exists (select 1 from public.course_homework_sheet h
    where h.week_id=course_activity.week_id and h.student_id=course_activity.student_id));
commit;
