begin;
create or replace function public.record_vocab_retry_notice()
returns trigger language plpgsql set search_path = '' as $$
declare
  n integer := jsonb_array_length(new.online_rounds);
  total integer;
  correct integer;
  finalized integer;
begin
  if n = 0 then return new; end if;
  select count(*), count(*) filter (where item->>'verdict' = 'correct'),
    count(*) filter (where item->>'verdict' in ('correct','wrong')) into total, correct, finalized
    from jsonb_array_elements(new.online_rounds->(n-1)) item;
  if total = 0 or finalized <> total or (n = 1 and coalesce(new.online_rounds->0->0->>'paper','false') <> 'true' and correct * 10 >= total * 9) or correct = total then return new; end if;
  insert into public.course_vocab_retry_notice
    (test_id,student_id,round_number,message,membership_id,test_title,wrong_count,delivery_status)
    select t.id,new.student_id,n,
      format('%s 재시험 안내%s채점이 완료되었습니다. 틀린 단어 %s개를 복습한 뒤 EduNote의 홈에서 재시험을 시작해 주세요.',
        t.title,chr(10),total-correct),
      m.id,t.title,total-correct,case when m.kakao_phone is null then 'no_phone' else 'pending' end
    from public.vocab_test t left join public.course_membership m on m.student_id = new.student_id
    where t.id = new.test_id and t.is_active
    on conflict (test_id,student_id) do nothing;
  return new;
end;
$$;

create trigger course_vocab_retry_notice_after_paper_insert
after insert on public.course_vocab_check for each row
execute function public.record_vocab_retry_notice();
commit;
