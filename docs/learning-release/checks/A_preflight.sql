-- 검토용. 승인된 읽기 전용 연결에서만 사용. 전체 이력과 기준 파일을 대조한다.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;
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
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin
FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role','edunote_app') ORDER BY rolname;
SELECT pg_get_userbyid(roleid) AS inherited_role, pg_get_userbyid(member) AS member_role
FROM pg_auth_members WHERE member='edunote_app'::regrole OR roleid='edunote_app'::regrole;
WITH wanted(tbl,col,typ,optional) AS (VALUES
 ('student','share_token','uuid',false),
 ('exam_photo_job_item','finalized_grade_version','jsonb',false),
 ('vocab_word','example_sentence','text',true),
 ('vocab_word','example_translation','text',true),
 ('student_vocab_answer','retake_answer','text',true),
 ('student_vocab_answer','retake_is_correct','boolean',true),
 ('week_score','vocab_retake_correct','integer',true))
SELECT w.tbl,w.col,w.typ AS expected, format_type(a.atttypid,a.atttypmod) AS actual,
 CASE WHEN to_regclass('public.'||w.tbl) IS NULL THEN 'STOP'
      WHEN a.attname IS NULL AND optional THEN 'ADD_IN_01'
      WHEN a.attname IS NULL OR a.atttypid<>to_regtype(w.typ) THEN 'STOP'
      WHEN w.col='finalized_grade_version' AND a.attnotnull THEN 'STOP'
      ELSE 'OK' END AS result
FROM wanted w LEFT JOIN pg_attribute a ON a.attrelid=to_regclass('public.'||w.tbl)
 AND a.attname=w.col AND NOT a.attisdropped ORDER BY 1,2;
SELECT sig,to_regprocedure(sig) IS NOT NULL AS present FROM (VALUES
 ('public.finish_course_class_qr(text,text,text,text)'),
 ('public.portal_direct_login(text,text,text,text)'),
 ('public.finish_and_scan_course_class_qr(text,text,text,text)'),
 ('public.login_and_scan_class_qr(text,text,text,text)'),
 ('public.authenticate_student_qr(uuid,text,text,text,text,text)')) AS a(sig);
SELECT tablename,policyname,roles,cmd,permissive,qual,with_check
FROM pg_policies WHERE schemaname='public' ORDER BY 1,2;
COMMIT;
