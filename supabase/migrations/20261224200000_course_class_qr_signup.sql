begin;

create table public.course_class_qr (
  class_id uuid primary key references public.class(id) on delete cascade,
  week_id uuid not null references public.week(id) on delete cascade,
  token text not null unique check (token ~ '^[A-Za-z0-9_-]{32}$'),
  expires_at timestamptz not null
);

create table public.course_class_qr_draft (
  token_hash text primary key check (token_hash ~ '^[a-f0-9]{64}$'),
  qr_token text not null references public.course_class_qr(token) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  school text not null check (length(school) between 1 and 80),
  guardian_phone text not null check (guardian_phone ~ '^01[016789][0-9]{7,8}$'),
  relation text not null check (relation in ('mother','father')),
  expires_at timestamptz not null
);

alter table public.course_class_qr enable row level security;
alter table public.course_class_qr_draft enable row level security;
revoke all on public.course_class_qr,public.course_class_qr_draft from public,anon,authenticated;
grant select,insert,update,delete on public.course_class_qr,public.course_class_qr_draft to service_role;
create index course_class_qr_draft_expiry on public.course_class_qr_draft(expires_at);

-- A student moving classes must still receive only one notice for the same number.
create unique index course_signup_notice_once on public.course_notice_hold(student_id,event_key)
  where kind='invite' and event_key ~ '^signup-v1:(student|mother|father):';

create function public.open_course_class_qr(p_teacher uuid,p_class uuid,p_week uuid,p_token text,p_expires timestamptz)
returns void language plpgsql set search_path='' as $$
begin
  perform 1 from public.class c join public.week w on w.class_id=c.id and w.id=p_week
    where c.id=p_class and c.teacher_id=p_teacher and c.archived_at is null and c.learning_mode='csat'
    for update of c;
  if not found or p_expires<=now() or p_expires>now()+interval '4 hours 1 minute' then
    raise exception 'invalid class registration';
  end if;
  delete from public.course_class_qr where class_id=p_class;
  insert into public.course_class_qr(class_id,week_id,token,expires_at) values(p_class,p_week,p_token,p_expires);
end;
$$;
revoke all on function public.open_course_class_qr(uuid,uuid,uuid,text,timestamptz) from public,anon,authenticated;
grant execute on function public.open_course_class_qr(uuid,uuid,uuid,text,timestamptz) to service_role;

create function public.finish_course_class_qr(p_draft text,p_kakao text,p_phone text,p_session text)
returns jsonb language plpgsql set search_path='' as $$
declare
  draft public.course_class_qr_draft%rowtype;
  batch record;
  person public.student%rowtype;
  member uuid;
  candidates uuid[];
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
  if draft.guardian_phone=p_phone then return jsonb_build_object('status','guardian'); end if;

  select c.id,c.teacher_id,w.start_date into batch
    from public.course_class_qr qr join public.class c on c.id=qr.class_id
      join public.week w on w.id=qr.week_id and w.class_id=c.id
    where qr.token=draft.qr_token and qr.expires_at>now() and c.archived_at is null and c.learning_mode='csat'
    for share of qr,w;
  if not found then return jsonb_build_object('status','expired'); end if;
  perform 1 from public.course_class_qr_draft
    where token_hash=p_draft and qr_token=draft.qr_token and expires_at>now() and name=draft.name and
      school=draft.school and guardian_phone=draft.guardian_phone and relation=draft.relation for update;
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
      if not found or regexp_replace(person.name,'[[:space:]]','','g')<>regexp_replace(draft.name,'[[:space:]]','','g')
      then return jsonb_build_object('status','mismatch'); end if;
    else
      insert into public.student(teacher_id,name,school,phone,mother_phone,father_phone)
        values(batch.teacher_id,draft.name,draft.school,p_phone,
          case when draft.relation='mother' then draft.guardian_phone end,
          case when draft.relation='father' then draft.guardian_phone end)
        returning * into person;
    end if;
  end if;

  -- Fill blanks on existing records. A QR submission cannot overwrite roster contacts.
  update public.student set school=coalesce(nullif(trim(school),''),draft.school),
    mother_phone=case when draft.relation='mother' and public.portal_roster_phone(father_phone) is distinct from draft.guardian_phone then coalesce(nullif(trim(mother_phone),''),draft.guardian_phone) else mother_phone end,
    father_phone=case when draft.relation='father' and public.portal_roster_phone(mother_phone) is distinct from draft.guardian_phone then coalesce(nullif(trim(father_phone),''),draft.guardian_phone) else father_phone end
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

  insert into public.course_session(token_hash,kakao_id,expires_at) values(p_session,p_kakao,now()+interval '7 days');
  delete from public.course_class_qr_draft where token_hash=p_draft;
  return jsonb_build_object('status','linked','student',person.id,'class',batch.id);
exception when unique_violation then
  return jsonb_build_object('status','mismatch');
end;
$$;

revoke all on function public.finish_course_class_qr(text,text,text,text) from public,anon,authenticated;
grant execute on function public.finish_course_class_qr(text,text,text,text) to service_role;

commit;
