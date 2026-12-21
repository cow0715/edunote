create table public.course_notice_settings (
 teacher_id uuid not null references public.teacher(id) on delete cascade,
 scope text not null, config jsonb not null, updated_at timestamptz not null default now(),
 primary key(teacher_id,scope)
);
create table public.course_notice_hold (
 id uuid primary key default gen_random_uuid(),
 class_id uuid not null references public.class(id) on delete cascade,
 student_id uuid not null references public.student(id) on delete cascade,
 kind text not null, event_key text not null, detail text not null default '',
 created_at timestamptz not null default now(),
 unique(class_id,student_id,kind,event_key)
);
alter table public.course_notice_settings enable row level security;
alter table public.course_notice_hold enable row level security;
revoke all on public.course_notice_settings,public.course_notice_hold from public,anon,authenticated;
grant select,insert,update,delete on public.course_notice_settings,public.course_notice_hold to service_role;

-- A held event is only a record for preview. Never replay it to a delivery provider.
create function public.record_course_hold() returns trigger language plpgsql security definer set search_path='' as $$
declare
 c uuid; s uuid; k text; e text; d text:=''; wrong int;
begin
 if tg_table_name='course_homework_notice' then
   select w.class_id,h.student_id into c,s from public.course_homework_sheet h join public.week w on w.id=h.week_id where h.id=new.sheet_id;
   k:=case new.stage when 1 then 'check' when 2 then 'again' else 'homework' end;
   e:=new.id::text; d:=array_to_string(new.items,', ');
 elsif tg_table_name='course_vocab_retry_notice' then
   select w.class_id into c from public.vocab_test t join public.week w on w.id=t.week_id where t.id=new.test_id;
   s:=new.student_id; k:='vocab'; e:=new.test_id::text||':'||new.round_number; d:=coalesce(new.test_title,'단어시험')||' · 오답 '||coalesce(new.wrong_count::text,'-')||'개';
 elsif tg_table_name='course_attempt' then
   select w.class_id into c from public.course_exam t join public.week w on w.id=t.week_id where t.id=new.exam_id;
   if new.retry_count=0 then
     select count(*) into wrong from public.course_exam t cross join lateral jsonb_array_elements(t.items) with ordinality as x(item,n)
       where t.id=new.exam_id and (item->>'answer') is distinct from (new.answers->>(n::int-1));
   else wrong:=jsonb_array_length(new.retry_rounds->-1->'remaining'); end if;
   if wrong=0 then return new; end if;
   s:=new.student_id; k:='mock'; e:=new.exam_id::text||':'||new.retry_count; d:='오답 '||wrong||'개';
 elsif tg_table_name='attendance' then
   if new.status<>'absent' then return new; end if;
   c:=new.class_id; s:=new.student_id; k:='absent'; e:=new.id::text; d:=new.date::text;
 else
   if new.kind='makeup' and new.url is not null then k:='makeup';
   elsif new.kind='question' and new.state='confirmed' then k:='answer';
   else return new; end if;
   select class_id into c from public.week where id=new.week_id;
   s:=new.student_id; e:=new.id::text;
 end if;
 if exists(select 1 from public.class_student cs where cs.class_id=c and cs.student_id=s and cs.left_at is null) then
   insert into public.course_notice_hold(class_id,student_id,kind,event_key,detail)
   values(c,s,k,e,left(d,240)) on conflict do nothing;
 end if;
 return new;
end; $$;
revoke all on function public.record_course_hold() from public,anon,authenticated;
create trigger course_hold_sheet after insert on public.course_homework_notice for each row execute function public.record_course_hold();
create trigger course_hold_words after insert or update of round_number on public.course_vocab_retry_notice for each row execute function public.record_course_hold();
create trigger course_hold_exam after insert or update of retry_rounds on public.course_attempt for each row execute function public.record_course_hold();
create trigger course_hold_attendance after insert or update of status on public.attendance for each row execute function public.record_course_hold();
create trigger course_hold_activity after insert or update of state,url on public.course_activity for each row execute function public.record_course_hold();

create function public.claim_student_phone_invite(p_session text,p_invite text)
returns text language plpgsql set search_path='' as $$
declare who public.course_session; member public.course_membership; owner_id uuid;
begin
 select * into who from public.course_session where token_hash=p_session and expires_at>now() for update;
 if who.signup_phone is null then return 'phone_required'; end if;
 select * into member from public.course_membership where invite_hash=p_invite and invite_expires>now() and student_id is not null and kakao_id is null for update;
 if not found then return 'invalid'; end if;
 select teacher_id into owner_id from public.student where id=member.student_id and regexp_replace(phone,'[^0-9]','','g')=who.signup_phone for update;
 if owner_id is null or (select count(*) from public.student where teacher_id=owner_id and regexp_replace(phone,'[^0-9]','','g')=who.signup_phone)<>1
   or not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id where cs.student_id=member.student_id and c.teacher_id=owner_id and c.archived_at is null and cs.left_at is null and cs.joined_at<=now())
 then return 'mismatch'; end if;
 return public.claim_course_invite(p_session,p_invite);
end; $$;
revoke all on function public.claim_student_phone_invite(text,text) from public,anon,authenticated;
grant execute on function public.claim_student_phone_invite(text,text) to service_role;
