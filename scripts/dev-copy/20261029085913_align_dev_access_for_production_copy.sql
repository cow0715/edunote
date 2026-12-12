-- Development-only: align production policies before copying real data.
-- Normal migration application is a no-op. Explicit opt-in is required, only on edunote-dev.
-- Never set edunote.target_project_ref on the production project.
DO $dev_access$
DECLARE r record; role_name text; was_allowed boolean; allowed_roles text[];
BEGIN
 IF current_setting('edunote.target_project_ref',true) IS DISTINCT FROM 'otlyfjciikngdoazjusq' THEN
  RAISE NOTICE 'Skipping development-only access alignment'; RETURN;
 END IF;
DROP POLICY IF EXISTS "allow all" ON "public"."attendance";
DROP POLICY IF EXISTS "book_pdf_document_owner_read" ON "public"."book_pdf_document";
DROP POLICY IF EXISTS "book_pdf_unit_owner_read" ON "public"."book_pdf_unit";
DROP POLICY IF EXISTS "allow all" ON "public"."class";
DROP POLICY IF EXISTS "class_public_read" ON "public"."class";
DROP POLICY IF EXISTS "edunote_app_class_allow" ON "public"."class";
DROP POLICY IF EXISTS "edunote_app_class_scope" ON "public"."class";
DROP POLICY IF EXISTS "class_period_owner" ON "public"."class_period";
DROP POLICY IF EXISTS "edunote_app_period_allow" ON "public"."class_period";
DROP POLICY IF EXISTS "edunote_app_period_scope" ON "public"."class_period";
DROP POLICY IF EXISTS "allow all" ON "public"."class_student";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."class_student";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."class_student";
DROP POLICY IF EXISTS "clinic_attendance_owner" ON "public"."clinic_attendance";
DROP POLICY IF EXISTS "clinic_enrollment_owner" ON "public"."clinic_enrollment";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."clinic_enrollment";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."clinic_enrollment";
DROP POLICY IF EXISTS "clinic_slot_owner" ON "public"."clinic_slot";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."clinic_slot";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."clinic_slot";
DROP POLICY IF EXISTS "allow all" ON "public"."concept_category";
DROP POLICY IF EXISTS "edunote_app_category_allow" ON "public"."concept_category";
DROP POLICY IF EXISTS "edunote_app_category_scope" ON "public"."concept_category";
DROP POLICY IF EXISTS "allow all" ON "public"."concept_tag";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."concept_tag";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."concept_tag";
DROP POLICY IF EXISTS "exam_bank_owner" ON "public"."exam_bank";
DROP POLICY IF EXISTS "exam_bank_question_owner" ON "public"."exam_bank_question";
DROP POLICY IF EXISTS "exam_bank_question_vocab_owner" ON "public"."exam_bank_question_vocab";
DROP POLICY IF EXISTS "allow all" ON "public"."exam_question";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."exam_question";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."exam_question";
DROP POLICY IF EXISTS "allow all" ON "public"."exam_question_choice";
DROP POLICY IF EXISTS "allow all" ON "public"."exam_question_tag";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."exam_question_tag";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."exam_question_tag";
DROP POLICY IF EXISTS "allow all" ON "public"."message_log";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."mock_exam";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."mock_exam";
DROP POLICY IF EXISTS "mock_exam_owner" ON "public"."mock_exam";
DROP POLICY IF EXISTS "mock_exam_ocr_job_owner" ON "public"."mock_exam_ocr_job";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."mock_exam_question";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."mock_exam_question";
DROP POLICY IF EXISTS "mock_exam_question_owner" ON "public"."mock_exam_question";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."mock_exam_report";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."mock_exam_report";
DROP POLICY IF EXISTS "mock_exam_report_owner" ON "public"."mock_exam_report";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."mock_exam_result";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."mock_exam_result";
DROP POLICY IF EXISTS "mock_exam_result_owner" ON "public"."mock_exam_result";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."mock_exam_student_answer";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."mock_exam_student_answer";
DROP POLICY IF EXISTS "mock_exam_student_answer_owner" ON "public"."mock_exam_student_answer";
DROP POLICY IF EXISTS "pdf_import_owner_read" ON "public"."pdf_import_job";
DROP POLICY IF EXISTS "edunote_app_report_card_allow" ON "public"."report_card";
DROP POLICY IF EXISTS "edunote_app_report_card_scope" ON "public"."report_card";
DROP POLICY IF EXISTS "report_card_owner" ON "public"."report_card";
DROP POLICY IF EXISTS "allow all" ON "public"."student";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."student";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."student";
DROP POLICY IF EXISTS "allow all" ON "public"."student_answer";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."student_answer";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."student_answer";
DROP POLICY IF EXISTS "allow all" ON "public"."student_vocab_answer";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."student_vocab_answer";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."student_vocab_answer";
DROP POLICY IF EXISTS "sva_public_read" ON "public"."student_vocab_answer";
DROP POLICY IF EXISTS "allow all" ON "public"."teacher";
DROP POLICY IF EXISTS "edunote_app_teacher_allow" ON "public"."teacher";
DROP POLICY IF EXISTS "edunote_app_teacher_scope" ON "public"."teacher";
DROP POLICY IF EXISTS "allow all" ON "public"."teacher_memos";
DROP POLICY IF EXISTS "vocab_collection_owner" ON "public"."vocab_collection";
DROP POLICY IF EXISTS "vocab_collection_item_owner" ON "public"."vocab_collection_item";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."vocab_test";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."vocab_test";
DROP POLICY IF EXISTS "vocab_test_owner" ON "public"."vocab_test";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "teachers can delete own vocab test items" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "teachers can insert own vocab test items" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "teachers can read own vocab test items" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "teachers can update own vocab test items" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "vocab_test_item_owner" ON "public"."vocab_test_item";
DROP POLICY IF EXISTS "edunote_app_variant_cache_scope" ON "public"."vocab_variant_cache";
DROP POLICY IF EXISTS "vocab_variant_cache_authenticated_read" ON "public"."vocab_variant_cache";
DROP POLICY IF EXISTS "vocab_variant_cache_authenticated_write" ON "public"."vocab_variant_cache";
DROP POLICY IF EXISTS "allow all" ON "public"."vocab_word";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."vocab_word";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."vocab_word";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."vocab_word_variant";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."vocab_word_variant";
DROP POLICY IF EXISTS "vocab_word_variant_owner" ON "public"."vocab_word_variant";
DROP POLICY IF EXISTS "allow all" ON "public"."week";
DROP POLICY IF EXISTS "edunote_app_week_allow" ON "public"."week";
DROP POLICY IF EXISTS "edunote_app_week_scope" ON "public"."week";
DROP POLICY IF EXISTS "week_answer_draft_owner_read" ON "public"."week_answer_draft";
DROP POLICY IF EXISTS "allow all" ON "public"."week_score";
DROP POLICY IF EXISTS "edunote_app_write_allow" ON "public"."week_score";
DROP POLICY IF EXISTS "edunote_app_write_scope" ON "public"."week_score";
DROP POLICY IF EXISTS "auth users can manage backups 1bxki4i_0" ON "storage"."objects";
DROP POLICY IF EXISTS "auth users can manage backups 1bxki4i_1" ON "storage"."objects";
DROP POLICY IF EXISTS "auth users can manage backups 1bxki4i_2" ON "storage"."objects";
DROP POLICY IF EXISTS "auth users can manage backups 1bxki4i_3" ON "storage"."objects";
DROP POLICY IF EXISTS "auth_select" ON "storage"."objects";
DROP POLICY IF EXISTS "auth_update" ON "storage"."objects";
DROP POLICY IF EXISTS "auth_upload" ON "storage"."objects";
DROP POLICY IF EXISTS "authenticated upload" ON "storage"."objects";
DROP POLICY IF EXISTS "exam_photos_insert" ON "storage"."objects";
DROP POLICY IF EXISTS "exam_photos_select" ON "storage"."objects";
DROP POLICY IF EXISTS "exam_photos_update" ON "storage"."objects";
DROP POLICY IF EXISTS "pdf_import_sources_server_only" ON "storage"."objects";
DROP POLICY IF EXISTS "service role all" ON "storage"."objects";
DROP POLICY IF EXISTS "service role delete" ON "storage"."objects";
DROP POLICY IF EXISTS "service role select" ON "storage"."objects";
DROP POLICY IF EXISTS "vocab_photos_insert" ON "storage"."objects";
DROP POLICY IF EXISTS "vocab_photos_select" ON "storage"."objects";
DROP POLICY IF EXISTS "vocab_photos_update" ON "storage"."objects";
CREATE OR REPLACE FUNCTION public.generate_weeks()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
  DECLARE
    week_count INT;
    i INT;
  BEGIN
    week_count := GREATEST(1, CEIL((NEW.end_date - NEW.start_date)::numeric / 7));
    FOR i IN 1..week_count LOOP
      INSERT INTO week (class_id, week_number, start_date)
      VALUES (NEW.id, i, NEW.start_date + ((i - 1) * 7));
    END LOOP;
    RETURN NEW;
  END;
  $function$
