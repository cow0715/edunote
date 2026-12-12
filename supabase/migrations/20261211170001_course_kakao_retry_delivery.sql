begin;

-- The number belongs to the Kakao identity. Leave the academy's roster phone intact.
alter table public.course_session add column signup_phone text check (signup_phone ~ '^01[016789][0-9]{7,8}$');
alter table public.course_membership add column kakao_phone text
  check (kakao_phone is null or (student_id is not null and kakao_id is not null and kakao_phone ~ '^01[016789][0-9]{7,8}$'));

create function public.save_course_kakao_login(p_token_hash text, p_kakao_id text, p_student_login boolean, p_phone text)
returns void language plpgsql set search_path = '' as $$
declare
  pending_phone text;
begin
  if p_student_login then
    update public.course_session set signup_phone = null
      where kakao_id = p_kakao_id and signup_phone is not null;
    update public.course_membership set kakao_phone = p_phone
      where kakao_id = p_kakao_id and student_id is not null;
    if not found then pending_phone := p_phone; end if;
  end if;
  insert into public.course_session(token_hash,kakao_id,expires_at,signup_phone)
    values (p_token_hash,p_kakao_id,now() + interval '7 days',pending_phone);
end;
$$;

create function public.claim_course_invite(p_token_hash text, p_invite_hash text)
returns text language plpgsql set search_path = '' as $$
declare
  session_row public.course_session;
  member public.course_membership;
begin
  select * into session_row from public.course_session
    where token_hash = p_token_hash and expires_at > now() for update;
  if not found then return 'login_required'; end if;
  select * into member from public.course_membership
    where invite_hash = p_invite_hash and kakao_id is null and invite_expires > now() for update;
  if not found then return 'invalid'; end if;
  if member.student_id is not null and session_row.signup_phone is null then return 'phone_required'; end if;
  update public.course_membership set kakao_id = session_row.kakao_id,
    kakao_phone = case when student_id is not null then session_row.signup_phone end,
    invite_hash = null, invite_expires = null where id = member.id;
  update public.course_session set signup_phone = null where token_hash = p_token_hash;
  return 'linked';
exception when unique_violation then return 'invalid';
end;
$$;

alter table public.course_vocab_retry_notice
  add column delivery_status text not null default 'preview'
    check (delivery_status in ('preview','no_phone','pending','sending','accepted','delivered','failed','unknown','skipped')),
  add column membership_id uuid references public.course_membership(id) on delete set null,
  add column test_title text,
  add column wrong_count integer check (wrong_count > 0),
  add column phone_last4 text,
  add column provider_message_id text unique,
  add column status_updated_at timestamptz not null default now();
grant update on public.course_vocab_retry_notice to service_role;
create index course_retry_delivery_queue on public.course_vocab_retry_notice(delivery_status,status_updated_at)
  where delivery_status in ('pending','sending','accepted');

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
  if total = 0 or finalized <> total or (n = 1 and correct * 10 >= total * 9) or correct = total then return new; end if;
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

-- Only the caller that changes pending -> sending may contact SOLAPI.
create function public.claim_course_retry_notice(p_test_id uuid, p_student_id uuid)
returns table(phone text, title text, mistakes integer) language plpgsql set search_path = '' as $$
declare
  notice public.course_vocab_retry_notice;
  recipient text;
begin
  select * into notice from public.course_vocab_retry_notice
    where test_id = p_test_id and student_id = p_student_id and delivery_status = 'pending' for update;
  if not found then return; end if;
  select m.kakao_phone into recipient from public.course_membership m
    join public.course_vocab_check q on q.student_id = m.student_id and q.test_id = p_test_id
    join public.vocab_test t on t.id = q.test_id and t.is_active
    join public.week w on w.id = t.week_id
    join public.class c on c.id = w.class_id and c.archived_at is null
    join public.class_student cs on cs.class_id = c.id and cs.student_id = q.student_id
      and cs.left_at is null and cs.joined_at <= now()
    where m.id = notice.membership_id and m.student_id = p_student_id
      and jsonb_array_length(q.online_rounds) = notice.round_number;
  update public.course_vocab_retry_notice set delivery_status = case when recipient is null then 'skipped' else 'sending' end,
    phone_last4 = right(recipient,4), status_updated_at = now()
    where test_id = p_test_id and student_id = p_student_id;
  if recipient is not null then return query select recipient, notice.test_title, notice.wrong_count; end if;
end;
$$;

revoke all on function public.save_course_kakao_login(text,text,boolean,text),
  public.claim_course_invite(text,text), public.claim_course_retry_notice(uuid,uuid) from public,anon,authenticated;
grant execute on function public.save_course_kakao_login(text,text,boolean,text),
  public.claim_course_invite(text,text), public.claim_course_retry_notice(uuid,uuid) to service_role;
commit;
