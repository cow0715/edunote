-- Only a digest of the OAuth state and the browser secret is stored.
-- Consumed with a single DELETE ... WHERE ... RETURNING view.
create table if not exists public.ask_oauth_state (
  proof_hash text primary key check (proof_hash ~ '^[0-9a-f]{64}$'),
  view text not null check (view in ('write','mine')),
  expires_at timestamptz not null default (now() + interval '10 minutes')
);
create index if not exists ask_oauth_state_expiry on public.ask_oauth_state(expires_at);
alter table public.ask_oauth_state enable row level security;
revoke all on public.ask_oauth_state from public, anon, authenticated, service_role;
grant select, delete, insert(proof_hash,view) on public.ask_oauth_state to service_role;