;
CREATE OR REPLACE FUNCTION public.my_teacher_id() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $teacher$ SELECT id FROM public.teacher WHERE auth_id=(SELECT auth.uid()) $teacher$;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;
CREATE POLICY "att_auth" ON "public"."attendance" AS PERMISSIVE FOR ALL TO PUBLIC USING ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id())))) WITH CHECK ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id()))));
CREATE POLICY "att_public_read" ON "public"."attendance" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "book_pdf_document_owner_read" ON "public"."book_pdf_document" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "book_pdf_unit_owner_read" ON "public"."book_pdf_unit" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((document_id IN ( SELECT book_pdf_document.id
   FROM book_pdf_document
  WHERE (book_pdf_document.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = ( SELECT auth.uid() AS uid)))))));
CREATE POLICY "class_all" ON "public"."class" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id = my_teacher_id())) WITH CHECK ((teacher_id = my_teacher_id()));
CREATE POLICY "class_public_read" ON "public"."class" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_class_allow" ON "public"."class" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_class_scope" ON "public"."class" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text))))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text)))));
CREATE POLICY "class_period_owner" ON "public"."class_period" AS PERMISSIVE FOR ALL TO PUBLIC USING ((class_id IN ( SELECT c.id
   FROM class c
  WHERE (c.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))) WITH CHECK ((class_id IN ( SELECT c.id
   FROM class c
  WHERE (c.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))));
CREATE POLICY "edunote_app_period_allow" ON "public"."class_period" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_period_scope" ON "public"."class_period" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((class_id IN ( SELECT class.id
   FROM class))) WITH CHECK ((class_id IN ( SELECT class.id
   FROM class)));
