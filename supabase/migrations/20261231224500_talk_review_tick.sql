-- Install in both environments. Only schedule the dispatcher in production after routing is live.
begin;
create table public.talk_review_tick (
  singleton boolean primary key default true check(singleton),
  issued_at timestamptz not null,
  claimed_at timestamptz,
  ticket_hash bytea,
  request_id bigint not null
);
alter table public.talk_review_tick enable row level security;
revoke all on public.talk_review_tick from public,anon,authenticated,service_role;

-- pg_net only receives a short-lived, single-purpose ticket. No reusable credentials.
create function public.dispatch_talk_review_tick() returns void
language plpgsql security invoker set search_path='' as $$
declare
  ticket text;
  request_id bigint;
begin
  perform pg_advisory_xact_lock(21443,118);
  if exists(select from public.talk_review_tick where issued_at>now()-interval '25 minutes') then return; end if;
  ticket := encode(extensions.gen_random_bytes(32),'hex');
  request_id := net.http_post(
    url := 'https://admin.chujihye.com/api/cron/talk-reviews',
    headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer tick.'||ticket),
    body := '{}'::jsonb, timeout_milliseconds := 65000);
  insert into public.talk_review_tick(singleton,issued_at,ticket_hash,request_id)
  values(true,now(),sha256(convert_to(ticket,'UTF8')),request_id)
  on conflict(singleton) do update set issued_at=excluded.issued_at,claimed_at=null,
    ticket_hash=excluded.ticket_hash,request_id=excluded.request_id;
end $$;
revoke all on function public.dispatch_talk_review_tick() from public,anon,authenticated,service_role;

create function public.claim_talk_review_tick(p_ticket text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_ticket is null or p_ticket !~ '^[0-9a-f]{64}$' then return false; end if;
  update public.talk_review_tick set claimed_at=clock_timestamp(),ticket_hash=null
  where singleton and claimed_at is null and issued_at>clock_timestamp()-interval '2 minutes'
    and ticket_hash=sha256(convert_to(p_ticket,'UTF8'));
  return found;
end $$;
revoke all on function public.claim_talk_review_tick(text) from public,anon,authenticated;
grant execute on function public.claim_talk_review_tick(text) to service_role;

-- Reduce only the review-sync tolerance after moving to a half-hour clock.
do $$
declare
  definition text := pg_get_functiondef('public.observe_schedule(text,text)'::regprocedure);
  previous text := $old$when 'talk-reviews' then interval '8 hours'$old$;
begin
  if strpos(definition,previous)=0 then raise exception 'Review schedule thresholds before migrating'; end if;
  execute replace(definition,previous,$new$when 'talk-reviews' then interval '65 minutes'$new$);
end $$;
commit;
