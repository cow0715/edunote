create table public.course_family_review (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.student(id) on delete cascade,
  relation text not null check(relation in ('mother','father')),
  phone text not null,
  other_id uuid not null references public.student(id) on delete cascade,
  unique(student_id,relation), check(student_id<>other_id)
);
alter table public.course_family_review enable row level security;
revoke all on public.course_family_review from public,anon,authenticated;
grant select,insert,delete,update on public.course_family_review to service_role;

create or replace function public.finish_course_class_qr(p_draft text,p_kakao text,p_phone text,p_session text)
returns jsonb language plpgsql set search_path='' as $$
declare
  draft public.course_class_qr_draft%rowtype;
  batch record;
  person public.student%rowtype;
  member uuid;
  candidates uuid[];
  entered_mother text;
  entered_father text;
  roster_mother text;
  roster_father text;
  contact text;
  matched uuid;
  pending_m uuid;
  pending_f uuid;
begin
  if p_phone is null or p_phone !~ '^01[016789][0-9]{7,8}$' or p_kakao !~ '^[0-9]+$'
     or p_session !~ '^[a-f0-9]{64}$' or p_draft !~ '^[a-f0-9]{64}$'
  then return jsonb_build_object('status','phone'); end if;

  -- Use the same identity lock order as portal_direct_login.
  perform pg_advisory_xact_lock(hashtextextended('portal-account:'||p_kakao,0));
  perform pg_advisory_xact_lock(hashtextextended('portal-phone:'||p_phone,0));
  select * into draft from public.course_class_qr_draft
    where token_hash=p_draft and expires_at>now();
  if not found then return jsonb_build_object('status','expired'); end if;
  -- Accept pending drafts from the prior deployment during the rolling release.
  entered_mother := coalesce(draft.mother_phone,case when draft.relation='mother' then draft.guardian_phone end);
  entered_father := coalesce(draft.father_phone,case when draft.relation='father' then draft.guardian_phone end);
  if entered_mother=p_phone or entered_father=p_phone then return jsonb_build_object('status','guardian'); end if;
  if (entered_mother is null and entered_father is null) or entered_mother=entered_father
  then return jsonb_build_object('status','guardian_mismatch'); end if;

  select c.id,c.teacher_id,w.start_date into batch
    from public.course_class_qr qr join public.class c on c.id=qr.class_id
      join public.week w on w.id=qr.week_id and w.class_id=c.id
    where qr.token=draft.qr_token and qr.expires_at>now() and c.archived_at is null and c.learning_mode='csat'
    for share of qr,w;
  if not found then return jsonb_build_object('status','expired'); end if;
  perform 1 from public.course_class_qr_draft
    where token_hash=p_draft and qr_token=draft.qr_token and expires_at>now() and name=draft.name and
      school=draft.school and guardian_phone is not distinct from draft.guardian_phone and relation is not distinct from draft.relation
      and mother_phone is not distinct from draft.mother_phone and father_phone is not distinct from draft.father_phone for update;
  if not found then return jsonb_build_object('status','expired'); end if;

  select m.student_id into member from public.course_membership m where m.kakao_id=p_kakao and m.student_id is not null;
  if member is not null then
    select * into person from public.student s where s.id=member and s.teacher_id=batch.teacher_id
      and public.portal_roster_phone(s.phone)=p_phone for update;
    if not found then return jsonb_build_object('status','mismatch'); end if;
  else
    select array_agg(s.id) into candidates from public.student s
      where s.teacher_id=batch.teacher_id and public.portal_roster_phone(s.phone)=p_phone;
    if cardinality(candidates)>1 then return jsonb_build_object('status','mismatch'); end if;
    if cardinality(candidates)=1 then
      select * into person from public.student s where s.id=candidates[1] and public.portal_roster_phone(s.phone)=p_phone for update;
      if not found then return jsonb_build_object('status','mismatch'); end if;
    end if;
  end if;

  if person.id is not null and
    regexp_replace(normalize(person.name),'[[:space:]]','','g')<>regexp_replace(normalize(draft.name),'[[:space:]]','','g')
  then return jsonb_build_object('status','mismatch'); end if;

  roster_mother := public.portal_roster_phone(nullif(trim(person.mother_phone),''));
  roster_father := public.portal_roster_phone(nullif(trim(person.father_phone),''));
  if (entered_mother is not null and ((roster_mother is not null and entered_mother<>roster_mother) or entered_mother=roster_father))
    or (entered_father is not null and ((roster_father is not null and entered_father<>roster_father) or entered_father=roster_mother))
  then return jsonb_build_object('status','guardian_mismatch'); end if;

  -- Duplicate contacts stay outside the roster until a teacher confirms the family.
  for contact in select distinct phone from unnest(array[
    case when entered_mother is distinct from roster_mother then entered_mother end,
    case when entered_father is distinct from roster_father then entered_father end
  ]) as phones(phone) where phone is not null order by phone loop
    perform pg_advisory_xact_lock(hashtextextended('portal-qr-guardian:'||contact,0));
    select s.id into matched from public.student s
      where s.teacher_id=batch.teacher_id and s.id is distinct from person.id
        and contact in (public.portal_roster_phone(s.mother_phone),public.portal_roster_phone(s.father_phone))
      order by public.portal_active_student(s.id) desc,s.id limit 1;
    if found then
      if contact=entered_mother then pending_m:=matched; entered_mother:=null;
      else pending_f:=matched; entered_father:=null; end if;
    end if;
  end loop;

  if person.id is null then
    insert into public.student(teacher_id,name,school,phone,mother_phone,father_phone)
      values(batch.teacher_id,draft.name,draft.school,p_phone,entered_mother,entered_father)
      returning * into person;
  end if;

  -- Fill blanks on existing records. A QR submission cannot overwrite roster contacts.
  update public.student set school=coalesce(nullif(trim(school),''),draft.school),
    mother_phone=coalesce(nullif(trim(mother_phone),''),entered_mother),
    father_phone=coalesce(nullif(trim(father_phone),''),entered_father)
    where id=person.id;

  insert into public.course_membership(student_id,kakao_id,kakao_phone) values(person.id,p_kakao,p_phone)
    on conflict(student_id) do update set kakao_id=excluded.kakao_id,kakao_phone=excluded.kakao_phone,
      invite_hash=null,invite_expires=null
    where course_membership.kakao_id is null or course_membership.kakao_id=excluded.kakao_id;
  if not found then raise unique_violation; end if;

  insert into public.class_student(class_id,student_id,joined_at)
    values(batch.id,person.id,least(now(),batch.start_date::timestamp at time zone 'Asia/Seoul'))
    on conflict(class_id,student_id) do nothing;
  if not exists(select 1 from public.class_student cs where cs.class_id=batch.id and cs.student_id=person.id
    and cs.left_at is null and cs.joined_at<=now()) then raise unique_violation; end if;

  insert into public.course_family_review(student_id,relation,phone,other_id)
    select person.id,r.kind,r.mobile,r.other_id from (values
      ('mother',coalesce(draft.mother_phone,draft.guardian_phone),pending_m),
      ('father',coalesce(draft.father_phone,draft.guardian_phone),pending_f)
    ) r(kind,mobile,other_id) where r.other_id is not null
    on conflict(student_id,relation) do update set id=gen_random_uuid(),phone=excluded.phone,other_id=excluded.other_id;
  delete from public.course_family_review r where r.student_id=person.id and
    ((r.relation='mother' and entered_mother is not null) or (r.relation='father' and entered_father is not null));

  insert into public.course_session(token_hash,kakao_id,expires_at) values(p_session,p_kakao,now()+interval '7 days');
  delete from public.course_class_qr_draft where token_hash=p_draft;
  return jsonb_build_object('status','linked','student',person.id,'class',batch.id);