CREATE POLICY "cs_auth" ON "public"."class_student" AS PERMISSIVE FOR ALL TO PUBLIC USING ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id())))) WITH CHECK ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id()))));
CREATE POLICY "cs_public_read" ON "public"."class_student" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."class_student" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."class_student" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((class_id IN ( SELECT class.id
   FROM class)) AND (student_id IN ( SELECT student.id
   FROM student)))) WITH CHECK (((class_id IN ( SELECT class.id
   FROM class)) AND (student_id IN ( SELECT student.id
   FROM student))));
CREATE POLICY "clinic_attendance_owner" ON "public"."clinic_attendance" AS PERMISSIVE FOR ALL TO PUBLIC USING (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))) AND (EXISTS ( SELECT 1
   FROM student s
  WHERE ((s.id = clinic_attendance.student_id) AND (s.teacher_id = clinic_attendance.teacher_id)))) AND (EXISTS ( SELECT 1
   FROM clinic_slot cs
  WHERE ((cs.id = clinic_attendance.clinic_slot_id) AND (cs.teacher_id = clinic_attendance.teacher_id)))))) WITH CHECK (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))) AND (EXISTS ( SELECT 1
   FROM student s
  WHERE ((s.id = clinic_attendance.student_id) AND (s.teacher_id = clinic_attendance.teacher_id)))) AND (EXISTS ( SELECT 1
   FROM clinic_slot cs
  WHERE ((cs.id = clinic_attendance.clinic_slot_id) AND (cs.teacher_id = clinic_attendance.teacher_id))))));
CREATE POLICY "clinic_enrollment_owner" ON "public"."clinic_enrollment" AS PERMISSIVE FOR ALL TO PUBLIC USING (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))) AND (EXISTS ( SELECT 1
   FROM student s
  WHERE ((s.id = clinic_enrollment.student_id) AND (s.teacher_id = clinic_enrollment.teacher_id)))) AND (EXISTS ( SELECT 1
   FROM clinic_slot cs
  WHERE ((cs.id = clinic_enrollment.clinic_slot_id) AND (cs.teacher_id = clinic_enrollment.teacher_id)))))) WITH CHECK (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))) AND (EXISTS ( SELECT 1
   FROM student s
  WHERE ((s.id = clinic_enrollment.student_id) AND (s.teacher_id = clinic_enrollment.teacher_id)))) AND (EXISTS ( SELECT 1
   FROM clinic_slot cs
  WHERE ((cs.id = clinic_enrollment.clinic_slot_id) AND (cs.teacher_id = clinic_enrollment.teacher_id))))));
CREATE POLICY "edunote_app_write_allow" ON "public"."clinic_enrollment" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."clinic_enrollment" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))) AND (student_id IN ( SELECT student.id
   FROM student)) AND (clinic_slot_id IN ( SELECT clinic_slot.id
   FROM clinic_slot)))) WITH CHECK (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))) AND (student_id IN ( SELECT student.id
   FROM student)) AND (clinic_slot_id IN ( SELECT clinic_slot.id
   FROM clinic_slot))));
