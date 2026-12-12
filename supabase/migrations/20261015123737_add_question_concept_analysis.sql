-- Optional, automatically generated review metadata. Existing tags, answers and scores stay independent.
alter table public.exam_question add column if not exists concept_analysis jsonb;
comment on column public.exam_question.concept_analysis is
  'Versioned AI review topic with independent assessments and input hash. NULL/failed evidence uses existing broad types. No original-explanation copy.';

-- Classification and freshness checks belong to application code, not DB functions/triggers.
-- Also remove the two objects from an earlier draft if it was applied manually.
drop trigger if exists invalidate_question_concept_analysis on public.exam_question;
drop trigger if exists invalidate_question_concept_group on public.exam_question;
drop function if exists public.invalidate_question_concept_analysis();
drop function if exists public.invalidate_question_concept_group();
