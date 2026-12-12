begin;
alter table public.course_homework_sheet add column learning_log jsonb;
create function public.save_course_learning_log(p_week uuid,p_student uuid,p_revision integer,
  p_submitted boolean,p_completed text[],p_remaining text[],p_question text,p_log jsonb)
returns uuid language plpgsql set search_path='' as $$
declare notice uuid; q jsonb;
begin
  notice := public.save_homework_sheet(p_week,p_student,p_revision,p_submitted,p_completed,p_remaining,p_question);
  update public.course_homework_sheet set learning_log=p_log
    where week_id=p_week and student_id=p_student and learning_log is null;
  if not found then raise exception 'learning log already recorded'; end if;
  for q in select value from jsonb_array_elements(p_log->'questions') loop
    insert into public.course_activity(week_id,student_id,kind,title,staff_note,state)
    values(p_week,p_student,'question',(q->>'number')||'번 · '||(q->>'text'),nullif(q->>'answer',''),
      case when coalesce(q->>'answer','')='' then 'open' else 'confirmed' end);
  end loop;
  return notice;
end;
$$;
revoke all on function public.save_course_learning_log(uuid,uuid,integer,boolean,text[],text[],text,jsonb) from public,anon,authenticated;
grant execute on function public.save_course_learning_log(uuid,uuid,integer,boolean,text[],text[],text,jsonb) to service_role;
commit;
