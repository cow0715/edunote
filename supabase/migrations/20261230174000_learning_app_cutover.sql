-- Coordinated cutover only. Drain legacy writers before enabling the app version.
-- No CASCADE, data rewrites, replay, queue processing or scheduled jobs.
begin;
-- Stop before retiring legacy writers when the preparation steps were missed.
do $$
begin
  if exists (
    select from pg_class c where c.relnamespace='public'::regnamespace
      and c.relname in ('prompts','dev_compare_history')
      and (not c.relrowsecurity
        or has_any_column_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
        or has_table_privilege('anon',c.oid,'DELETE,TRUNCATE,TRIGGER')
        or has_table_privilege('authenticated',c.oid,'TRUNCATE,REFERENCES,TRIGGER')
        or (c.relname='prompts' and has_table_privilege('authenticated',c.oid,'DELETE'))
        or not exists (select from pg_policies p where p.schemaname='public' and p.tablename=c.relname
          and p.policyname='learning_client_limit' and p.permissive='RESTRICTIVE'
          and p.cmd='ALL' and 'authenticated'=any(p.roles)))
  )
    or not has_column_privilege('edunote_app','public.course_homework_sheet','completed','UPDATE')
    or not exists (select 1 from information_schema.columns where table_schema='public'
      and table_name='course_notice_hold' and column_name='answer_version' and data_type='timestamp with time zone')
    or not has_column_privilege('edunote_app','public.course_attempt','answers','INSERT')
    or not has_column_privilege('edunote_app','public.course_vocab_retry_notice','delivery_status','UPDATE')
    or not exists (select 1 from pg_policies where schemaname='public'
      and tablename='course_homework_sheet' and policyname='homework_app_sheet')
    or not exists (select 1 from pg_policies where schemaname='public'
      and tablename='course_attempt' and policyname='learning_scope' and permissive='RESTRICTIVE')
    or (to_regclass('public.message_log') is not null and not exists (select 1 from pg_policies
      where schemaname='public' and tablename='message_log' and policyname='learning_client_limit'))
    or exists (select 1 from pg_roles where rolname='edunote_app' and (rolsuper or rolbypassrls))
  then raise exception 'Learning application permissions are not ready'; end if;
end $$;
-- Only the identity boundary runs with owner privileges. No attendance,
-- assignment, notification or parent login capability is granted to this role.
drop function if exists public.finish_and_scan_course_class_qr(text,text,text,text);
drop function if exists public.login_and_scan_class_qr(text,text,text,text);
revoke all on function public.finish_course_class_qr(text,text,text,text),
  public.portal_direct_login(text,text,text,text) from public,anon,authenticated,edunote_app;

create function public.authenticate_student_qr(p_class uuid,p_token text,p_draft text,p_kakao text,p_session text,p_phone text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  result jsonb;
  login_status text;
  sid uuid;
begin
  if p_kakao is null or p_session is null or not exists (
    select 1 from public.course_class_qr q
    join public.class c on c.id=q.class_id
    join public.teacher t on t.id=c.teacher_id
    where q.class_id=p_class and q.token=p_token and q.expires_at>now()
      and t.auth_id=auth.uid() and t.approval_status='approved' and c.archived_at is null and c.learning_mode='csat'
    for share of q
  ) then raise exception 'Invalid student QR context'; end if;
  if p_draft is not null then
    select public.finish_course_class_qr(p_draft,p_kakao,p_phone,p_session) into result;
    if result->>'status' in ('linked','existing') and (result->>'class')::uuid is distinct from p_class
      then raise exception 'QR class changed'; end if;
    return result;
  end if;
  login_status := public.portal_direct_login('student',p_kakao,p_session,p_phone);
  if login_status is distinct from 'linked' then return jsonb_build_object('status',login_status); end if;
  select student_id into strict sid from public.course_membership
    where kakao_id=p_kakao and student_id is not null for share;
  return jsonb_build_object('status','linked','student',sid);
end;
$$;
revoke all on function public.authenticate_student_qr(uuid,text,text,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.authenticate_student_qr(uuid,text,text,text,text,text) to edunote_app;
drop trigger if exists capture_answer_version on public.course_notice_hold;
drop function if exists public.capture_answer_version();
drop trigger if exists paper_vocab_submission_guard on public.course_vocab_check;
drop function if exists public.guard_paper_vocab_submission();
drop trigger if exists online_vocab_finish on public.course_online_attempt;
drop trigger if exists online_vocab_guard on public.course_online_vocab;
drop trigger if exists online_vocab_check_guard on public.course_vocab_check;
drop trigger if exists online_vocab_test_guard on public.vocab_test;
drop trigger if exists course_vocab_retry_notice_after_paper_insert on public.course_vocab_check;
drop trigger if exists course_vocab_retry_notice_after_grade on public.course_vocab_check;
drop trigger if exists course_exam_snapshot_recipients on public.course_exam;
drop trigger if exists course_exam_enrollment_date on public.class_student;
drop trigger if exists course_exam_week_date on public.week;
drop trigger if exists course_hold_sheet on public.course_homework_notice;
drop trigger if exists course_hold_words on public.course_vocab_retry_notice;
drop trigger if exists course_hold_exam on public.course_attempt;
drop trigger if exists course_hold_attendance on public.attendance;
drop trigger if exists course_hold_activity on public.course_activity;
drop trigger if exists attendance_notice_summary on public.attendance;
drop function if exists public.finish_online_vocab();
drop function if exists public.guard_online_vocab();
drop function if exists public.record_vocab_retry_notice();
drop function if exists public.snapshot_course_exam_recipients();
drop function if exists public.sync_course_exam_dates(uuid,uuid,uuid);
drop function if exists public.aggregate_attendance_notice();
drop function if exists public.record_course_hold();
drop function if exists public.correct_course_key(uuid,uuid,jsonb,jsonb);
drop function if exists public.course_notice_recipients(uuid,text,uuid,uuid[],boolean,integer);
drop function if exists public.claim_course_retry_notice(uuid,uuid);
drop function if exists public.scan_lesson_attendance(text,uuid,text);
drop function if exists public.scan_class_attendance(text,uuid);
drop function if exists public.save_fixed_qr(uuid,uuid,text,text,boolean,boolean,time,time);
drop function if exists public.edit_class_attendance(uuid,date,jsonb);
drop function if exists public.claim_attendance_receipts();
drop function if exists public.apply_attendance_receipts(jsonb);
drop function if exists public.confirm_week_answer_draft(uuid,uuid,uuid,jsonb);
drop function if exists public.start_exam_photo_job(uuid,uuid,uuid[]);
drop function if exists public.save_initial_exam_photo_grades(uuid,uuid,uuid,jsonb);
drop function if exists public.save_course_learning_log(uuid,uuid,integer,boolean,text[],text[],text,jsonb);
drop function if exists public.save_homework_sheet(uuid,uuid,integer,boolean,text[],text[],text);
commit;