CREATE POLICY "clinic_slot_owner" ON "public"."clinic_slot" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid())))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))));
CREATE POLICY "edunote_app_write_allow" ON "public"."clinic_slot" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."clinic_slot" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text)))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))));
CREATE POLICY "cc_all" ON "public"."concept_category" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id = my_teacher_id())) WITH CHECK ((teacher_id = my_teacher_id()));
CREATE POLICY "concept_category_public_read" ON "public"."concept_category" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_category_allow" ON "public"."concept_category" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_category_scope" ON "public"."concept_category" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text))))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text)))));
CREATE POLICY "concept_tag_public_read" ON "public"."concept_tag" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "ct_all" ON "public"."concept_tag" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id = my_teacher_id())) WITH CHECK ((teacher_id = my_teacher_id()));
CREATE POLICY "edunote_app_write_allow" ON "public"."concept_tag" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."concept_tag" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text)))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))));
CREATE POLICY "exam_bank_owner" ON "public"."exam_bank" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))));
CREATE POLICY "exam_bank_question_owner" ON "public"."exam_bank_question" AS PERMISSIVE FOR ALL TO PUBLIC USING ((exam_bank_id IN ( SELECT eb.id
   FROM (exam_bank eb
     JOIN teacher t ON ((t.id = eb.teacher_id)))
  WHERE (t.auth_id = auth.uid()))));
CREATE POLICY "exam_bank_question_vocab_owner" ON "public"."exam_bank_question_vocab" AS PERMISSIVE FOR ALL TO PUBLIC USING ((question_id IN ( SELECT ebq.id
   FROM ((exam_bank_question ebq
     JOIN exam_bank eb ON ((eb.id = ebq.exam_bank_id)))
     JOIN teacher t ON ((t.id = eb.teacher_id)))
  WHERE (t.auth_id = auth.uid()))));
CREATE POLICY "edunote_app_write_allow" ON "public"."exam_question" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."exam_question" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((week_id IN ( SELECT week.id
   FROM week))) WITH CHECK ((week_id IN ( SELECT week.id
   FROM week)));
CREATE POLICY "eq_auth" ON "public"."exam_question" AS PERMISSIVE FOR ALL TO PUBLIC USING ((week_id IN ( SELECT week.id
   FROM week
  WHERE (week.class_id IN ( SELECT class.id
           FROM class
          WHERE (class.teacher_id = my_teacher_id())))))) WITH CHECK ((week_id IN ( SELECT week.id
   FROM week
  WHERE (week.class_id IN ( SELECT class.id
           FROM class
          WHERE (class.teacher_id = my_teacher_id()))))));
CREATE POLICY "eq_public_read" ON "public"."exam_question" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "eqc_auth" ON "public"."exam_question_choice" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."exam_question_tag" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."exam_question_tag" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((exam_question_id IN ( SELECT exam_question.id
   FROM exam_question)) AND (concept_tag_id IN ( SELECT concept_tag.id
   FROM concept_tag)))) WITH CHECK (((exam_question_id IN ( SELECT exam_question.id
   FROM exam_question)) AND (concept_tag_id IN ( SELECT concept_tag.id
   FROM concept_tag))));
CREATE POLICY "eqt_auth" ON "public"."exam_question_tag" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "ml_all" ON "public"."message_log" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."mock_exam" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."mock_exam" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))) AND ((class_id IS NULL) OR (class_id IN ( SELECT class.id
   FROM class))))) WITH CHECK (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))) AND ((class_id IS NULL) OR (class_id IN ( SELECT class.id
   FROM class)))));
CREATE POLICY "mock_exam_owner" ON "public"."mock_exam" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid())))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))));
CREATE POLICY "mock_exam_ocr_job_owner" ON "public"."mock_exam_ocr_job" AS PERMISSIVE FOR ALL TO PUBLIC USING (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))) AND (student_id IN ( SELECT student.id
   FROM student
  WHERE (student.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))))) WITH CHECK (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))) AND (student_id IN ( SELECT student.id
   FROM student
  WHERE (student.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))));
CREATE POLICY "edunote_app_write_allow" ON "public"."mock_exam_question" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."mock_exam_question" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam))) WITH CHECK ((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam)));
CREATE POLICY "mock_exam_question_owner" ON "public"."mock_exam_question" AS PERMISSIVE FOR ALL TO PUBLIC USING ((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))) WITH CHECK ((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))));
CREATE POLICY "edunote_app_write_allow" ON "public"."mock_exam_report" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."mock_exam_report" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((mock_exam_result_id IN ( SELECT mock_exam_result.id
   FROM mock_exam_result))) WITH CHECK ((mock_exam_result_id IN ( SELECT mock_exam_result.id
   FROM mock_exam_result)));
