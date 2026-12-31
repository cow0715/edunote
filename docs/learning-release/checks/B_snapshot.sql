-- Full scan. Only use during a write freeze with sufficient capacity.
-- Same DB, role and settings on both runs. Export the result set as CSV.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SET LOCAL DateStyle = 'ISO, YMD';
SET LOCAL statement_timeout = '120s';
SET LOCAL lock_timeout = '3s';
SET LOCAL row_security = off;
WITH summary AS (
 SELECT 'ask_oauth_state' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."ask_oauth_state" AS r) AS x
 UNION ALL
 SELECT 'assistant_account' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."assistant_account" AS r) AS x
 UNION ALL
 SELECT 'attendance' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."attendance" AS r) AS x
 UNION ALL
 SELECT 'attendance_delivery' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."attendance_delivery" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_batch' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_batch" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_bundle' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_bundle" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_bundle_file' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_bundle_file" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_cost_control' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_cost_control" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_document' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_document" AS r) AS x
 UNION ALL
 SELECT 'book_pdf_unit' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."book_pdf_unit" AS r) AS x
 UNION ALL
 SELECT 'class' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."class" AS r) AS x
 UNION ALL
 SELECT 'class_period' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."class_period" AS r) AS x
 UNION ALL
 SELECT 'class_student' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."class_student" AS r) AS x
 UNION ALL
 SELECT 'clinic_attendance' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."clinic_attendance" AS r) AS x
 UNION ALL
 SELECT 'clinic_enrollment' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."clinic_enrollment" AS r) AS x
 UNION ALL
 SELECT 'clinic_slot' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."clinic_slot" AS r) AS x
 UNION ALL
 SELECT 'concept_category' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."concept_category" AS r) AS x
 UNION ALL
 SELECT 'concept_tag' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."concept_tag" AS r) AS x
 UNION ALL
 SELECT 'cost_claude_report' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."cost_claude_report" AS r) AS x
 UNION ALL
 SELECT 'cost_entry' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."cost_entry" AS r) AS x
 UNION ALL
 SELECT 'cost_provider_snapshot' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."cost_provider_snapshot" AS r) AS x
 UNION ALL
 SELECT 'cost_usage_event' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."cost_usage_event" AS r) AS x
 UNION ALL
 SELECT 'course_activity' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_activity" AS r) AS x
 UNION ALL
 SELECT 'course_attempt' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_attempt" AS r) AS x
 UNION ALL
 SELECT 'course_class_qr' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_class_qr" AS r) AS x
 UNION ALL
 SELECT 'course_class_qr_draft' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_class_qr_draft" AS r) AS x
 UNION ALL
 SELECT 'course_contact_challenge' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_contact_challenge" AS r) AS x
 UNION ALL
 SELECT 'course_contact_link' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_contact_link" AS r) AS x
 UNION ALL
 SELECT 'course_exam' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_exam" AS r) AS x
 UNION ALL
 SELECT 'course_exam_recipient' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_exam_recipient" AS r) AS x
 UNION ALL
 SELECT 'course_family_review' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_family_review" AS r) AS x
 UNION ALL
 SELECT 'course_guardian_session' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_guardian_session" AS r) AS x
 UNION ALL
 SELECT 'course_homework_notice' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_homework_notice" AS r) AS x
 UNION ALL
 SELECT 'course_homework_sheet' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_homework_sheet" AS r) AS x
 UNION ALL
 SELECT 'course_membership' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_membership" AS r) AS x
 UNION ALL
 SELECT 'course_notice_hold' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_notice_hold" AS r) AS x
 UNION ALL
 SELECT 'course_notice_settings' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_notice_settings" AS r) AS x
 UNION ALL
 SELECT 'course_online_attempt' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_online_attempt" AS r) AS x
 UNION ALL
 SELECT 'course_online_notice' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_online_notice" AS r) AS x
 UNION ALL
 SELECT 'course_online_vocab' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_online_vocab" AS r) AS x
 UNION ALL
 SELECT 'course_session' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_session" AS r) AS x
 UNION ALL
 SELECT 'course_sms_limit' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_sms_limit" AS r) AS x
 UNION ALL
 SELECT 'course_vocab_check' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_vocab_check" AS r) AS x
 UNION ALL
 SELECT 'course_vocab_retry_notice' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_vocab_retry_notice" AS r) AS x
 UNION ALL
 SELECT 'course_week_extra' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."course_week_extra" AS r) AS x
 UNION ALL
 SELECT 'dev_compare_history' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."dev_compare_history" AS r) AS x
 UNION ALL
 SELECT 'exam_bank' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_bank" AS r) AS x
 UNION ALL
 SELECT 'exam_bank_question' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_bank_question" AS r) AS x
 UNION ALL
 SELECT 'exam_bank_question_vocab' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_bank_question_vocab" AS r) AS x
 UNION ALL
 SELECT 'exam_photo_event' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_photo_event" AS r) AS x
 UNION ALL
 SELECT 'exam_photo_job' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_photo_job" AS r) AS x
 UNION ALL
 SELECT 'exam_photo_job_item' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_photo_job_item" AS r) AS x
 UNION ALL
 SELECT 'exam_question' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_question" AS r) AS x
 UNION ALL
 SELECT 'exam_question_choice' AS table_name, x.row_count, x.fingerprint
 FROM XMLTABLE('/table/row' PASSING CASE WHEN to_regclass('public.exam_question_choice') IS NULL
   THEN xmlparse(document '<table/>')
   ELSE query_to_xml($snapshot$
 SELECT count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_question_choice" AS r) AS x
   $snapshot$,false,false,'') END
   COLUMNS row_count bigint, fingerprint text) x
 UNION ALL
 SELECT 'exam_question_tag' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."exam_question_tag" AS r) AS x
 UNION ALL
 SELECT 'homepage_ask_session' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_ask_session" AS r) AS x
 UNION ALL
 SELECT 'homepage_course_post' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_course_post" AS r) AS x
 UNION ALL
 SELECT 'homepage_document' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_document" AS r) AS x
 UNION ALL
 SELECT 'homepage_editor' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_editor" AS r) AS x
 UNION ALL
 SELECT 'homepage_history' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_history" AS r) AS x
 UNION ALL
 SELECT 'homepage_media' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_media" AS r) AS x
 UNION ALL
 SELECT 'homepage_question' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."homepage_question" AS r) AS x
 UNION ALL
 SELECT 'kakao_operational_delivery' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."kakao_operational_delivery" AS r) AS x
 UNION ALL
 SELECT 'kakao_operational_token' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."kakao_operational_token" AS r) AS x
 UNION ALL
 SELECT 'kakao_unlink_job' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."kakao_unlink_job" AS r) AS x
 UNION ALL
 SELECT 'message_log' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."message_log" AS r) AS x
 UNION ALL
 SELECT 'mock_exam' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam" AS r) AS x
 UNION ALL
 SELECT 'mock_exam_ocr_job' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_ocr_job" AS r) AS x
 UNION ALL
 SELECT 'mock_exam_question' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_question" AS r) AS x
 UNION ALL
 SELECT 'mock_exam_question_tag' AS table_name, x.row_count, x.fingerprint
 FROM XMLTABLE('/table/row' PASSING CASE WHEN to_regclass('public.mock_exam_question_tag') IS NULL
   THEN xmlparse(document '<table/>')
   ELSE query_to_xml($snapshot$
 SELECT count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_question_tag" AS r) AS x
   $snapshot$,false,false,'') END
   COLUMNS row_count bigint, fingerprint text) x
 UNION ALL
 SELECT 'mock_exam_report' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_report" AS r) AS x
 UNION ALL
 SELECT 'mock_exam_result' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_result" AS r) AS x
 UNION ALL
 SELECT 'mock_exam_student_answer' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."mock_exam_student_answer" AS r) AS x
 UNION ALL
 SELECT 'pdf_batch_request_cost' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."pdf_batch_request_cost" AS r) AS x
 UNION ALL
 SELECT 'pdf_import_checkpoint' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."pdf_import_checkpoint" AS r) AS x
 UNION ALL
 SELECT 'pdf_import_job' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."pdf_import_job" AS r) AS x
 UNION ALL
 SELECT 'portal_test_account' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."portal_test_account" AS r) AS x
 UNION ALL
 SELECT 'prompts' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."prompts" AS r) AS x
 UNION ALL
 SELECT 'report_card' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."report_card" AS r) AS x
 UNION ALL
 SELECT 'staff_kakao' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."staff_kakao" AS r) AS x
 UNION ALL
 SELECT 'staff_link_request' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."staff_link_request" AS r) AS x
 UNION ALL
 SELECT 'student' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."student" AS r) AS x
 UNION ALL
 SELECT 'student_answer' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."student_answer" AS r) AS x
 UNION ALL
 SELECT 'student_vocab_answer' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r) - (CASE WHEN to_jsonb(r)->'retake_answer'='null'::jsonb THEN ARRAY['retake_answer'] ELSE ARRAY[]::text[] END) - (CASE WHEN to_jsonb(r)->'retake_is_correct'='null'::jsonb THEN ARRAY['retake_is_correct'] ELSE ARRAY[]::text[] END))::text,'UTF8')),'hex') AS h FROM public."student_vocab_answer" AS r) AS x
 UNION ALL
 SELECT 'teacher' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."teacher" AS r) AS x
 UNION ALL
 SELECT 'teacher_memos' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."teacher_memos" AS r) AS x
 UNION ALL
 SELECT 'vocab_collection' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_collection" AS r) AS x
 UNION ALL
 SELECT 'vocab_collection_item' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_collection_item" AS r) AS x
 UNION ALL
 SELECT 'vocab_test' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_test" AS r) AS x
 UNION ALL
 SELECT 'vocab_test_item' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_test_item" AS r) AS x
 UNION ALL
 SELECT 'vocab_variant_cache' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_variant_cache" AS r) AS x
 UNION ALL
 SELECT 'vocab_word' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r) - (CASE WHEN to_jsonb(r)->'example_sentence'='null'::jsonb THEN ARRAY['example_sentence'] ELSE ARRAY[]::text[] END) - (CASE WHEN to_jsonb(r)->'example_translation'='null'::jsonb THEN ARRAY['example_translation'] ELSE ARRAY[]::text[] END))::text,'UTF8')),'hex') AS h FROM public."vocab_word" AS r) AS x
 UNION ALL
 SELECT 'vocab_word_variant' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."vocab_word_variant" AS r) AS x
 UNION ALL
 SELECT 'week' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."week" AS r) AS x
 UNION ALL
 SELECT 'week_answer_draft' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r))::text,'UTF8')),'hex') AS h FROM public."week_answer_draft" AS r) AS x
 UNION ALL
 SELECT 'week_score' AS table_name,count(*) AS row_count,
 encode(sha256(convert_to(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),''),'UTF8')),'hex') AS fingerprint
 FROM (SELECT encode(sha256(convert_to((to_jsonb(r) - (CASE WHEN to_jsonb(r)->'vocab_retake_correct'='null'::jsonb THEN ARRAY['vocab_retake_correct'] ELSE ARRAY[]::text[] END))::text,'UTF8')),'hex') AS h FROM public."week_score" AS r) AS x
) SELECT * FROM summary ORDER BY table_name;
COMMIT;
