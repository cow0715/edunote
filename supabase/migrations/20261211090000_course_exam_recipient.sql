begin;
-- Freeze eligibility when the teacher opens the exam, for both registration paths.
lock table public.course_exam, public.course_attempt in share row exclusive mode;

create table public.course_exam_recipient (
  exam_id uuid not null references public.course_exam(id) on delete cascade,
  student_id uuid not null references public.student(id) on delete cascade,
  primary key (exam_id, student_id)
);
create index course_exam_recipient_student on public.course_exam_recipient(student_id,exam_id);
alter table public.course_exam_recipient enable row level security;
revoke all on public.course_exam_recipient from public, anon, authenticated;
grant select, insert on public.course_exam_recipient to service_role;

create function public.snapshot_course_exam_recipients() returns trigger
language plpgsql set search_path='' as $$
begin
  insert into public.course_exam_recipient (exam_id,student_id)
  select distinct new.id, cs.student_id
  from public.week w join public.class_student cs on cs.class_id=w.class_id
  where w.id=new.week_id and cs.joined_at<=new.created_at
    and (cs.left_at is null or cs.left_at>new.created_at);
  return new;
end;
$$;
revoke all on function public.snapshot_course_exam_recipients() from public, anon, authenticated;
create trigger course_exam_snapshot_recipients after insert on public.course_exam
for each row execute function public.snapshot_course_exam_recipients();

-- Reconstruct older rosters from enrollment dates and preserve every actual submission.
insert into public.course_exam_recipient (exam_id,student_id)
select e.id, cs.student_id from public.course_exam e
join public.week w on w.id=e.week_id join public.class_student cs on cs.class_id=w.class_id
where cs.joined_at<=e.created_at and (cs.left_at is null or cs.left_at>e.created_at)
union select exam_id,student_id from public.course_attempt;

alter table public.course_attempt add constraint course_attempt_recipient_fk
foreign key (exam_id,student_id) references public.course_exam_recipient(exam_id,student_id) on delete cascade;

commit;
