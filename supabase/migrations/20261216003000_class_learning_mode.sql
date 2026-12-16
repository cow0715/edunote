alter table public.class add column if not exists learning_mode text not null default 'legacy' check (learning_mode in ('legacy','csat'));
