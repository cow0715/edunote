begin;

-- Detach admission from the old week FK without changing any token or expiry.
alter table public.course_class_qr add column registration_open boolean not null default false;
update public.course_class_qr set registration_open=true where week_id is not null;

drop function public.open_course_class_qr(uuid,uuid,uuid,text,timestamptz);
drop function public.save_fixed_qr(uuid,uuid,uuid,text,boolean,time,time);

create function public.save_fixed_qr(p_teacher uuid,p_class uuid,p_expected text,p_token text,
  p_rotate boolean,p_open boolean,p_starts time,p_ends time)
returns text language plpgsql set search_path='' as $$
declare
  current_qr public.course_class_qr%rowtype;
begin
  perform 1 from public.class where id=p_class and teacher_id=p_teacher
    and learning_mode='csat' and archived_at is null for update;
  if not found then raise exception 'invalid class'; end if;
  select * into current_qr from public.course_class_qr where class_id=p_class for update;
  if current_qr.expires_at>now() then
    if current_qr.token is distinct from p_expected then raise exception 'QR changed'; end if;
    if not p_rotate then
      update public.course_class_qr set registration_open=p_open, starts=p_starts, ends=p_ends,
        expires_at='infinity' where class_id=p_class;
      return current_qr.token;
    end if;
    -- Rotation uses only persisted settings. Cascading deletion invalidates old drafts.
    p_open:=current_qr.registration_open;
    p_starts:=current_qr.starts;
    p_ends:=current_qr.ends;
  elsif p_expected is not null or p_rotate then
    raise exception 'QR expired';
  end if;
  delete from public.course_class_qr where class_id=p_class;
  insert into public.course_class_qr(class_id,token,expires_at,registration_open,starts,ends)
    values(p_class,p_token,'infinity',p_open,p_starts,p_ends);
  return p_token;
end;
$$;
revoke all on function public.save_fixed_qr(uuid,uuid,text,text,boolean,boolean,time,time) from public,anon,authenticated;
grant execute on function public.save_fixed_qr(uuid,uuid,text,text,boolean,boolean,time,time) to service_role;

create or replace function public.finish_course_class_qr(p_draft text,p_kakao text,p_phone text,p_session text)
returns jsonb language plpgsql set search_path='' as $$
declare
  draft public.course_class_qr_draft%rowtype;
  batch record;
  lesson_date date;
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

  select c.id,c.teacher_id,qr.registration_open into batch
    from public.course_class_qr qr join public.class c on c.id=qr.class_id
    where qr.token=draft.qr_token and qr.expires_at>now() and c.archived_at is null and c.learning_mode='csat'
    for share of qr,c;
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

  -- Do not rewrite an existing enrollment, guardian contacts or signup notices.
  if person.id is not null and member=person.id and exists(
    select 1 from public.class_student where class_id=batch.id and student_id=person.id
      and left_at is null and joined_at<=now() for share
  ) then
    insert into public.course_session(token_hash,kakao_id,expires_at) values(p_session,p_kakao,now()+interval '7 days');
    delete from public.course_class_qr_draft where token_hash=p_draft;
    return jsonb_build_object('status','existing','class',batch.id);
  end if;
  if not batch.registration_open then return jsonb_build_object('status','closed'); end if;
  select w.start_date into lesson_date from public.week w
    where w.class_id=batch.id and w.start_date >= (now() at time zone 'Asia/Seoul')::date
    order by w.start_date,w.id limit 1 for share;
  if not found then return jsonb_build_object('status','unscheduled'); end if;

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

  -- Activate the account immediately. The first visible lesson is the first date on or after the KST enrollment day.
  insert into public.class_student(class_id,student_id,joined_at)
    values(batch.id,person.id,least(now(),lesson_date::timestamp at time zone 'Asia/Seoul'))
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
  return jsonb_build_object('status','linked','student',person.id,'class',batch.id,'start_date',lesson_date);
exception when unique_violation then
  return jsonb_build_object('status','mismatch');
end;
$$;

