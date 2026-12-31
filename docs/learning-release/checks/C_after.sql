-- 5개 버전과 권한 전환 결과 확인. 데이터 변경 없음.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SELECT version,name FROM supabase_migrations.schema_migrations ORDER BY version;
-- Compare committed object state against recorded versions. Never infer that
-- a failed CLI exit means no change was committed.
WITH expected(v,n) AS (VALUES
 ('20261230170000','vocab_legacy_columns'),('20261230171000','homework_app_access'),
 ('20261230172000','learning_app_access'),('20261230173000','learning_client_permissions'),
 ('20261230174000','learning_app_cutover')),
-- Pin the complete pre-release ledger, excluding only the five reserved
-- versions. Same-name aliases, mixed profiles and extra rows must stop.
baseline AS (
 SELECT encode(sha256(convert_to(string_agg(version||':'||coalesce(name,'-'),',' ORDER BY version),'UTF8')),'hex') AS digest
 FROM supabase_migrations.schema_migrations WHERE version NOT IN (SELECT v FROM expected)
), profile AS (
 SELECT CASE
   WHEN digest='eddcac57c0385b70241a2893ef82e14e49ffbe4a17894c4fdfc82f4918673cba'
     AND to_regclass('public.exam_question_choice') IS NULL AND to_regclass('public.mock_exam_question_tag') IS NULL
     THEN 'dashboard_89'
   WHEN digest='b180e85168b1bd7814386c19225e5467792ed23b2be4793c98a4e1c69d2a37a0'
     AND to_regclass('public.exam_question_choice') IS NOT NULL AND to_regclass('public.mock_exam_question_tag') IS NOT NULL
     THEN 'main_158'
 END AS source_profile FROM baseline
), history AS (
 SELECT count(m.version) AS recorded, count(m.version) FILTER (WHERE m.name=e.n) AS exact
 FROM expected e LEFT JOIN supabase_migrations.schema_migrations m ON m.version=e.v
), objects AS (
 SELECT to_regprocedure('public.authenticate_student_qr(uuid,text,text,text,text,text)') AS qr,
 (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND
 (tablename,policyname) IN (('course_homework_sheet','homework_app_sheet'),('course_attempt','learning_scope'),
 ('message_log','learning_client_limit'))) AS prepared,
 (SELECT count(*) FROM (VALUES
 ('public.finish_and_scan_course_class_qr(text,text,text,text)'),
 ('public.login_and_scan_class_qr(text,text,text,text)')) AS a(sig) WHERE to_regprocedure(sig) IS NOT NULL) AS legacy,
 (SELECT count(*) FROM pg_attribute WHERE NOT attisdropped AND (attrelid,attname,atttypid) IN (
 ('public.vocab_word'::regclass,'example_sentence','text'::regtype),
 ('public.vocab_word'::regclass,'example_translation','text'::regtype),
 ('public.student_vocab_answer'::regclass,'retake_answer','text'::regtype),
 ('public.student_vocab_answer'::regclass,'retake_is_correct','boolean'::regtype),
 ('public.week_score'::regclass,'vocab_retake_correct','integer'::regtype))) AS vocabulary
)
SELECT source_profile,recorded,exact,prepared,legacy,vocabulary,qr IS NOT NULL AS qr_exists,
 CASE WHEN source_profile IS NULL
      OR (SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r')
         <> CASE source_profile WHEN 'dashboard_89' THEN 94 ELSE 96 END
      OR NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='public.course_notice_hold'::regclass
        AND attname='answer_version' AND atttypid='timestamptz'::regtype AND NOT attisdropped)
      THEN 'STOP_RECONCILE'
 WHEN recorded=0 AND prepared=0 AND legacy=2 AND qr IS NULL
  AND (SELECT count(*) FROM pg_trigger WHERE (tgrelid,tgname) IN
    (('public.course_notice_hold'::regclass,'capture_answer_version'),
     ('public.course_vocab_check'::regclass,'paper_vocab_submission_guard')) AND tgenabled IN ('O','A'))=2
  THEN 'BASELINE'
 WHEN recorded=5 AND exact=5 AND prepared=3 AND legacy=0 AND vocabulary=5 AND qr IS NOT NULL
  AND has_column_privilege('edunote_app','public.course_activity','state','SELECT')
  AND has_column_privilege('edunote_app','public.course_activity','staff_note','SELECT')
  AND has_column_privilege('edunote_app','public.course_notice_hold','answer_version','INSERT')
  AND NOT EXISTS (SELECT FROM pg_trigger WHERE (tgrelid,tgname) IN
    (('public.course_notice_hold'::regclass,'capture_answer_version'),
     ('public.course_vocab_check'::regclass,'paper_vocab_submission_guard')))
  AND NOT EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace
    AND relname IN ('course_online_attempt','course_online_vocab','course_online_notice')
    AND (has_any_column_privilege('edunote_app',oid,'INSERT,UPDATE')
      OR has_table_privilege('edunote_app',oid,'DELETE')))
  AND NOT exists (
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
  AND has_function_privilege('edunote_app',qr,'EXECUTE')
  AND NOT has_function_privilege('anon',qr,'EXECUTE')
  AND NOT has_function_privilege('authenticated',qr,'EXECUTE')
  AND NOT has_function_privilege('service_role',qr,'EXECUTE')
  AND EXISTS(SELECT FROM pg_proc p WHERE p.oid=qr AND p.prosecdef AND p.proowner<>'edunote_app'::regrole
    AND 'search_path=""'=ANY(p.proconfig))
 THEN 'CUTOVER' ELSE 'STOP_RECONCILE' END AS transition_state
 FROM history CROSS JOIN objects CROSS JOIN profile;
SELECT rolname,has_function_privilege(oid,
 'public.authenticate_student_qr(uuid,text,text,text,text,text)','EXECUTE') AS qr,
 has_function_privilege(oid,'public.portal_direct_login(text,text,text,text)','EXECUTE') AS portal,
 has_function_privilege(oid,'public.finish_course_class_qr(text,text,text,text)','EXECUTE') AS signup
 FROM pg_roles WHERE rolname IN ('anon','authenticated','edunote_app','service_role') ORDER BY 1;
SELECT pg_get_userbyid(proowner) AS owner,prosecdef,proconfig
FROM pg_proc WHERE oid='public.authenticate_student_qr(uuid,text,text,text,text,text)'::regprocedure;
SELECT has_column_privilege('edunote_app','public.course_homework_sheet','completed','UPDATE') AS homework,
 has_column_privilege('edunote_app','public.course_attempt','answers','INSERT') AS attempt,
 has_column_privilege('edunote_app','public.course_vocab_retry_notice','delivery_status','UPDATE') AS retry,
 has_column_privilege('edunote_app','public.course_vocab_check','marked_items','UPDATE') AS edit_first_grade;
SELECT r.rolname,c.relname FROM pg_class c CROSS JOIN pg_roles r
WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
 AND r.rolname IN ('anon','authenticated','edunote_app')
 AND (has_table_privilege(r.oid,c.oid,'TRUNCATE') OR
      (NOT c.relrowsecurity AND has_any_column_privilege(r.oid,c.oid,'SELECT')) OR
      (c.relname IN ('course_session','course_class_qr_draft') AND has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE')) OR
      (r.rolname<>'edunote_app' AND c.relname IN ('course_exam','course_attempt','course_vocab_check','course_online_attempt',
       'course_homework_sheet','course_homework_notice','course_membership','course_notice_hold')
       AND has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE')))
ORDER BY 1,2;
SELECT sig AS remaining_function FROM (VALUES
 ('public.finish_and_scan_course_class_qr(text,text,text,text)'),
 ('public.login_and_scan_class_qr(text,text,text,text)'),
 ('public.finish_online_vocab()'),
 ('public.guard_online_vocab()'),
 ('public.capture_answer_version()'),
 ('public.guard_paper_vocab_submission()'),
 ('public.record_vocab_retry_notice()'),
 ('public.snapshot_course_exam_recipients()'),
 ('public.sync_course_exam_dates(uuid,uuid,uuid)'),
 ('public.aggregate_attendance_notice()'),
 ('public.record_course_hold()'),
 ('public.correct_course_key(uuid,uuid,jsonb,jsonb)'),
 ('public.course_notice_recipients(uuid,text,uuid,uuid[],boolean,integer)'),
 ('public.claim_course_retry_notice(uuid,uuid)'),
 ('public.scan_lesson_attendance(text,uuid,text)'),
 ('public.scan_class_attendance(text,uuid)'),
 ('public.save_fixed_qr(uuid,uuid,text,text,boolean,boolean,time,time)'),
 ('public.edit_class_attendance(uuid,date,jsonb)'),
 ('public.claim_attendance_receipts()'),
 ('public.apply_attendance_receipts(jsonb)'),
 ('public.confirm_week_answer_draft(uuid,uuid,uuid,jsonb)'),
 ('public.start_exam_photo_job(uuid,uuid,uuid[])'),
 ('public.save_initial_exam_photo_grades(uuid,uuid,uuid,jsonb)'),
 ('public.save_course_learning_log(uuid,uuid,integer,boolean,text[],text[],text,jsonb)'),
 ('public.save_homework_sheet(uuid,uuid,integer,boolean,text[],text[],text)')) a(sig) WHERE to_regprocedure(sig) IS NOT NULL;
SELECT tab,trg FROM (VALUES
 ('public.course_notice_hold','capture_answer_version'),
 ('public.course_vocab_check','paper_vocab_submission_guard'),
 ('public.course_online_attempt','online_vocab_finish'),
 ('public.course_online_vocab','online_vocab_guard'),
 ('public.course_vocab_check','online_vocab_check_guard'),
 ('public.vocab_test','online_vocab_test_guard'),
 ('public.course_vocab_check','course_vocab_retry_notice_after_paper_insert'),
 ('public.course_vocab_check','course_vocab_retry_notice_after_grade'),
 ('public.course_exam','course_exam_snapshot_recipients'),
 ('public.class_student','course_exam_enrollment_date'),
 ('public.week','course_exam_week_date'),
 ('public.course_homework_notice','course_hold_sheet'),
 ('public.course_vocab_retry_notice','course_hold_words'),
 ('public.course_attempt','course_hold_exam'),
 ('public.attendance','course_hold_attendance'),
 ('public.course_activity','course_hold_activity'),
 ('public.attendance','attendance_notice_summary')) a(tab,trg) JOIN pg_trigger g ON g.tgrelid=to_regclass(tab) AND g.tgname=trg;
COMMIT;
