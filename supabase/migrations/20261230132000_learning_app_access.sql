-- Prepare access for the scoped server transaction role. No client or service-role grants.
begin;
grant insert (exam_id,student_id,answers),update (retry_notice,retry_message_id) on public.course_attempt to edunote_app;
grant select (id,student_id,week_id,kind,updated_at),insert (url),update (state,staff_note,updated_at)
  on public.course_activity to edunote_app;
create policy learning_activity_read on public.course_activity for select to edunote_app
  using (kind in ('makeup','question') and week_id in (select id from public.week) and student_id in (select id from public.student));
create policy learning_makeup_insert on public.course_activity for insert to edunote_app
  with check (kind='makeup' and exists (select 1 from public.week w join public.class_student cs on cs.class_id=w.class_id
    where w.id=course_activity.week_id and cs.student_id=course_activity.student_id and cs.left_at is null));
create policy learning_answer_update on public.course_activity for update to edunote_app
  using (kind='question' and week_id in (select id from public.week) and student_id in (select id from public.student));
grant select (stage,notice_created_at) on public.course_homework_notice to edunote_app;
grant insert (teacher_id,week_id) on public.exam_photo_job to edunote_app;
grant insert (job_id,student_id),update (grade_draft,grade_draft_revision) on public.exam_photo_job_item to edunote_app;
grant update (id) on public.clinic_slot to edunote_app; -- SELECT FOR SHARE

alter table public.course_vocab_check enable row level security;
grant select,insert,update (revision,online_rounds,updated_at) on public.course_vocab_check to edunote_app;
create policy learning_allow on public.course_vocab_check to edunote_app using (true) with check (true);
create policy learning_scope on public.course_vocab_check as restrictive to edunote_app
  using (test_id in (select id from public.vocab_test) and student_id in (select id from public.student)) with check (test_id in (select id from public.vocab_test) and student_id in (select id from public.student));

alter table public.course_online_vocab enable row level security;
grant select,insert,update (mode,items,revision,published_at,grading_rules) on public.course_online_vocab to edunote_app;
create policy learning_allow on public.course_online_vocab to edunote_app using (true) with check (true);
create policy learning_scope on public.course_online_vocab as restrictive to edunote_app
  using (test_id in (select id from public.vocab_test)) with check (test_id in (select id from public.vocab_test));

alter table public.course_online_attempt enable row level security;
grant select,update (status,verdicts,lease,updated_at) on public.course_online_attempt to edunote_app;
create policy learning_allow on public.course_online_attempt to edunote_app using (true) with check (true);
create policy learning_scope on public.course_online_attempt as restrictive to edunote_app
  using (test_id in (select id from public.vocab_test) and student_id in (select id from public.student)) with check (test_id in (select id from public.vocab_test) and student_id in (select id from public.student));

alter table public.course_vocab_retry_notice enable row level security;
grant select,insert,update (delivery_status,phone_last4,status_updated_at) on public.course_vocab_retry_notice to edunote_app;
create policy learning_allow on public.course_vocab_retry_notice to edunote_app using (true) with check (true);
create policy learning_scope on public.course_vocab_retry_notice as restrictive to edunote_app
  using (test_id in (select id from public.vocab_test) and student_id in (select id from public.student)) with check (test_id in (select id from public.vocab_test) and student_id in (select id from public.student));

alter table public.course_membership enable row level security;
grant select (id,student_id,kakao_id,kakao_phone,notice_since) on public.course_membership to edunote_app;
create policy learning_allow on public.course_membership to edunote_app using (true) with check (true);
create policy learning_scope on public.course_membership as restrictive to edunote_app
  using (student_id in (select id from public.student)) with check (student_id in (select id from public.student));

alter table public.course_contact_link enable row level security;
grant select (student_id,relation,kakao_id,roster_phone,kakao_phone,method,notice_since) on public.course_contact_link to edunote_app;
create policy learning_allow on public.course_contact_link to edunote_app using (true) with check (true);
create policy learning_scope on public.course_contact_link as restrictive to edunote_app
  using (student_id in (select id from public.student)) with check (student_id in (select id from public.student));

alter table public.course_notice_hold enable row level security;
grant select,insert,update (blocked_reason) on public.course_notice_hold to edunote_app;
create policy learning_allow on public.course_notice_hold to edunote_app using (true) with check (true);
create policy learning_scope on public.course_notice_hold as restrictive to edunote_app
  using (class_id in (select id from public.class) and student_id in (select id from public.student)) with check (class_id in (select id from public.class) and student_id in (select id from public.student));

