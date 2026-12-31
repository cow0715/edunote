begin;
-- Existing installations skip earlier bootstrap files. Require compatible
-- shared links and photo receipts before changing any learning permissions.
do $$
begin
  if exists (select from pg_attribute a join (values
    ('public.vocab_word'::regclass,'example_sentence','text'::regtype),
    ('public.vocab_word'::regclass,'example_translation','text'::regtype),
    ('public.student_vocab_answer'::regclass,'retake_answer','text'::regtype),
    ('public.student_vocab_answer'::regclass,'retake_is_correct','boolean'::regtype),
    ('public.week_score'::regclass,'vocab_retake_correct','integer'::regtype)
  ) v(tbl,col,typ) on a.attrelid=v.tbl and a.attname=v.col
  where not a.attisdropped and a.atttypid<>v.typ) then
    raise exception 'Incompatible vocabulary column type';
  end if;
  if not exists (select 1 from pg_attribute where attrelid='public.student'::regclass
      and attname='share_token' and atttypid='uuid'::regtype and not attisdropped)
    or not exists (select 1 from pg_attribute where attrelid='public.exam_photo_job_item'::regclass
      and attname='finalized_grade_version' and atttypid='jsonb'::regtype and not attisdropped and not attnotnull)
    then raise exception 'Review share token and grade receipt schema before upgrading'; end if;
end $$;

-- Historical version 20260330000001 was shared by the retake and example
-- scripts. A single ledger entry does not establish which one ran.
-- Restore either missing half without updating any recorded answer or example.
alter table public.vocab_word
  add column if not exists example_sentence text,
  add column if not exists example_translation text;
alter table public.student_vocab_answer
  add column if not exists retake_answer text,
  add column if not exists retake_is_correct boolean;
alter table public.week_score
  add column if not exists vocab_retake_correct integer;
commit;
