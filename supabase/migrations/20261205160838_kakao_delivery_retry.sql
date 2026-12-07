-- NULL message means already delivered, including historical deduplication rows.
alter table public.kakao_operational_delivery
  add column if not exists message text,
  add column if not exists issue_id text,
  add column if not exists lease_token uuid,
  add column if not exists lease_until timestamptz not null default '-infinity';

create index if not exists kakao_operational_pending
  on public.kakao_operational_delivery(lease_until) where message is not null;

create or replace function public.claim_kakao_operational_delivery(
  p_event text, p_message text, p_issue text, p_token uuid
) returns boolean language sql security invoker set search_path = '' as $$
  with claimed as (
    insert into public.kakao_operational_delivery as d(event_id, message, issue_id, lease_token, lease_until)
    values (p_event, p_message, p_issue, p_token, now() + interval '2 minutes')
    on conflict (event_id) do update set lease_token = excluded.lease_token, lease_until = excluded.lease_until
      where d.message is not null and d.lease_until <= now()
    returning 1
  ) select exists(select from claimed)
$$;
revoke all on function public.claim_kakao_operational_delivery(text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.claim_kakao_operational_delivery(text,text,text,uuid) to service_role;
