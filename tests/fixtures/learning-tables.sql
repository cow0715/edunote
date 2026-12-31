-- Isolated stand-ins for unrelated migrations. No provider connection or workers.
alter table week add column course_policy jsonb;
alter table course_homework_notice add column notice_created_at timestamptz default now();
alter table course_membership add column notice_since timestamptz default now();
create table course_contact_link(student_id uuid,relation text,kakao_id text,roster_phone text,kakao_phone text,method text,notice_since timestamptz);
create table attendance(id uuid primary key default gen_random_uuid(),class_id uuid,student_id uuid,date date,status text,note text,
  scanned_at timestamptz,manual_arrival boolean,qr_notice text,qr_partial boolean default false,qr_review boolean default false,
  qr_revision int default 0,qr_previous text,qr_claimed_at timestamptz,unique(class_id,student_id,date));
create table attendance_delivery(attendance_id uuid,revision int,recipient text,state text,next_check timestamptz default now(),
  created_at timestamptz default now(),message_id text,fallback_enabled boolean default false);
create table clinic_attendance(id uuid primary key default gen_random_uuid(),teacher_id uuid,student_id uuid,clinic_slot_id uuid,date date,
  status text,scanned_at timestamptz,qr_review boolean,unique(teacher_id,student_id,date,clinic_slot_id));
alter table clinic_slot add column weekday text,add column starts_at time,add column ends_at time,add column is_active boolean,
  add column use_common boolean,add column class_id uuid;
create table course_class_qr(class_id uuid primary key,token text,registration_open boolean,starts time,ends time,expires_at timestamptz);
create table week_answer_draft(id uuid,teacher_id uuid,week_id uuid,status text,reviewed_answers jsonb,confirmed_at timestamptz,confirmed_by uuid);
create table pdf_import_job(id uuid,teacher_id uuid,status text,result jsonb);
create table exam_photo_job(id uuid primary key default gen_random_uuid(),teacher_id uuid,week_id uuid,closed_at timestamptz);
create table exam_photo_job_item(job_id uuid,student_id uuid,grade_draft jsonb,grade_draft_revision int,photo_path text,ocr_results jsonb);
grant select on exam_photo_job,exam_photo_job_item to edunote_app;
alter table week_answer_draft add column job_id uuid,add column sources jsonb,add column answers jsonb,add column base_questions jsonb;
create table course_class_qr_draft(token_hash text primary key,qr_token text,name text,school text,guardian_phone text,
  relation text,mother_phone text,father_phone text,expires_at timestamptz);