CREATE POLICY "mock_exam_report_owner" ON "public"."mock_exam_report" AS PERMISSIVE FOR ALL TO PUBLIC USING ((mock_exam_result_id IN ( SELECT r.id
   FROM (mock_exam_result r
     JOIN mock_exam e ON ((e.id = r.mock_exam_id)))
  WHERE (e.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))) WITH CHECK ((mock_exam_result_id IN ( SELECT r.id
   FROM (mock_exam_result r
     JOIN mock_exam e ON ((e.id = r.mock_exam_id)))
  WHERE (e.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))));
CREATE POLICY "edunote_app_write_allow" ON "public"."mock_exam_result" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."mock_exam_result" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam)) AND (student_id IN ( SELECT student.id
   FROM student)))) WITH CHECK (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam)) AND (student_id IN ( SELECT student.id
   FROM student))));
CREATE POLICY "mock_exam_result_owner" ON "public"."mock_exam_result" AS PERMISSIVE FOR ALL TO PUBLIC USING (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))) AND (student_id IN ( SELECT student.id
   FROM student
  WHERE (student.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))))) WITH CHECK (((mock_exam_id IN ( SELECT mock_exam.id
   FROM mock_exam
  WHERE (mock_exam.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))) AND (student_id IN ( SELECT student.id
   FROM student
  WHERE (student.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))));
CREATE POLICY "edunote_app_write_allow" ON "public"."mock_exam_student_answer" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."mock_exam_student_answer" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((EXISTS ( SELECT 1
   FROM (mock_exam_result r
     JOIN mock_exam_question q ON ((q.mock_exam_id = r.mock_exam_id)))
  WHERE ((r.id = mock_exam_student_answer.mock_exam_result_id) AND (q.id = mock_exam_student_answer.mock_exam_question_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM (mock_exam_result r
     JOIN mock_exam_question q ON ((q.mock_exam_id = r.mock_exam_id)))
  WHERE ((r.id = mock_exam_student_answer.mock_exam_result_id) AND (q.id = mock_exam_student_answer.mock_exam_question_id)))));
CREATE POLICY "mock_exam_student_answer_owner" ON "public"."mock_exam_student_answer" AS PERMISSIVE FOR ALL TO PUBLIC USING ((mock_exam_result_id IN ( SELECT r.id
   FROM (mock_exam_result r
     JOIN mock_exam e ON ((e.id = r.mock_exam_id)))
  WHERE (e.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))) WITH CHECK ((mock_exam_result_id IN ( SELECT r.id
   FROM (mock_exam_result r
     JOIN mock_exam e ON ((e.id = r.mock_exam_id)))
  WHERE (e.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))));
CREATE POLICY "pdf_import_owner_read" ON "public"."pdf_import_job" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "edunote_app_report_card_allow" ON "public"."report_card" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_report_card_scope" ON "public"."report_card" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text)))) AND (student_id IN ( SELECT student.id
   FROM student)) AND ((class_id IS NULL) OR (class_id IN ( SELECT class.id
   FROM class))))) WITH CHECK (((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text)))) AND (student_id IN ( SELECT student.id
   FROM student)) AND ((class_id IS NULL) OR (class_id IN ( SELECT class.id
   FROM class)))));
CREATE POLICY "report_card_owner" ON "public"."report_card" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))));
CREATE POLICY "edunote_app_write_allow" ON "public"."student" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."student" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text)))) WITH CHECK ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.approval_status = 'approved'::text))));
CREATE POLICY "student_all" ON "public"."student" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id = my_teacher_id())) WITH CHECK ((teacher_id = my_teacher_id()));
CREATE POLICY "student_public_read" ON "public"."student" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."student_answer" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."student_answer" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((EXISTS ( SELECT 1
   FROM (week_score s
     JOIN exam_question q ON ((q.week_id = s.week_id)))
  WHERE ((s.id = student_answer.week_score_id) AND (q.id = student_answer.exam_question_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM (week_score s
     JOIN exam_question q ON ((q.week_id = s.week_id)))
  WHERE ((s.id = student_answer.week_score_id) AND (q.id = student_answer.exam_question_id)))));
CREATE POLICY "sa_auth" ON "public"."student_answer" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "sa_public_read" ON "public"."student_answer" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."student_vocab_answer" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."student_vocab_answer" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((EXISTS ( SELECT 1
   FROM (week_score s
     JOIN vocab_word w ON ((w.week_id = s.week_id)))
  WHERE ((s.id = student_vocab_answer.week_score_id) AND (w.id = student_vocab_answer.vocab_word_id)))) AND ((vocab_word_variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM vocab_word_variant v
  WHERE ((v.id = student_vocab_answer.vocab_word_variant_id) AND (v.vocab_word_id = student_vocab_answer.vocab_word_id))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM (week_score s
     JOIN vocab_word w ON ((w.week_id = s.week_id)))
  WHERE ((s.id = student_vocab_answer.week_score_id) AND (w.id = student_vocab_answer.vocab_word_id)))) AND ((vocab_word_variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM vocab_word_variant v
  WHERE ((v.id = student_vocab_answer.vocab_word_variant_id) AND (v.vocab_word_id = student_vocab_answer.vocab_word_id)))))));
