create table public.course_contact_link (
 student_id uuid not null references public.student(id) on delete cascade,
 relation text not null check (relation in ('student','mother','father')),
 roster_phone text not null, kakao_id text not null, kakao_phone text not null,
 verified_at timestamptz not null default now(), method text not null check(method in ('sms','kakao')),
 primary key(student_id,relation)
);
create table public.course_guardian_session (
 token_hash text primary key, kakao_id text not null, expires_at timestamptz not null
);
create table public.course_contact_challenge (
 token_hash text primary key, student_id uuid not null references public.student(id) on delete cascade,
 relation text not null check(relation in ('student','mother','father')),
 roster_phone text not null, kakao_id text not null, kakao_phone text not null,
 invite_hash text, session_hash text, share_token uuid,
 created_at timestamptz not null default now(), sent_at timestamptz,
 code_hash text, attempts integer not null default 0, used boolean not null default false
);
create table public.course_sms_limit (recipient text not null, requested_at timestamptz not null default now());
create index on public.course_sms_limit(recipient,requested_at);
alter table public.course_sms_limit enable row level security;
revoke all on public.course_sms_limit from public,anon,authenticated;
grant select,insert,delete on public.course_sms_limit to service_role;
create index on public.course_contact_challenge(roster_phone,sent_at);
create index on public.course_contact_link(kakao_id);
alter table public.course_contact_link enable row level security;
alter table public.course_guardian_session enable row level security;
alter table public.course_contact_challenge enable row level security;
revoke all on public.course_contact_link,public.course_guardian_session,public.course_contact_challenge from public,anon,authenticated;
grant select,insert,update,delete on public.course_contact_link,public.course_guardian_session,public.course_contact_challenge to service_role;

