begin;
create or replace function public.save_course_kakao_login(p_token_hash text, p_kakao_id text, p_student_login boolean, p_phone text)
returns void language plpgsql set search_path = '' as $$
declare
  pending_phone text;
begin
  if p_student_login then
    update public.course_session set signup_phone = null
      where kakao_id = p_kakao_id and signup_phone is not null;
    if not exists(select 1 from public.course_membership where kakao_id=p_kakao_id and student_id is not null)
      then pending_phone:=p_phone; end if;
  end if;
  insert into public.course_session(token_hash,kakao_id,expires_at,signup_phone)
    values (p_token_hash,p_kakao_id,now() + interval '7 days',pending_phone);
end;
$$;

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
      m.id,t.title,total-correct,'pending'
    from public.vocab_test t left join public.course_membership m on m.student_id = new.student_id
    where t.id = new.test_id and t.is_active
    on conflict (test_id,student_id) do nothing;
  return new;
end;
$$;
create or replace function public.claim_course_retry_notice(p_test_id uuid, p_student_id uuid)
returns table(phone text, title text, mistakes integer) language plpgsql set search_path = '' as $$
declare
  notice public.course_vocab_retry_notice;
  recipient text;
begin
  select * into notice from public.course_vocab_retry_notice
    where test_id = p_test_id and student_id = p_student_id and delivery_status = 'pending' for update;
  if not found then return; end if;
  select public.course_roster_mobile(s.phone) into recipient from public.course_membership m
    join public.student s on s.id=m.student_id
    join public.course_vocab_check q on q.student_id = m.student_id and q.test_id = p_test_id
    join public.vocab_test t on t.id = q.test_id and t.is_active
    join public.week w on w.id = t.week_id
    join public.class c on c.id = w.class_id and c.archived_at is null
    join public.class_student cs on cs.class_id = c.id and cs.student_id = q.student_id
      and cs.left_at is null and cs.joined_at <= now()
    where m.id = notice.membership_id and m.student_id = p_student_id
      and jsonb_array_length(q.online_rounds) = notice.round_number;
  if not found then
    update public.course_vocab_retry_notice set delivery_status='skipped',status_updated_at=now()
      where test_id=p_test_id and student_id=p_student_id;
    return;
  end if;
  if recipient is null or recipient !~ '^01[016789][0-9]{7,8}$' then recipient:=null; end if;
  update public.course_vocab_retry_notice set delivery_status = case when recipient is null then 'no_phone' else 'sending' end,
    phone_last4 = right(recipient,4), status_updated_at = now()
    where test_id = p_test_id and student_id = p_student_id;
  if recipient is not null then return query select recipient, notice.test_title, notice.wrong_count; end if;
end;
$$;
commit;

