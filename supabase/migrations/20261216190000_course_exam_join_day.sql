-- Compare the Korean lesson date, not the time the paper was uploaded.
create or replace function public.sync_course_exam_dates(p_class uuid, p_student uuid, p_week uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(162616,pg_catalog.hashtext(p_class::text));
  -- The FK cascades to attempts. Lock first, then recheck in a new statement
  -- so a concurrent submission cannot be removed with its recipient.
  perform 1 from public.course_exam_recipient r
    join public.course_exam e on e.id=r.exam_id
    join public.week w on w.id=e.week_id
    join public.class_student cs on cs.class_id=w.class_id and cs.student_id=r.student_id
    where w.class_id=p_class and (p_student is null or cs.student_id=p_student)
      and (p_week is null or w.id=p_week) and cs.left_at is null
      and w.start_date < (cs.joined_at at time zone 'Asia/Seoul')::date
    order by r.exam_id,r.student_id for update of r;
  delete from public.course_exam_recipient r using public.course_exam e, public.week w, public.class_student cs
    where e.id=r.exam_id and w.id=e.week_id and cs.class_id=w.class_id and cs.student_id=r.student_id
      and w.class_id=p_class and (p_student is null or cs.student_id=p_student)
      and (p_week is null or w.id=p_week) and cs.left_at is null
      and w.start_date < (cs.joined_at at time zone 'Asia/Seoul')::date
      and not exists(select 1 from public.course_attempt a where a.exam_id=r.exam_id and a.student_id=r.student_id);
  insert into public.course_exam_recipient(exam_id,student_id)
    select e.id,cs.student_id from public.week w
    join public.course_exam e on e.week_id=w.id
    join public.class_student cs on cs.class_id=w.class_id
    join public.class c on c.id=w.class_id
    join public.student s on s.id=cs.student_id and s.teacher_id=c.teacher_id
    where w.class_id=p_class and cs.left_at is null and c.archived_at is null
      and (p_student is null or cs.student_id=p_student)
      and (p_week is null or w.id=p_week)
      and w.start_date >= (cs.joined_at at time zone 'Asia/Seoul')::date
    on conflict do nothing;
end $$;
revoke all on function public.sync_course_exam_dates(uuid,uuid,uuid) from public,anon,authenticated;

create or replace function public.snapshot_course_exam_recipients() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if tg_table_name='course_exam' then
    perform public.sync_course_exam_dates(w.class_id,null,w.id) from public.week w where w.id=new.week_id;
  elsif tg_table_name='class_student' then
    if new.left_at is null then
      perform public.sync_course_exam_dates(new.class_id,new.student_id,null);
    end if;
  elsif tg_table_name='week' then
    perform public.sync_course_exam_dates(new.class_id,null,new.id);
  end if;
  return new;
end $$;
revoke all on function public.snapshot_course_exam_recipients() from public,anon,authenticated;
create trigger course_exam_enrollment_date after insert or update of joined_at,left_at on public.class_student
  for each row execute function public.snapshot_course_exam_recipients();
create trigger course_exam_week_date after update of start_date on public.week
  for each row when (old.start_date is distinct from new.start_date)
  execute function public.snapshot_course_exam_recipients();
