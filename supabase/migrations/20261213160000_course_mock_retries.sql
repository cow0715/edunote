-- Original OMR answers and submitted_at remain the basis for grade reports.
alter table public.course_attempt
  add column if not exists retry_rounds jsonb not null default '[]'::jsonb,
  add column if not exists retry_count integer generated always as (jsonb_array_length(retry_rounds)) stored,
  add column if not exists retry_notice text,
  add column if not exists retry_message_id text;
