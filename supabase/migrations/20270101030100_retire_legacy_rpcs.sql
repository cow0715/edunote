-- Contract only after web + worker rollout and draining previous executions.
-- No CASCADE. Any dependent object must block removal.
set local lock_timeout = '3s';

create function public.edunote_touch_updated_at() returns trigger
language plpgsql set search_path='' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.edunote_touch_updated_at() from public,anon,authenticated,service_role,edunote_app;

create or replace trigger trg_class_period_updated_at BEFORE UPDATE ON public.class_period FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_clinic_attendance_updated_at BEFORE UPDATE ON public.clinic_attendance FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_clinic_enrollment_updated_at BEFORE UPDATE ON public.clinic_enrollment FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_clinic_slot_updated_at BEFORE UPDATE ON public.clinic_slot FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_ocr_job_updated_at BEFORE UPDATE ON public.mock_exam_ocr_job FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_question_updated_at BEFORE UPDATE ON public.mock_exam_question FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_report_updated_at BEFORE UPDATE ON public.mock_exam_report FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_result_updated_at BEFORE UPDATE ON public.mock_exam_result FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_student_answer_updated_at BEFORE UPDATE ON public.mock_exam_student_answer FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_mock_exam_updated_at BEFORE UPDATE ON public.mock_exam FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_report_card_updated_at BEFORE UPDATE ON public.report_card FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();
create or replace trigger trg_vocab_variant_cache_updated_at BEFORE UPDATE ON public.vocab_variant_cache FOR EACH ROW EXECUTE FUNCTION public.edunote_touch_updated_at();

drop function public.book_pdf_bundle_job(uuid, uuid);
drop function public.book_pdf_bundle_read(uuid);
drop function public.book_pdf_pilot_review_info(uuid, uuid);
drop function public.exam_integrity_summary();
drop function public.homepage_delete_question(uuid, text);
drop function public.homepage_withdraw_question(uuid, text);
drop function public.pdf_batch_backfill_usage(text);
drop function public.touch_vocab_variant_cache_updated_at();
drop function public.update_class_period_updated_at();
drop function public.update_clinic_updated_at();
drop function public.update_mock_exam_updated_at();
drop function public.update_report_card_updated_at();
notify pgrst, 'reload schema';