alter table public.course_exam enable row level security;
grant select,insert,update (items,results_public) on public.course_exam to edunote_app;
create policy learning_allow on public.course_exam to edunote_app using (true) with check (true);
create policy learning_scope on public.course_exam as restrictive to edunote_app
  using (week_id in (select id from public.week)) with check (week_id in (select id from public.week));

alter table public.course_attempt enable row level security;
grant select,update (retry_rounds) on public.course_attempt to edunote_app;
create policy learning_allow on public.course_attempt to edunote_app using (true) with check (true);
create policy learning_scope on public.course_attempt as restrictive to edunote_app
  using (exam_id in (select id from public.course_exam) and student_id in (select id from public.student)) with check (exam_id in (select id from public.course_exam) and student_id in (select id from public.student));

alter table public.course_exam_recipient enable row level security;
grant select,insert,delete,update (student_id) on public.course_exam_recipient to edunote_app;
create policy learning_allow on public.course_exam_recipient to edunote_app using (true) with check (true);
create policy learning_scope on public.course_exam_recipient as restrictive to edunote_app
  using (exam_id in (select id from public.course_exam) and student_id in (select id from public.student)) with check (exam_id in (select id from public.course_exam) and student_id in (select id from public.student));
create policy preserve_attempt on public.course_exam_recipient as restrictive for delete to edunote_app
  using (not exists (select 1 from public.course_attempt a where a.exam_id=course_exam_recipient.exam_id
    and a.student_id=course_exam_recipient.student_id));

alter table public.attendance enable row level security;
grant select,insert,update (status,scanned_at,manual_arrival,qr_notice,qr_partial,qr_review,qr_revision,qr_previous) on public.attendance to edunote_app;
create policy learning_allow on public.attendance to edunote_app using (true) with check (true);
create policy learning_scope on public.attendance as restrictive to edunote_app
  using (class_id in (select id from public.class) and student_id in (select id from public.student)) with check (class_id in (select id from public.class) and student_id in (select id from public.student));

alter table public.attendance_delivery enable row level security;
grant select,update (state,next_check) on public.attendance_delivery to edunote_app;
create policy learning_allow on public.attendance_delivery to edunote_app using (true) with check (true);
create policy learning_scope on public.attendance_delivery as restrictive to edunote_app
  using (attendance_id in (select id from public.attendance)) with check (attendance_id in (select id from public.attendance));

alter table public.clinic_attendance enable row level security;
grant select,insert,update (scanned_at,qr_review) on public.clinic_attendance to edunote_app;
create policy learning_allow on public.clinic_attendance to edunote_app using (true) with check (true);
create policy learning_scope on public.clinic_attendance as restrictive to edunote_app
  using (teacher_id in (select id from public.teacher where approval_status='approved') and student_id in (select id from public.student)) with check (teacher_id in (select id from public.teacher where approval_status='approved') and student_id in (select id from public.student));

alter table public.course_class_qr enable row level security;
grant select,insert,delete,update (registration_open,starts,ends,expires_at) on public.course_class_qr to edunote_app;
create policy learning_allow on public.course_class_qr to edunote_app using (true) with check (true);
create policy learning_scope on public.course_class_qr as restrictive to edunote_app
  using (class_id in (select id from public.class)) with check (class_id in (select id from public.class));

alter table public.week_answer_draft enable row level security;
grant select,update (status,reviewed_answers,confirmed_at,confirmed_by) on public.week_answer_draft to edunote_app;
create policy learning_allow on public.week_answer_draft to edunote_app using (true) with check (true);
create policy learning_scope on public.week_answer_draft as restrictive to edunote_app
  using (teacher_id in (select id from public.teacher where approval_status='approved') and week_id in (select id from public.week)) with check (teacher_id in (select id from public.teacher where approval_status='approved') and week_id in (select id from public.week));

alter table public.pdf_import_job enable row level security;
grant select (id,teacher_id,status,result),update (result) on public.pdf_import_job to edunote_app;
create policy learning_allow on public.pdf_import_job to edunote_app using (true) with check (true);
create policy learning_scope on public.pdf_import_job as restrictive to edunote_app
  using (teacher_id in (select id from public.teacher where approval_status='approved')) with check (teacher_id in (select id from public.teacher where approval_status='approved'));
commit;