create function public.course_roster_mobile(raw text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(regexp_replace(trim(raw),'[[:space:]-]','','g'),'^\+82','0')
$$;
create function public.course_contact_changed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 delete from public.course_contact_link where student_id=new.id and roster_phone is distinct from
 public.course_roster_mobile(case relation when 'student' then new.phone when 'mother' then new.mother_phone else new.father_phone end);
 delete from public.course_contact_challenge where student_id=new.id and roster_phone is distinct from
 public.course_roster_mobile(case relation when 'student' then new.phone when 'mother' then new.mother_phone else new.father_phone end);
 return new;
end $$;
create trigger course_clear_contacts after update of phone,mother_phone,father_phone on public.student
 for each row execute function public.course_contact_changed();

create function public.course_contact_step(p_op text,p_token text,p_relation text default null,
 p_student uuid default null,p_kakao text default null,p_phone text default null,p_share uuid default null,
 p_session text default null,p_invite text default null,p_code text default null,p_guardian text default null)
returns jsonb language plpgsql set search_path='' as $$
declare
 ch public.course_contact_challenge;
 st public.student;
 acc public.course_session;
 saved public.course_contact_link;
 phone text; rel text; verified boolean:=false; sid uuid; method_name text:='sms';
begin
 if p_op='start' then
   delete from public.course_sms_limit where requested_at<now()-interval '1 hour';
   delete from public.course_guardian_session where expires_at<=now();
   delete from public.course_contact_challenge where created_at<now()-interval '2 hours';
   rel:=p_relation;
   if rel='student' then
     select * into acc from public.course_session where token_hash=p_session and expires_at>now();
     select student_id into sid from public.course_membership where invite_hash=p_invite and kakao_id is null and invite_expires>now();
     if sid is null or acc.signup_phone is null or p_invite not like 'phone:%' then return '{"status":"invalid"}'; end if;
     p_kakao:=acc.kakao_id; p_phone:=acc.signup_phone;
   elsif rel in ('mother','father','parent') then sid:=p_student;
   else return '{"status":"invalid"}';end if;
   if p_phone is null or p_phone !~ '^01[016789][0-9]{7,8}$' or p_kakao is null then return '{"status":"invalid"}';end if;
 else
   select * into ch from public.course_contact_challenge where token_hash=p_token for update;
   if not found or ch.used or ch.created_at<=now()-interval '15 minutes' then return '{"status":"expired"}';end if;
   sid:=ch.student_id; rel:=ch.relation; p_kakao:=ch.kakao_id; p_phone:=ch.kakao_phone; p_share:=ch.share_token;
   if rel='student' and ch.session_hash is distinct from p_session then return '{"status":"invalid"}'; end if;
 end if;
 select * into st from public.student where id=sid for update;
 if not found or not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id
 where cs.student_id=sid and cs.left_at is null and cs.joined_at<=now() and c.archived_at is null and c.teacher_id=st.teacher_id)
 then return '{"status":"invalid"}';end if;
 if rel<>'student' then
   if p_share is null or not coalesce(st.share_token=p_share or (st.previous_share_token=p_share and st.previous_share_token_expires_at>now()),false)
     then return '{"status":"invalid"}'; end if;
   if rel='parent' then
     select relation into rel from public.course_contact_link where student_id=sid and relation<>'student' and kakao_id=p_kakao limit 1;
     if rel is null then
       if public.course_roster_mobile(st.mother_phone)=p_phone then rel:='mother';
       elsif public.course_roster_mobile(st.father_phone)=p_phone then rel:='father';
       else return '{"status":"choose"}'; end if;
     end if;
   end if;
 end if;
 phone:=public.course_roster_mobile(case rel when 'student' then st.phone when 'mother' then st.mother_phone else st.father_phone end);
 if phone is null or phone !~ '^01[016789][0-9]{7,8}$' then return '{"status":"invalid"}';end if;
 if rel='student' and (select count(*) from public.student where teacher_id=st.teacher_id and public.course_roster_mobile(student.phone)=phone)<>1
    then return '{"status":"invalid"}'; end if;
 select * into saved from public.course_contact_link where student_id=sid and relation=rel;
 if rel<>'student' and saved.kakao_id is not null and saved.kakao_id<>p_kakao then return '{"status":"occupied"}';end if;
 if p_op='start' then
   if rel<>'student' and (phone=p_phone or (saved.kakao_id=p_kakao and saved.roster_phone=phone and saved.kakao_phone=p_phone)) then
     verified:=true;method_name:='kakao';
   else
     insert into public.course_contact_challenge(token_hash,student_id,relation,roster_phone,kakao_id,kakao_phone,invite_hash,session_hash,share_token)
       values(p_token,sid,rel,phone,p_kakao,p_phone,p_invite,p_session,p_share);
     return '{"status":"challenge"}';
   end if;
 else
   if phone<>ch.roster_phone or ch.attempts>=5 then return '{"status":"expired"}';end if;
   if rel='student' and not exists(select 1 from public.course_membership where student_id=sid and kakao_id is null and invite_hash=ch.invite_hash and invite_expires>now()) then return '{"status":"expired"}';end if;
   if p_op='info' then return jsonb_build_object('status','ok','relation',rel,'tail',right(phone,4));end if;
   if p_code is null or length(p_code)<>64 then return '{"status":"invalid"}';end if;
   if p_op='send' then
     perform pg_advisory_xact_lock(hashtext(phone));
     if exists(select 1 from public.course_sms_limit where recipient=phone and requested_at>now()-interval '60 seconds')
       or (select count(*) from public.course_sms_limit where recipient=phone and requested_at>now()-interval '1 hour')>=5
     then return '{"status":"limited"}';end if;
     insert into public.course_sms_limit(recipient) values(phone);
     update public.course_contact_challenge set code_hash=p_code,sent_at=now() where token_hash=p_token;
     return jsonb_build_object('status','ready','to',phone);
   end if;
   if p_op<>'verify' or exists(select 1 from public.course_sms_limit where recipient=phone and requested_at>ch.sent_at) or ch.code_hash is null or ch.sent_at<=now()-interval '5 minutes' then return '{"status":"expired"}';end if;
   if ch.code_hash<>p_code then
     update public.course_contact_challenge set attempts=attempts+1,used=attempts>=4 where token_hash=p_token;
     return jsonb_build_object('status','wrong','left',4-ch.attempts);
   end if;
   update public.course_contact_challenge set used=true,code_hash=null where token_hash=p_token;
   verified:=true;
 end if;
 if not verified then return '{"status":"invalid"}';end if;
 if rel='student' then
   if not exists(select 1 from public.course_session where token_hash=p_session and kakao_id=p_kakao and signup_phone=p_phone and expires_at>now())
     or public.claim_course_invite(p_session,ch.invite_hash)<>'linked' then return '{"status":"invalid"}';end if;
 else
   if p_guardian is null then return '{"status":"invalid"}';end if;
   insert into public.course_guardian_session values(p_guardian,p_kakao,now()+interval '30 days');
 end if;
 insert into public.course_contact_link(student_id,relation,roster_phone,kakao_id,kakao_phone,method)
 values(sid,rel,phone,p_kakao,p_phone,method_name) on conflict(student_id,relation) do update
 set roster_phone=excluded.roster_phone,kakao_phone=excluded.kakao_phone,kakao_id=excluded.kakao_id,verified_at=now(),method=case when excluded.roster_phone<>excluded.kakao_phone then 'sms' else excluded.method end;
 return jsonb_build_object('status','linked','relation',rel,'share',st.share_token);
end; $$;
revoke all on function public.course_contact_step(text,text,text,uuid,text,text,uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.course_contact_step(text,text,text,uuid,text,text,uuid,text,text,text,text) to service_role;
