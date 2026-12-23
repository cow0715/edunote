-- Email-only assistants. Legacy phone invitations confer no access.
create table if not exists public.assistant_account (
 auth_id uuid primary key references auth.users(id) on delete cascade,
 teacher_id uuid not null references public.teacher(id) on delete cascade,
 name text not null check (char_length(name) between 1 and 40),
 email text not null unique,
 class_ids uuid[] not null default '{}',
 revision uuid not null default gen_random_uuid()
);
alter table public.assistant_account enable row level security;
revoke all on public.assistant_account from public, anon, authenticated;
grant select, insert, update, delete on public.assistant_account to service_role;
create index if not exists assistant_owner_idx on public.assistant_account(teacher_id);
drop function if exists public.accept_assistant_invitation(text,text,text,text);
