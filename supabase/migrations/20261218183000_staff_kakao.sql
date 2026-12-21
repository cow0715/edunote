begin;
create table if not exists public.staff_kakao (
  auth_id uuid primary key references auth.users(id) on delete cascade,
  kakao_id text not null unique,
  linked_at timestamptz not null default now()
);
create table if not exists public.staff_link_request (
  state_hash text primary key,
  auth_id uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
alter table public.staff_kakao enable row level security;
alter table public.staff_link_request enable row level security;
revoke all on public.staff_kakao,public.staff_link_request from public,anon,authenticated;
grant select,insert,delete on public.staff_kakao,public.staff_link_request to service_role;
create trigger staff_link_guard before insert on public.staff_kakao
  for each row execute function public.kakao_unlink_login_guard();
create or replace function public.unlink_staff_kakao() returns trigger language plpgsql set search_path='' as $$
begin
  delete from public.staff_kakao where kakao_id=new.kakao_id;
  return new;
end $$;
revoke all on function public.unlink_staff_kakao() from public,anon,authenticated;
create trigger unlink_staff after insert or update of kakao_id on public.kakao_unlink_job
  for each row when (new.kakao_id is not null) execute function public.unlink_staff_kakao();
commit;
