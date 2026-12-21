begin;
create table public.course_homework_sheet (
  id uuid primary key default gen_random_uuid(),
  week_id uuid not null references public.week(id) on delete cascade,
  student_id uuid not null references public.student(id) on delete cascade,
  submitted boolean not null,
  completed text[] not null,
  remaining text[] not null,
  checks integer not null default 0 check (checks between 0 and 2),
  revision integer not null default 0,
  unique(week_id,student_id)
);
create table public.course_homework_notice (
  id uuid primary key default gen_random_uuid(),
  sheet_id uuid not null references public.course_homework_sheet(id) on delete cascade,
  revision integer not null,
  stage integer not null,
  items text[] not null,
  status text not null default 'pending',
  message_id text,
  unique(sheet_id,revision)
);
alter table public.course_homework_sheet enable row level security;
alter table public.course_homework_notice enable row level security;
revoke all on public.course_homework_sheet,public.course_homework_notice from public,anon,authenticated;
grant select,insert,update on public.course_homework_sheet,public.course_homework_notice to service_role;

create function public.save_homework_sheet(p_week uuid,p_student uuid,p_revision integer,
  p_submitted boolean,p_completed text[],p_remaining text[],p_question text)
returns uuid language plpgsql set search_path='' as $$
declare
  sheet public.course_homework_sheet;
  notice uuid;
  notify boolean := true;
begin
  if p_revision = -1 then
    insert into public.course_homework_sheet(week_id,student_id,submitted,completed,remaining)
    values(p_week,p_student,p_submitted,p_completed,p_remaining) returning * into sheet;
  else
    select * into strict sheet from public.course_homework_sheet
      where week_id=p_week and student_id=p_student and revision=p_revision for update;
    if (sheet.submitted or cardinality(sheet.remaining || sheet.completed)>0) and
      (not (p_completed <@ sheet.remaining) or cardinality(p_remaining)>0) or
      (sheet.checks=2 and cardinality(p_completed)=0 and p_submitted=sheet.submitted)
      then raise exception 'invalid recheck'; end if;
    notify := sheet.checks<2;
    update public.course_homework_sheet set completed=completed || p_completed,
      remaining=array(select x from unnest(sheet.remaining) x where not (x=any(p_completed))) || p_remaining,
      checks=case when cardinality(sheet.remaining)>0 then least(checks+1,2) else checks end,
      revision=revision+1, submitted=submitted or p_submitted
      where id=sheet.id returning * into sheet;
    update public.course_homework_notice set status='superseded' where sheet_id=sheet.id and status='pending';
  end if;
  if p_question<>'' then
    insert into public.course_activity(week_id,student_id,kind,title) values(p_week,p_student,'question',p_question);
  end if;
  if cardinality(sheet.remaining)>0 and notify then
    insert into public.course_homework_notice(sheet_id,revision,stage,items)
      values(sheet.id,sheet.revision,sheet.checks,sheet.remaining) returning id into notice;
  end if;
  return notice;
end;
$$;
revoke all on function public.save_homework_sheet(uuid,uuid,integer,boolean,text[],text[],text) from public,anon,authenticated;
grant execute on function public.save_homework_sheet(uuid,uuid,integer,boolean,text[],text[],text) to service_role;
commit;
