begin;

-- scanned_at holds the arrival time shown on the existing report.
-- Distinguish a time attested by the teacher from a QR scan.
alter table public.attendance add column if not exists manual_arrival boolean not null default false;

create or replace function public.edit_class_attendance(p_class uuid,p_date date,p_rows jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
  r jsonb;
  a public.attendance%rowtype;
  events jsonb := '[]';
  next_status text;
  send boolean;
  arrival timestamptz;
  inserted boolean;
begin
  for r in select value from jsonb_array_elements(p_rows) order by value->>'student_id' loop
    next_status:=r->>'status';
    if next_status not in ('present','absent','late') or not exists(
      select 1 from public.class_student where class_id=p_class and student_id=(r->>'student_id')::uuid
    ) then raise exception 'invalid attendance'; end if;
    insert into public.attendance(class_id,student_id,date,status,note)
      values(p_class,(r->>'student_id')::uuid,p_date,next_status,r->>'note')
      on conflict(class_id,student_id,date) do nothing;
    inserted:=found;
    select * into a from public.attendance where class_id=p_class and student_id=(r->>'student_id')::uuid and date=p_date for update;
    if inserted and not (r ? 'arrivalTime') then continue; end if;
    if not inserted and r ? 'expected' and a.status<>r->>'expected' then raise exception 'attendance changed'; end if;
    if r ? 'arrivalTime' then
      if next_status not in ('present','late') or r->>'notify' is distinct from 'true'
        or coalesce(r->>'arrivalTime','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or p_date<>(now() at time zone 'Asia/Seoul')::date
        or not exists(select 1 from public.week where class_id=p_class and start_date=p_date)
        or not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id
          where cs.class_id=p_class and cs.student_id=a.student_id and cs.left_at is null and cs.joined_at<=now() and c.archived_at is null)
      then raise exception 'invalid manual arrival'; end if;
      arrival:=(p_date+(r->>'arrivalTime')::time) at time zone 'Asia/Seoul';
      if arrival>now() then raise exception 'future arrival'; end if;
      -- A concurrent scan or a repeated submission must not enqueue another arrival.
      if a.scanned_at is not null then
        if a.status=next_status then continue; end if;
        raise exception 'attendance changed';
      end if;
      update public.attendance set status=next_status,scanned_at=arrival,manual_arrival=true,
        qr_notice='pending',qr_revision=0,qr_review=false where id=a.id;
      events:=events||jsonb_build_object('id',a.id,'revision',0);
      continue;
    end if;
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
commit;