exception when unique_violation then
  return jsonb_build_object('status','mismatch');
end;
$$;

revoke all on function public.finish_course_class_qr(text,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_course_class_qr(text,text,text,text) to service_role;


create function public.review_qr_family(p_teacher uuid,p_id uuid,p_allow boolean)
returns boolean language plpgsql set search_path='' as $$
declare
  r public.course_family_review;
  child public.student;
  sibling public.student;
  account text;
begin
  select * into r from public.course_family_review where id=p_id;
  if not found or p_allow is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('portal-phone:'||r.phone,0));
  select * into child from public.student where id=r.student_id and teacher_id=p_teacher for update;
  if not found then return false; end if;
  select * into sibling from public.student where id=r.other_id and teacher_id=p_teacher for update;
  if not found then return false; end if;
  perform 1 from public.course_family_review where id=p_id for update;
  if not found then return false; end if;
  if p_allow then
    if not public.portal_active_student(child.id)
      or not coalesce(r.phone=public.portal_roster_phone(case r.relation when 'mother' then sibling.mother_phone else sibling.father_phone end),false)
      or nullif(trim(case r.relation when 'mother' then child.mother_phone else child.father_phone end),'') is not null
      or r.phone in (public.portal_roster_phone(child.phone),public.portal_roster_phone(child.mother_phone),public.portal_roster_phone(child.father_phone))
      or exists(select 1 from public.course_contact_link where student_id=child.id and relation=r.relation)
    then return false; end if;
    select l.kakao_id into account from public.course_contact_link l
      where l.student_id=sibling.id and l.relation=r.relation and l.roster_phone=r.phone for update;
    update public.student set
      mother_phone=case when r.relation='mother' then r.phone else mother_phone end,
      father_phone=case when r.relation='father' then r.phone else father_phone end
      where id=child.id;
    if account is not null then
      insert into public.course_contact_link(student_id,relation,roster_phone,kakao_id,kakao_phone,method)
        select child.id,relation,roster_phone,kakao_id,kakao_phone,method from public.course_contact_link
        where student_id=sibling.id and relation=r.relation and kakao_id=account;
    end if;
  end if;
  delete from public.course_family_review where id=p_id;
  return true;
end;
$$;
revoke all on function public.review_qr_family(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.review_qr_family(uuid,uuid,boolean) to service_role;