CREATE POLICY "sva_auth" ON "public"."student_vocab_answer" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "sva_public_read" ON "public"."student_vocab_answer" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_teacher_allow" ON "public"."teacher" AS PERMISSIVE FOR SELECT TO "edunote_app" USING ((auth_id = ( SELECT auth.uid() AS uid)));
CREATE POLICY "edunote_app_teacher_scope" ON "public"."teacher" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((auth_id = ( SELECT auth.uid() AS uid))) WITH CHECK (false);
CREATE POLICY "teacher_delete" ON "public"."teacher" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((auth_id = auth.uid()));
CREATE POLICY "teacher_insert" ON "public"."teacher" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((auth_id = auth.uid()));
CREATE POLICY "teacher_select" ON "public"."teacher" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth_id = auth.uid()));
CREATE POLICY "teacher_update" ON "public"."teacher" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((auth_id = auth.uid()));
CREATE POLICY "memo_all" ON "public"."teacher_memos" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id = my_teacher_id())) WITH CHECK ((teacher_id = my_teacher_id()));
CREATE POLICY "vocab_collection_owner" ON "public"."vocab_collection" AS PERMISSIVE FOR ALL TO PUBLIC USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = auth.uid()))));
CREATE POLICY "vocab_collection_item_owner" ON "public"."vocab_collection_item" AS PERMISSIVE FOR ALL TO PUBLIC USING ((collection_id IN ( SELECT vc.id
   FROM (vocab_collection vc
     JOIN teacher t ON ((t.id = vc.teacher_id)))
  WHERE (t.auth_id = auth.uid()))));
CREATE POLICY "edunote_app_write_allow" ON "public"."vocab_test" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."vocab_test" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((week_id IN ( SELECT week.id
   FROM week))) WITH CHECK ((week_id IN ( SELECT week.id
   FROM week)));
CREATE POLICY "vocab_test_owner" ON "public"."vocab_test" AS PERMISSIVE FOR ALL TO PUBLIC USING (is_vocab_week_owner(week_id)) WITH CHECK (is_vocab_week_owner(week_id));
CREATE POLICY "edunote_app_write_allow" ON "public"."vocab_test_item" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."vocab_test_item" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((EXISTS ( SELECT 1
   FROM (vocab_test t
     JOIN vocab_word w ON ((w.week_id = t.week_id)))
  WHERE ((t.id = vocab_test_item.vocab_test_id) AND (w.id = vocab_test_item.vocab_word_id)))) AND ((vocab_word_variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM vocab_word_variant v
  WHERE ((v.id = vocab_test_item.vocab_word_variant_id) AND (v.vocab_word_id = vocab_test_item.vocab_word_id))))))) WITH CHECK (((EXISTS ( SELECT 1
   FROM (vocab_test t
     JOIN vocab_word w ON ((w.week_id = t.week_id)))
  WHERE ((t.id = vocab_test_item.vocab_test_id) AND (w.id = vocab_test_item.vocab_word_id)))) AND ((vocab_word_variant_id IS NULL) OR (EXISTS ( SELECT 1
   FROM vocab_word_variant v
  WHERE ((v.id = vocab_test_item.vocab_word_variant_id) AND (v.vocab_word_id = vocab_test_item.vocab_word_id)))))));
