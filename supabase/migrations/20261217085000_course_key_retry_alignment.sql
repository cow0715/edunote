create or replace function public.correct_course_key(p_week uuid,p_exam uuid,p_before jsonb,p_after jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare a record; last_round jsonb; pending jsonb;
begin
 update public.week set course_policy=coalesce(course_policy,'{"mock":"open","vocab":"open"}'::jsonb)||'{"parent":"closed"}'::jsonb where id=p_week;
 update public.course_exam set items=p_after,results_public=false where id=p_exam and week_id=p_week and items=p_before;
 if not found then raise exception 'exam changed'; end if;
 -- Retain original round answers and displayed historical result. Changed
 -- answers that are now wrong require confirmation even after an earlier pass.
 for a in select student_id,answers,retry_rounds from public.course_attempt
          where exam_id=p_exam and retry_count>0 for update loop
   last_round:=a.retry_rounds->-1;
   select coalesce(jsonb_agg(i+1 order by i),'[]'::jsonb) into pending
   from generate_series(0,jsonb_array_length(p_after)-1) as g(i)
   where (p_after->i->>'answer') is distinct from (a.answers->>i)
     and ((p_after->i->>'answer') is distinct from (p_before->i->>'answer')
       or (last_round->'remaining') @> jsonb_build_array(i+1));
   if pending is distinct from last_round->'remaining' then
     update public.course_attempt set retry_rounds=jsonb_set(a.retry_rounds,'{-1}',
       last_round || jsonb_build_object('originalRemaining',coalesce(last_round->'originalRemaining',last_round->'remaining'),'remaining',pending))
     where exam_id=p_exam and student_id=a.student_id;
   end if;
 end loop;
end $$;
revoke all on function public.correct_course_key(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.correct_course_key(uuid,uuid,jsonb,jsonb) to service_role;