create or replace function public.scan_class_attendance(p_token text,p_student uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
  q public.course_class_qr%rowtype;
  local_now timestamp := now() at time zone 'Asia/Seoul';
  day date := local_now::date;
  a public.attendance%rowtype;
  result text;
begin
  select qr.* into q from public.course_class_qr qr join public.class c on c.id=qr.class_id
    where qr.token=p_token and qr.expires_at>now() and c.archived_at is null and c.learning_mode='csat' for share of qr,c;
  if not found then return jsonb_build_object('status','closed'); end if;
  perform 1 from public.class_student where class_id=q.class_id and student_id=p_student and left_at is null and joined_at<=now() for share;
  if not found then return jsonb_build_object('status','other'); end if;
  perform 1 from public.week where class_id=q.class_id and start_date=day for share;
  if not found then return jsonb_build_object('status','holiday'); end if;
  if q.starts is not null and (local_now<day+q.starts-interval '60 minutes' or local_now>day+q.ends+interval '30 minutes') then
    return jsonb_build_object('status','outside');
  end if;
  insert into public.attendance as old(class_id,student_id,date,status,scanned_at,qr_notice)
    values(q.class_id,p_student,day,case when local_now>day+q.starts then 'late' else 'present' end,now(),'pending')
    on conflict(class_id,student_id,date) do update set
      scanned_at=now(),qr_revision=0,qr_review=old.status='absent',qr_notice=case when old.status<>'absent' then 'pending' end
      where old.scanned_at is null returning * into a;
  if found then
    result:=case when a.qr_review then 'review' else a.status end;
  else
    select * into a from public.attendance where class_id=q.class_id and student_id=p_student and date=day;
    result:=case when a.status='absent' then 'review' else 'duplicate' end;
  end if;
  return jsonb_build_object('status',result,'time',to_char(a.scanned_at at time zone 'Asia/Seoul','HH24:MI'),'id',a.id);
end;
$$;

create or replace function public.scan_lesson_attendance(p_token text, p_student uuid, p_target text default null)
returns jsonb language plpgsql set search_path='' as $$
declare
  q public.course_class_qr%rowtype;
  owner_id uuid;
  local_now timestamp := now() at time zone 'Asia/Seoul';
  day date := local_now::date;
  weekday_key text := (array['sun','mon','tue','wed','thu','fri','sat'])[extract(dow from day)::integer+1];
  choices jsonb := '[]';
  scheduled boolean;
  item record;
  target text;
  arrival public.clinic_attendance%rowtype;
  result text;
begin
  select qr.* into q from public.course_class_qr qr join public.class c on c.id=qr.class_id
    where qr.token=p_token and qr.expires_at>now() and c.archived_at is null and c.learning_mode='csat'
    for share of qr,c;
  if not found then return jsonb_build_object('status','closed'); end if;
  select c.teacher_id into owner_id from public.class c
    join public.class_student cs on cs.class_id=c.id
    join public.student st on st.id=cs.student_id and st.teacher_id=c.teacher_id
    where c.id=q.class_id and cs.student_id=p_student and cs.left_at is null and cs.joined_at<=now()
    for share of cs,st;
  if not found then return jsonb_build_object('status','other'); end if;

  perform 1 from public.week where class_id=q.class_id and start_date=day for share;
  scheduled := found;
  if scheduled and (q.starts is null or local_now between day+q.starts-interval '60 minutes' and day+q.ends+interval '30 minutes') then
    choices := jsonb_build_array(jsonb_build_object('id','regular','label','정규수업',
      'time',coalesce(to_char(q.starts,'HH24:MI')||'–'||to_char(q.ends,'HH24:MI'),'')));
  end if;

  for item in
    select s.* from public.clinic_slot s
    join public.clinic_enrollment e on e.clinic_slot_id=s.id and e.teacher_id=s.teacher_id
    where s.teacher_id=owner_id and s.weekday=weekday_key and s.is_active and not s.use_common
      and e.student_id=p_student and e.start_date<=day and (e.end_date is null or e.end_date>day)
      and s.class_id=q.class_id
    order by s.starts_at,s.id for share of s,e
  loop
    scheduled := true;
    if local_now between day+item.starts_at-interval '60 minutes' and day+item.ends_at+interval '30 minutes'
      and not (choices @> jsonb_build_array(jsonb_build_object('id',item.id::text))) then
      choices := choices || jsonb_build_array(jsonb_build_object('id',item.id::text,
        'label','클리닉',
        'time',to_char(item.starts_at,'HH24:MI')||'–'||to_char(item.ends_at,'HH24:MI')));
    end if;
  end loop;

  if p_target is not null and not (choices @> jsonb_build_array(jsonb_build_object('id',p_target))) then
    return jsonb_build_object('status','changed');
  end if;
  if jsonb_array_length(choices)=0 then
    return jsonb_build_object('status',case when scheduled then 'outside' else 'holiday' end);
  end if;
  if p_target is null and jsonb_array_length(choices)>1 then
    return jsonb_build_object('status','choose','choices',choices);
  end if;
  target := coalesce(p_target,choices->0->>'id');
  if target='regular' then return public.scan_class_attendance(p_token,p_student); end if;

  insert into public.clinic_attendance as old(teacher_id,student_id,clinic_slot_id,date,status,scanned_at)
    values(owner_id,p_student,target::uuid,day,'present',now())
    on conflict(teacher_id,student_id,date,clinic_slot_id) do update set
      scanned_at=now(),qr_review=old.status='absent'
      where old.scanned_at is null returning * into arrival;
  if found then
    result:=case when arrival.status='absent' then 'review' else 'present' end;
  else
    select * into arrival from public.clinic_attendance
      where teacher_id=owner_id and student_id=p_student and date=day and clinic_slot_id=target::uuid;
    result:=case when arrival.status='absent' then 'review' else 'duplicate' end;
  end if;
  return jsonb_build_object('kind','clinic','status',result,'time',to_char(arrival.scanned_at at time zone 'Asia/Seoul','HH24:MI'));
end;
$$;

notify pgrst,'reload schema';
commit;
