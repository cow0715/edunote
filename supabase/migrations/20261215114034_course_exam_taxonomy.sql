-- New rows only. Do not rename, reparent or recycle tags used by school exams.
-- course_code is an immutable import key. The catalog's names and parent IDs are editable.
alter table public.concept_category
  add column if not exists exam_scope text not null default 'legacy' check (exam_scope in ('legacy','csat')),
  add column if not exists course_code text;

alter table public.concept_tag
  add column if not exists exam_scope text not null default 'legacy' check (exam_scope in ('legacy','csat')),
  add column if not exists course_code text;

-- The same name may already be used by a legacy category.
create unique index if not exists concept_category_scope_name_idx
  on public.concept_category(teacher_id, exam_scope, name);
alter table public.concept_category drop constraint if exists concept_category_teacher_id_name_key;
create unique index if not exists concept_category_course_code_idx
  on public.concept_category(teacher_id, course_code) where course_code is not null;
create unique index if not exists concept_tag_course_code_idx
  on public.concept_tag(teacher_id, course_code) where course_code is not null;

-- Keep every linked category and tag within its teacher and scope, including direct writes.
create unique index if not exists concept_category_scope_id_idx
  on public.concept_category(teacher_id, exam_scope, id);
do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.concept_tag'::regclass and conname='concept_tag_scope_category_fk') then
    -- A single FK keeps existing PostgREST embeds unambiguous. Preserve SET NULL for legacy rows.
    alter table public.concept_tag drop constraint if exists concept_tag_concept_category_id_fkey;
    alter table public.concept_tag add constraint concept_tag_scope_category_fk
      foreign key (teacher_id, exam_scope, concept_category_id)
      references public.concept_category(teacher_id, exam_scope, id) on delete set null (concept_category_id);
    alter table public.concept_tag add constraint concept_tag_csat_category_required
      check (exam_scope <> 'csat' or concept_category_id is not null);
  end if;
end $$;

-- Initial taxonomy for existing teachers. A rerun must not reset manual renames or moves.
with categories(code, name, seq) as (values
  ('listening', '듣기', 0),
  ('main', '대의파악', 1),
  ('detail', '세부정보', 2),
  ('language', '어법·어휘', 3),
  ('inference', '빈칸추론', 4),
  ('flow', '글의 흐름', 5),
  ('summarize', '요약', 6),
  ('long', '장문', 7)
)
insert into public.concept_category(teacher_id, exam_scope, course_code, name, sort_order)
select t.id, 'csat', c.code, c.name, c.seq
from public.teacher t cross join categories c
on conflict (teacher_id, course_code) where course_code is not null do nothing;

with tags(category_code, code, name, seq) as (values
  ('listening', 'listen_purpose', '말의 목적', 0),
  ('listening', 'listen_opinion', '의견 파악', 1),
  ('listening', 'listen_gist', '담화의 요지', 2),
  ('listening', 'listen_picture', '그림 일치', 3),
  ('listening', 'listen_task', '할 일', 4),
  ('listening', 'listen_price', '금액 계산', 5),
  ('listening', 'listen_reason', '이유 파악', 6),
  ('listening', 'listen_mention', '언급 유무', 7),
  ('listening', 'listen_match', '듣기 내용 일치', 8),
  ('listening', 'listen_table', '표 정보', 9),
  ('listening', 'listen_short', '짧은 대화 응답', 10),
  ('listening', 'listen_response', '긴 대화 응답', 11),
  ('listening', 'listen_situation', '상황에 맞는 말', 12),
  ('listening', 'listen_topic', '담화 주제', 13),
  ('listening', 'listen_long_mention', '담화 언급 유무', 14),
  ('main', 'purpose', '글의 목적', 0),
  ('main', 'mood', '심경/분위기', 1),
  ('main', 'claim', '주장', 2),
  ('main', 'implication', '함축 의미', 3),
  ('main', 'gist', '요지', 4),
  ('main', 'topic', '주제', 5),
  ('main', 'title', '제목', 6),
  ('detail', 'chart', '도표', 0),
  ('detail', 'content_match', '내용 일치·불일치', 1),
  ('detail', 'notice', '안내문/실용문', 2),
  ('language', 'grammar', '어법', 0),
  ('language', 'vocabulary', '어휘', 1),
  ('inference', 'blank', '빈칸 추론', 0),
  ('inference', 'blank_vocabulary', '빈칸(어휘)', 1),
  ('inference', 'blank_phrase', '빈칸(구/절)', 2),
  ('inference', 'blank_connective', '빈칸(연결어)', 3),
  ('inference', 'blank_grammar', '빈칸(문법)', 4),
  ('flow', 'irrelevant', '무관한 문장', 0),
  ('flow', 'order', '글의 순서', 1),
  ('flow', 'insert', '문장 삽입', 2),
  ('summarize', 'summary', '요약문 완성', 0),
  ('long', 'long_title', '장문 제목/주제', 0),
  ('long', 'long_vocabulary', '장문 어휘', 1),
  ('long', 'long_order', '장문 순서', 2),
  ('long', 'reference', '장문 지칭', 3),
  ('long', 'long_content_match', '장문 내용 일치', 4),
  ('long', 'long_blank', '장문 빈칸', 5),
  ('long', 'long_insert', '장문 삽입', 6)
)
insert into public.concept_tag(teacher_id, concept_category_id, exam_scope, course_code, name, sort_order)
select c.teacher_id, c.id, 'csat', t.code, t.name, t.seq
from tags t join public.concept_category c on c.exam_scope='csat' and c.course_code=t.category_code
on conflict (teacher_id, course_code) where course_code is not null do nothing;
