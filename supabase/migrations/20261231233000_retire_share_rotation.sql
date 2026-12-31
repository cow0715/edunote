begin;
-- Retire the bulk rotation RPC only. Keep all issued links and their existing expiry dates.
drop function if exists public.rotate_share_tokens(integer);
delete from public.schedule_health where job='rotate-share-tokens';
alter table public.schedule_health drop constraint schedule_health_job_check;
alter table public.schedule_health add constraint schedule_health_job_check
  check (job in ('kakao-unlink','course-retry-notices','sync-costs','kakao-alerts',
    'maintenance','talk-reviews','schedule-health','lesson-notices'));
commit;
