-- PostgreSQL 15+. Existing slots and assignments stay on the common timetable.
begin;
alter table public.clinic_slot add column if not exists class_id uuid;
-- Keep slot IDs and past attendance when a class goes back to the common timetable.
alter table public.clinic_slot add column if not exists use_common boolean not null default false
  check (not use_common or (class_id is not null and not is_active));
create unique index if not exists class_clinic_owner_key on public.class(id,teacher_id);
alter table public.clinic_slot drop constraint if exists clinic_slot_class_owner;
alter table public.clinic_slot add constraint clinic_slot_class_owner
  foreign key (class_id,teacher_id) references public.class(id,teacher_id) on delete cascade;
create unique index if not exists clinic_slot_scope_day
  on public.clinic_slot(teacher_id,class_id,weekday) nulls not distinct;
alter table public.clinic_slot drop constraint if exists clinic_slot_teacher_id_weekday_key;
create unique index if not exists clinic_attendance_scope_day
  on public.clinic_attendance(teacher_id,student_id,date,clinic_slot_id);
alter table public.clinic_attendance drop constraint if exists clinic_attendance_teacher_id_student_id_date_key;
notify pgrst, 'reload schema';
commit;
