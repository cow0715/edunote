-- Previous public snapshots only. Draft saves never enter this table.
create table if not exists public.homepage_history (
  id bigint generated always as identity primary key,
  published_at timestamptz not null,
  body jsonb not null
);
alter table public.homepage_history enable row level security;
revoke all on public.homepage_history from public, anon, authenticated;
grant select on public.homepage_history to authenticated;
drop policy if exists homepage_history_editor on public.homepage_history;
create policy homepage_history_editor on public.homepage_history for select to authenticated
using (exists (select 1 from public.homepage_editor where auth_id = (select auth.uid())));

create or replace function public.archive_homepage_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.homepage_history (published_at, body) values (old.updated_at, old.body);
  delete from public.homepage_history where id in (
    select id from public.homepage_history order by id desc offset 5
  );
  return new;
end;
$$;
revoke all on function public.archive_homepage_publication() from public, anon, authenticated;
drop trigger if exists archive_homepage_publication on public.homepage_document;
create trigger archive_homepage_publication after update on public.homepage_document
for each row when (old.kind = 'public' and new.kind = 'public' and old.body is distinct from new.body)
execute function public.archive_homepage_publication();
