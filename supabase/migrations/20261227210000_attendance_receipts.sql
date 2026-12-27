begin;
alter table public.attendance add column qr_partial boolean not null default false;
alter table public.attendance_delivery
  add column next_check timestamptz default now(),
  add column fallback_enabled boolean not null default false;
create index attendance_delivery_due on public.attendance_delivery(next_check)
  where state in ('accepted','unknown') and message_id <> '';

-- Compute the latest attempt from all guardians, including a sibling already delivered before retry.
create function public.aggregate_attendance_notice() returns trigger language plpgsql set search_path='' as $$
declare
  failed boolean;
  completed boolean;
  uncertain boolean;
  waiting boolean;
begin
  new.qr_partial:=false;
  if new.qr_notice in ('accepted','failed','delivered','unknown') and old.qr_revision=new.qr_revision then
    select bool_or(state='failed'),bool_or(state='delivered'),bool_or(state='unknown'),bool_or(state='accepted')
      into failed,completed,uncertain,waiting from public.attendance_delivery
      where attendance_id=new.id and revision=new.qr_revision;
    if failed is not null then
      new.qr_partial:=failed and completed;
      new.qr_notice:=case when uncertain then 'unknown' when waiting then 'accepted'
        when failed then 'failed' else 'delivered' end;
    end if;
  end if;
  return new;
end;
$$;
create trigger attendance_notice_summary before update of qr_notice on public.attendance
  for each row execute function public.aggregate_attendance_notice();

-- Lease a batch across all workers. No phone numbers or guardian hashes leave the database.
create function public.claim_attendance_receipts() returns table(mid text, fallback boolean, overdue boolean)
language sql set search_path='' as $$
  with due as (
    select d.attendance_id,d.revision,d.recipient from public.attendance_delivery d
    where d.state in ('accepted','unknown') and d.message_id<>'' and d.next_check<=now()
    order by d.next_check limit 50 for update skip locked
  )
  update public.attendance_delivery d set next_check=now()+interval '15 seconds'
    from due where (d.attendance_id,d.revision,d.recipient)=(due.attendance_id,due.revision,due.recipient)
    returning d.message_id,d.fallback_enabled,d.created_at<now()-interval '24 hours';
$$;

create function public.apply_attendance_receipts(results jsonb) returns void
language plpgsql set search_path='' as $$
declare item record;
begin
  for item in
    select d.attendance_id,d.revision,d.message_id,x.state
    from public.attendance_delivery d join jsonb_to_recordset(results) x(mid text,state text) on x.mid=d.message_id
    where d.message_id<>'' and x.state in ('delivered','failed','unknown')
    order by d.attendance_id,d.message_id
  loop
    perform 1 from public.attendance where id=item.attendance_id for update;
    update public.attendance_delivery set state=item.state,next_check=null
      where attendance_id=item.attendance_id and revision=item.revision and message_id=item.message_id
        and state in ('accepted','unknown') and next_check is not null;
    if found then
      update public.attendance set qr_notice=qr_notice
        where id=item.attendance_id and qr_revision=item.revision and qr_notice in ('accepted','unknown','failed');
    end if;
  end loop;
end;
$$;
revoke execute on function public.claim_attendance_receipts(),public.apply_attendance_receipts(jsonb),public.aggregate_attendance_notice() from public,anon,authenticated;
grant execute on function public.claim_attendance_receipts(),public.apply_attendance_receipts(jsonb) to service_role;
commit;
