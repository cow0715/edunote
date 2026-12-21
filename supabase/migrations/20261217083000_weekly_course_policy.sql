alter table public.week add column if not exists course_policy jsonb;
alter table public.week alter column course_policy set default '{"mock":"closed","vocab":"closed","parent":"closed"}'::jsonb;
create or replace function public.correct_course_key(p_week uuid,p_exam uuid,p_before jsonb,p_after jsonb)
returns void language plpgsql security invoker set search_path='' as $$
begin
 update public.week set course_policy=coalesce(course_policy,'{"mock":"open","vocab":"open"}'::jsonb)||'{"parent":"closed"}'::jsonb where id=p_week;
 update public.course_exam set items=p_after,results_public=false where id=p_exam and week_id=p_week and items=p_before;
 if not found then raise exception 'exam changed'; end if;
end $$;
revoke all on function public.correct_course_key(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.correct_course_key(uuid,uuid,jsonb,jsonb) to service_role;