CREATE POLICY "teachers can delete own vocab test items" ON "public"."vocab_test_item" AS PERMISSIVE FOR DELETE TO PUBLIC USING ((EXISTS ( SELECT 1
   FROM (((vocab_test vt
     JOIN week w ON ((w.id = vt.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
     JOIN teacher t ON ((t.id = c.teacher_id)))
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND (t.auth_id = auth.uid())))));
CREATE POLICY "teachers can insert own vocab test items" ON "public"."vocab_test_item" AS PERMISSIVE FOR INSERT TO PUBLIC WITH CHECK ((EXISTS ( SELECT 1
   FROM (((vocab_test vt
     JOIN week w ON ((w.id = vt.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
     JOIN teacher t ON ((t.id = c.teacher_id)))
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND (t.auth_id = auth.uid())))));
CREATE POLICY "teachers can read own vocab test items" ON "public"."vocab_test_item" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((EXISTS ( SELECT 1
   FROM (((vocab_test vt
     JOIN week w ON ((w.id = vt.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
     JOIN teacher t ON ((t.id = c.teacher_id)))
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND (t.auth_id = auth.uid())))));
CREATE POLICY "teachers can update own vocab test items" ON "public"."vocab_test_item" AS PERMISSIVE FOR UPDATE TO PUBLIC USING ((EXISTS ( SELECT 1
   FROM (((vocab_test vt
     JOIN week w ON ((w.id = vt.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
     JOIN teacher t ON ((t.id = c.teacher_id)))
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND (t.auth_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM (((vocab_test vt
     JOIN week w ON ((w.id = vt.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
     JOIN teacher t ON ((t.id = c.teacher_id)))
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND (t.auth_id = auth.uid())))));
CREATE POLICY "vocab_test_item_owner" ON "public"."vocab_test_item" AS PERMISSIVE FOR ALL TO PUBLIC USING ((EXISTS ( SELECT 1
   FROM vocab_test vt
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND is_vocab_week_owner(vt.week_id))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM vocab_test vt
  WHERE ((vt.id = vocab_test_item.vocab_test_id) AND is_vocab_week_owner(vt.week_id)))));
CREATE POLICY "edunote_app_variant_cache_scope" ON "public"."vocab_variant_cache" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((EXISTS ( SELECT 1
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM teacher
  WHERE ((teacher.auth_id = ( SELECT auth.uid() AS uid)) AND (teacher.approval_status = 'approved'::text)))));
CREATE POLICY "vocab_variant_cache_authenticated_read" ON "public"."vocab_variant_cache" AS PERMISSIVE FOR SELECT TO PUBLIC USING ((auth.uid() IS NOT NULL));
CREATE POLICY "vocab_variant_cache_authenticated_write" ON "public"."vocab_variant_cache" AS PERMISSIVE FOR ALL TO PUBLIC USING ((auth.uid() IS NOT NULL)) WITH CHECK ((auth.uid() IS NOT NULL));
CREATE POLICY "edunote_app_write_allow" ON "public"."vocab_word" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."vocab_word" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((week_id IN ( SELECT week.id
   FROM week))) WITH CHECK ((week_id IN ( SELECT week.id
   FROM week)));
CREATE POLICY "vw_auth" ON "public"."vocab_word" AS PERMISSIVE FOR ALL TO PUBLIC USING (true) WITH CHECK (true);
CREATE POLICY "vw_public_read" ON "public"."vocab_word" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "edunote_app_write_allow" ON "public"."vocab_word_variant" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."vocab_word_variant" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((vocab_word_id IN ( SELECT vocab_word.id
   FROM vocab_word))) WITH CHECK ((vocab_word_id IN ( SELECT vocab_word.id
   FROM vocab_word)));
CREATE POLICY "vocab_word_variant_owner" ON "public"."vocab_word_variant" AS PERMISSIVE FOR ALL TO PUBLIC USING ((vocab_word_id IN ( SELECT vw.id
   FROM ((vocab_word vw
     JOIN week w ON ((w.id = vw.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
  WHERE (c.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid())))))) WITH CHECK ((vocab_word_id IN ( SELECT vw.id
   FROM ((vocab_word vw
     JOIN week w ON ((w.id = vw.week_id)))
     JOIN class c ON ((c.id = w.class_id)))
  WHERE (c.teacher_id IN ( SELECT teacher.id
           FROM teacher
          WHERE (teacher.auth_id = auth.uid()))))));
CREATE POLICY "edunote_app_week_allow" ON "public"."week" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_week_scope" ON "public"."week" AS RESTRICTIVE FOR ALL TO "edunote_app" USING ((class_id IN ( SELECT class.id
   FROM class))) WITH CHECK ((class_id IN ( SELECT class.id
   FROM class)));
CREATE POLICY "week_auth" ON "public"."week" AS PERMISSIVE FOR ALL TO PUBLIC USING ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id())))) WITH CHECK ((class_id IN ( SELECT class.id
   FROM class
  WHERE (class.teacher_id = my_teacher_id()))));
CREATE POLICY "week_public_read" ON "public"."week" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "week_answer_draft_owner_read" ON "public"."week_answer_draft" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((teacher_id IN ( SELECT teacher.id
   FROM teacher
  WHERE (teacher.auth_id = ( SELECT auth.uid() AS uid)))));
CREATE POLICY "edunote_app_write_allow" ON "public"."week_score" AS PERMISSIVE FOR ALL TO "edunote_app" USING (true) WITH CHECK (true);
CREATE POLICY "edunote_app_write_scope" ON "public"."week_score" AS RESTRICTIVE FOR ALL TO "edunote_app" USING (((week_id IN ( SELECT week.id
   FROM week)) AND (student_id IN ( SELECT student.id
   FROM student)))) WITH CHECK (((week_id IN ( SELECT week.id
   FROM week)) AND (student_id IN ( SELECT student.id
   FROM student))));
CREATE POLICY "ws_auth" ON "public"."week_score" AS PERMISSIVE FOR ALL TO PUBLIC USING ((week_id IN ( SELECT week.id
   FROM week
  WHERE (week.class_id IN ( SELECT class.id
           FROM class
          WHERE (class.teacher_id = my_teacher_id())))))) WITH CHECK ((week_id IN ( SELECT week.id
   FROM week
  WHERE (week.class_id IN ( SELECT class.id
           FROM class
          WHERE (class.teacher_id = my_teacher_id()))))));
CREATE POLICY "ws_public_read" ON "public"."week_score" AS PERMISSIVE FOR SELECT TO PUBLIC USING (true);
CREATE POLICY "auth users can delete exam pdfs" ON "storage"."objects" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((bucket_id = 'exam-pdf-temp'::text));
CREATE POLICY "auth users can manage backups 1bxki4i_0" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((bucket_id = 'backup'::text));
CREATE POLICY "auth users can manage backups 1bxki4i_1" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((bucket_id = 'backup'::text));
CREATE POLICY "auth users can manage backups 1bxki4i_2" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((bucket_id = 'backup'::text));
CREATE POLICY "auth users can manage backups 1bxki4i_3" ON "storage"."objects" AS PERMISSIVE FOR DELETE TO "authenticated" USING ((bucket_id = 'backup'::text));
CREATE POLICY "auth users can upload exam pdfs" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((bucket_id = 'exam-pdf-temp'::text));
CREATE POLICY "auth_select" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((bucket_id = 'answer-sheets'::text));
CREATE POLICY "auth_update" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((bucket_id = 'answer-sheets'::text));
CREATE POLICY "auth_upload" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((bucket_id = 'answer-sheets'::text));
CREATE POLICY "exam_photos_insert" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((bucket_id = 'exam-photos'::text));
CREATE POLICY "exam_photos_select" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((bucket_id = 'exam-photos'::text));
CREATE POLICY "exam_photos_update" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((bucket_id = 'exam-photos'::text));
CREATE POLICY "pdf_import_sources_server_only" ON "storage"."objects" AS RESTRICTIVE FOR ALL TO "anon", "authenticated" USING ((bucket_id <> 'pdf-import-sources'::text)) WITH CHECK ((bucket_id <> 'pdf-import-sources'::text));
CREATE POLICY "vocab_photos_insert" ON "storage"."objects" AS PERMISSIVE FOR INSERT TO "authenticated" WITH CHECK ((bucket_id = 'vocab-photos'::text));
CREATE POLICY "vocab_photos_select" ON "storage"."objects" AS PERMISSIVE FOR SELECT TO "authenticated" USING ((bucket_id = 'vocab-photos'::text));
CREATE POLICY "vocab_photos_update" ON "storage"."objects" AS PERMISSIVE FOR UPDATE TO "authenticated" USING ((bucket_id = 'vocab-photos'::text));

-- Production has public read policies. Local copies additionally block the anon role.
-- Remove table/view/sequence grants too, since owner-executed views can bypass RLS.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;
FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p') LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',r.relname);
 EXECUTE format('DROP POLICY IF EXISTS dev_copy_deny_anon ON public.%I',r.relname);
 EXECUTE format('CREATE POLICY dev_copy_deny_anon ON public.%I AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false)',r.relname);
END LOOP;
CREATE POLICY dev_copy_deny_anon ON storage.objects AS RESTRICTIVE FOR ALL TO anon USING(false) WITH CHECK(false);

-- Preserve effective execution for existing application roles before revoking PUBLIC.
-- This blocks anonymous SECURITY DEFINER RPCs without broadening authenticated access.
FOR r IN
 SELECT p.oid, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
 WHERE n.nspname='public' AND p.prokind='f'
 AND NOT EXISTS(SELECT 1 FROM pg_depend x WHERE x.classid='pg_proc'::regclass AND x.objid=p.oid AND x.deptype='e')
LOOP
 allowed_roles := ARRAY[]::text[];
 FOREACH role_name IN ARRAY ARRAY['authenticated','service_role','edunote_app'] LOOP
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname=role_name) THEN
   was_allowed := has_function_privilege(role_name,r.oid,'EXECUTE');
   IF was_allowed THEN allowed_roles := array_append(allowed_roles,role_name); END IF;
  END IF;
 END LOOP;
 EXECUTE format('REVOKE EXECUTE ON FUNCTION %I.%I(%s) FROM PUBLIC, anon',r.nspname,r.proname,r.args);
 FOREACH role_name IN ARRAY allowed_roles LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION %I.%I(%s) TO %I',r.nspname,r.proname,r.args,role_name);
 END LOOP;
END LOOP;
END $dev_access$;
