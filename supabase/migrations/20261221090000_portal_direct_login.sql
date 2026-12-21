-- Resolve registrations by the authenticated Kakao identity, never by a URL token.
create function public.portal_active_student(p_student uuid)
returns boolean language sql stable set search_path='' as $$
 select exists (
   select 1 from public.class_student enrolment
   join public.class class on class.id=enrolment.class_id
   where enrolment.student_id=p_student and enrolment.left_at is null
     and enrolment.joined_at<=now() and class.archived_at is null
 );
$$;

create function public.portal_roster_phone(p_phone text)
returns text language sql immutable strict set search_path='' as $$
 select regexp_replace(regexp_replace(trim(p_phone),'[[:space:]-]','','g'),'^[+]82','0');
$$;

create function public.portal_guardian_children(p_kakao text)
returns table(student_id uuid, name text, report_token uuid)
language sql stable set search_path='' as $$
 select distinct s.id,s.name,s.share_token
 from public.course_contact_link link join public.student s on s.id=link.student_id
 where link.kakao_id=p_kakao and link.relation in ('mother','father')
   and link.roster_phone=public.portal_roster_phone(
     case link.relation when 'mother' then s.mother_phone else s.father_phone end)
   and public.portal_active_student(s.id)
 order by s.name,s.id;
$$;

create function public.portal_direct_login(p_role text,p_kakao text,p_session text,p_phone text default null)
returns text language plpgsql set search_path='' as $$
declare
  ids uuid[];
  match_count integer;
  owner_count integer;
  member uuid;
  target record;
begin
  if p_role not in ('student','parent') or p_kakao !~ '^[0-9]+$'
     or p_session !~ '^[a-f0-9]{64}$' then return 'invalid'; end if;

  -- Hold competing links for this account/number until all rows and the session are committed.
  perform pg_advisory_xact_lock(hashtextextended('portal-account:'||p_kakao,0));
  if p_phone is not null then
    if p_phone !~ '^01[016789][0-9]{7,8}$' then return 'phone'; end if;
    perform pg_advisory_xact_lock(hashtextextended('portal-phone:'||p_phone,0));
  end if;

  if p_role='student' then
    select m.student_id into member from public.course_membership m
      where m.kakao_id=p_kakao and m.student_id is not null;
    if member is not null then
      if not public.portal_active_student(member) then return 'mismatch'; end if;
    elsif p_phone is null then return 'consent';
    else
      select array_agg(s.id) into ids from public.student s
        where public.portal_roster_phone(s.phone)=p_phone and public.portal_active_student(s.id);
      if coalesce(cardinality(ids),0)<>1 then return 'mismatch'; end if;
      perform 1 from public.student where id=ids[1] and public.portal_roster_phone(phone)=p_phone for update;
      if not found then return 'mismatch'; end if;
      insert into public.course_membership(student_id,kakao_id,kakao_phone)
      values(ids[1],p_kakao,p_phone)
      on conflict(student_id) do update set kakao_id=excluded.kakao_id,kakao_phone=excluded.kakao_phone,
        invite_hash=null,invite_expires=null
      where course_membership.kakao_id is null;
      if not found then return 'mismatch'; end if;
    end if;
    insert into public.course_session(token_hash,kakao_id,expires_at) values(p_session,p_kakao,now()+interval '7 days');
    return 'linked';
  end if;

  if not exists(select 1 from public.portal_guardian_children(p_kakao)) or p_phone is not null then
    if p_phone is null then return 'consent'; end if;
    if exists(select 1 from public.course_contact_link
      where kakao_id=p_kakao and relation in ('mother','father') and roster_phone<>p_phone)
    then return 'mismatch'; end if;
    perform 1 from public.student s
      where p_phone in (public.portal_roster_phone(s.mother_phone),public.portal_roster_phone(s.father_phone))
        and public.portal_active_student(s.id)
      order by s.id for update;
    select count(*),count(distinct s.teacher_id) into match_count,owner_count from public.student s
      where p_phone in (public.portal_roster_phone(s.mother_phone),public.portal_roster_phone(s.father_phone))
        and public.portal_active_student(s.id);
    if match_count=0 or owner_count<>1 then return 'mismatch'; end if;
    for target in select s.id, public.portal_roster_phone(s.mother_phone)=p_phone as mother,
      public.portal_roster_phone(s.father_phone)=p_phone as father from public.student s
      where p_phone in (public.portal_roster_phone(s.mother_phone),public.portal_roster_phone(s.father_phone))
        and public.portal_active_student(s.id) order by s.id
    loop
      if target.mother and target.father then return 'mismatch'; end if;
      if exists(select 1 from public.course_contact_link where student_id=target.id
        and relation=case when target.mother then 'mother' else 'father' end and kakao_id<>p_kakao)
      then return 'mismatch'; end if;
    end loop;
    for target in select s.id, case when public.portal_roster_phone(s.mother_phone)=p_phone
      then 'mother' else 'father' end as relation from public.student s
      where p_phone in (public.portal_roster_phone(s.mother_phone),public.portal_roster_phone(s.father_phone))
        and public.portal_active_student(s.id) order by s.id
    loop
      insert into public.course_contact_link(student_id,relation,roster_phone,kakao_id,kakao_phone,method)
      values(target.id,target.relation,p_phone,p_kakao,p_phone,'kakao')
      on conflict(student_id,relation) do update set roster_phone=excluded.roster_phone,
        kakao_phone=excluded.kakao_phone,method='kakao',verified_at=now()
        where course_contact_link.kakao_id=excluded.kakao_id;
      if not found then raise unique_violation; end if;
    end loop;
    if not exists(select 1 from public.portal_guardian_children(p_kakao)) then raise unique_violation; end if;
  end if;
  insert into public.course_guardian_session(token_hash,kakao_id,expires_at) values(p_session,p_kakao,now()+interval '30 days');
  return 'linked';
exception when unique_violation then
  return 'mismatch';
end;
$$;
revoke all on function public.portal_active_student(uuid),public.portal_roster_phone(text),public.portal_guardian_children(text),
 public.portal_direct_login(text,text,text,text) from public,anon,authenticated;
grant execute on function public.portal_active_student(uuid),public.portal_roster_phone(text),public.portal_guardian_children(text),public.portal_direct_login(text,text,text,text) to service_role;
