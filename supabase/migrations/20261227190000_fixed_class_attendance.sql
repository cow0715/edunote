begin;
-- A null week disables registration without invalidating the printed code.
alter table public.course_class_qr
  alter column week_id drop not null,
  drop constraint course_class_qr_week_id_fkey,
  add constraint course_class_qr_week_id_fkey foreign key(week_id) references public.week(id) on delete set null,
  add column starts time,
  add column ends time,
  add constraint qr_lesson_hours check ((starts is null and ends is null) or (starts is not null and ends is not null and starts<ends));

alter table public.attendance
  add column scanned_at timestamptz,
  add column qr_review boolean not null default false,
  add column qr_notice text,
  add column qr_previous text,
  add column qr_claimed_at timestamptz,
  add column qr_revision integer not null default 0;

create table if not exists public.attendance_delivery (
  attendance_id uuid references public.attendance(id) on delete cascade,
  revision integer not null,
  recipient text not null,
  state text not null default 'unknown',
  message_id text,
  created_at timestamptz not null default now(),
  primary key(attendance_id,revision,recipient)
);
alter table public.attendance_delivery enable row level security;
revoke all on public.attendance_delivery from public,anon,authenticated;
grant select,insert,update on public.attendance_delivery to service_role;

create function public.save_fixed_qr(p_teacher uuid,p_class uuid,p_week uuid,p_token text,p_rotate boolean,p_starts time,p_ends time)
returns text language plpgsql set search_path='' as $$
declare result text;
begin
  perform 1 from public.class where id=p_class and teacher_id=p_teacher and learning_mode='csat' and archived_at is null for update;
  if not found or (p_week is not null and not exists(select 1 from public.week where id=p_week and class_id=p_class)) then
    raise exception 'invalid class or week';
  end if;
  if p_rotate then delete from public.course_class_qr where class_id=p_class; end if;
  delete from public.course_class_qr where class_id=p_class and expires_at<>'infinity';
  if p_week is null then
    delete from public.course_class_qr_draft where qr_token in (select token from public.course_class_qr where class_id=p_class);
  end if;
  insert into public.course_class_qr(class_id,week_id,token,expires_at,starts,ends)
    values(p_class,p_week,p_token,'infinity',p_starts,p_ends)
    on conflict(class_id) do update set week_id=excluded.week_id, starts=excluded.starts, ends=excluded.ends
    returning token into result;
  return result;
end;
$$;

create function public.scan_class_attendance(p_token text,p_student uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
  q public.course_class_qr%rowtype;
  local_now timestamp := now() at time zone 'Asia/Seoul';
  day date := local_now::date;
  a public.attendance%rowtype;
  result text;
begin
  select qr.* into q from public.course_class_qr qr join public.class c on c.id=qr.class_id
    where qr.token=p_token and qr.expires_at='infinity' and c.archived_at is null and c.learning_mode='csat' for share of qr,c;
  if not found then return jsonb_build_object('status','closed'); end if;
  perform 1 from public.class_student where class_id=q.class_id and student_id=p_student and left_at is null and joined_at<=now() for share;
  if not found then return jsonb_build_object('status','other'); end if;
  perform 1 from public.week where class_id=q.class_id and start_date=day for share;
  if not found then return jsonb_build_object('status','holiday'); end if;
  if q.starts is not null and (local_now<day+q.starts-interval '60 minutes' or local_now>day+q.ends+interval '30 minutes') then
    return jsonb_build_object('status','outside');
  end if;
  insert into public.attendance as old(class_id,student_id,date,status,scanned_at,qr_notice)
    values(q.class_id,p_student,day,case when local_now>day+q.starts then 'late' else 'present' end,now(),'pending')
    on conflict(class_id,student_id,date) do update set
      scanned_at=now(),qr_revision=0,qr_review=old.status='absent',qr_notice=case when old.status<>'absent' then 'pending' end
      where old.scanned_at is null returning * into a;
  if found then
    result:=case when a.qr_review then 'review' else a.status end;
  else
    select * into a from public.attendance where class_id=q.class_id and student_id=p_student and date=day;
    result:=case when a.status='absent' then 'review' else 'duplicate' end;
  end if;
  return jsonb_build_object('status',result,'time',to_char(a.scanned_at at time zone 'Asia/Seoul','HH24:MI'),'id',a.id);
end;
$$;

-- Use the same row lock for manual saves and scans. Revision 0 is the one arrival.
create function public.edit_class_attendance(p_class uuid,p_date date,p_rows jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  r jsonb;
  a public.attendance%rowtype;
  events jsonb := '[]';
  next_status text;
  send boolean;
begin
  for r in select value from jsonb_array_elements(p_rows) order by value->>'student_id' loop
    next_status:=r->>'status';
    if next_status not in ('present','absent','late') or not exists(
      select 1 from public.class_student where class_id=p_class and student_id=(r->>'student_id')::uuid
    ) then raise exception 'invalid attendance'; end if;
    insert into public.attendance(class_id,student_id,date,status,note)
      values(p_class,(r->>'student_id')::uuid,p_date,next_status,r->>'note')
      on conflict(class_id,student_id,date) do nothing;
    if found then continue; end if;
    select * into a from public.attendance where class_id=p_class and student_id=(r->>'student_id')::uuid and date=p_date for update;
    if r ? 'expected' and a.status<>r->>'expected' then raise exception 'attendance changed'; end if;
    if a.status=next_status and not a.qr_review then
      if r->>'retry'='true' and a.qr_notice in ('failed','no_phone') and a.date=(now() at time zone 'Asia/Seoul')::date then
        update public.attendance set qr_notice='pending' where id=a.id;
        events:=events||jsonb_build_object('id',a.id,'revision',a.qr_revision,'previous',a.qr_previous);
      end if;
      continue;
    end if;
    if a.qr_notice='sending' then
      if a.qr_claimed_at>now()-interval '2 minutes' then raise exception 'sending'; end if;
      a.qr_notice:='unknown';
    end if;
    send:=coalesce((r->>'notify')::boolean,false) and a.scanned_at is not null and
      ((a.qr_review and next_status<>'absent') or (a.status<>next_status and exists(
        select 1 from public.attendance_delivery where attendance_id=a.id and state in ('accepted','delivered','unknown'))));
    update public.attendance set status=next_status,qr_review=false,
      qr_revision=case when a.qr_review then 0 else a.qr_revision+1 end,
      qr_previous=a.status,
      qr_notice=case when send then 'pending' when a.qr_notice in ('pending','failed','no_phone') then 'skipped' else a.qr_notice end
      where id=a.id;
    if send then events:=events||jsonb_build_object('id',a.id,'revision',case when a.qr_review then 0 else a.qr_revision+1 end,'previous',a.status); end if;
  end loop;
  return events;
end;
$$;
revoke all on function public.save_fixed_qr(uuid,uuid,uuid,text,boolean,time,time),public.scan_class_attendance(text,uuid),public.edit_class_attendance(uuid,date,jsonb) from public,anon,authenticated;
grant execute on function public.save_fixed_qr(uuid,uuid,uuid,text,boolean,time,time),public.scan_class_attendance(text,uuid),public.edit_class_attendance(uuid,date,jsonb) to service_role;
commit;
