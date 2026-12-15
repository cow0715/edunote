-- Host-only edunote_ask sessions. Expiry is absolute and clients cannot extend it.
create table if not exists public.homepage_ask_session (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  owner_key text not null check (owner_key ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null default (now() + interval '24 hours')
);
create index if not exists homepage_ask_session_expiry on public.homepage_ask_session (expires_at);
create index if not exists homepage_ask_session_owner on public.homepage_ask_session (owner_key);
alter table public.homepage_ask_session enable row level security;
revoke all on public.homepage_ask_session from public, anon, authenticated, service_role;
grant select, delete, insert(token_hash, owner_key) on public.homepage_ask_session to service_role;

-- Keep consent evidence separate from an editor's decision to display the answer.
alter table public.homepage_question
  add column if not exists public_consent_at timestamptz,
  add column if not exists public_consent_version text;
