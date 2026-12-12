alter table public.course_vocab_check
  add column if not exists online_rounds jsonb not null default '[]'::jsonb,
  add column if not exists revision integer not null default 0;
