-- The unique hold captures the first confirmed version. Historical holds have
-- no version and cannot be claimed, even if the question later reopens.
alter table public.course_notice_hold
  add column if not exists answer_version timestamptz,
  add column if not exists answer_status text,
  add column if not exists answer_message_id text,
  add column if not exists answer_updated_at timestamptz;

create or replace function public.capture_answer_version()
returns trigger language plpgsql set search_path='' as $$
begin
  select a.updated_at into new.answer_version from public.course_activity a
    where a.id=new.event_key::uuid and a.kind='question' and a.student_id=new.student_id and a.state='confirmed';
  return new;
end;
$$;
revoke all on function public.capture_answer_version() from public,anon,authenticated;
create trigger capture_answer_version before insert on public.course_notice_hold
  for each row when (new.kind='answer') execute function public.capture_answer_version();

create or replace function public.course_notice_recipients(
  p_teacher uuid,p_kind text,p_event uuid,p_students uuid[],p_record boolean,p_revision integer default 0
) returns table(sid uuid,recipient_role text,mobile text,reason text)
language plpgsql set search_path='' as $$
declare
  r record;
  k text;
  event_key_value text;
  label text;
begin
  for r in
    with events as (
      select a.student_id,w.class_id,h.created_at happened,null::integer stage
        from public.course_activity a join public.week w on w.id=a.week_id
        join public.course_notice_hold h on h.class_id=w.class_id and h.student_id=a.student_id
          and h.kind='answer' and h.event_key=a.id::text and h.answer_status='sending'
        where p_kind='answer' and a.id=p_event and a.kind='question' and a.state='confirmed'
          and nullif(btrim(a.staff_note),'') is not null and h.answer_version=a.updated_at
      union all
      select a.student_id,a.class_id,a.scanned_at happened,null::integer stage
        from public.attendance a where p_kind='attendance' and a.id=p_event and a.qr_revision=p_revision
      union all
      select h.student_id,w.class_id,n.notice_created_at,n.stage
        from public.course_homework_notice n join public.course_homework_sheet h on h.id=n.sheet_id
        join public.week w on w.id=h.week_id
        where p_kind='homework' and n.id=p_event and n.revision=h.revision
      union all
      select n.student_id,w.class_id,n.created_at,n.round_number
        from public.course_vocab_retry_notice n join public.vocab_test t on t.id=n.test_id
        join public.week w on w.id=t.week_id where p_kind='vocab' and t.id=p_event and t.is_active
          and n.delivery_status in ('pending','sending')
    )
    select e.*,c.archived_at,c.end_date,cs.joined_at,m.kakao_id member_id,m.kakao_phone member_phone,
      m.notice_since member_since,l.kakao_id link_id,l.roster_phone,l.kakao_phone,l.method,l.notice_since link_since,
      role.name target,public.course_roster_mobile(s.phone) student_mobile,
      public.course_roster_mobile(case role.name when 'student' then s.phone when 'mother' then s.mother_phone else s.father_phone end) phone
    from events e join public.class c on c.id=e.class_id and c.teacher_id=p_teacher
    join public.student s on s.id=e.student_id and s.teacher_id=p_teacher
    left join public.class_student cs on cs.class_id=c.id and cs.student_id=s.id and cs.left_at is null
    left join public.course_membership m on m.student_id=s.id
    cross join (values ('student'),('mother'),('father')) role(name)
    left join public.course_contact_link l on l.student_id=s.id and l.relation=role.name
    where e.student_id=any(p_students) and (p_kind='attendance')=(role.name<>'student')
  loop
    sid:=r.student_id;
    recipient_role:=r.target;
    reason:=case
      when r.archived_at is not null or r.end_date<(now() at time zone 'Asia/Seoul')::date
        or r.joined_at is null or r.joined_at>now() or r.joined_at>r.happened then 'inactive'
      when r.phone is null or r.phone !~ '^01[016789][0-9]{7,8}$'
        or (r.target<>'student' and r.phone=r.student_mobile) then 'no_phone'
      when r.target='student' and nullif(r.member_id,'') is null then 'unregistered'
      when r.target<>'student' and nullif(r.link_id,'') is null then 'unregistered'
      when r.happened is null then 'before_signup'
      when r.target='student' and r.member_since is null then 'phone_changed'
      when r.target='student' and r.member_since>r.happened then 'before_signup'
      when r.target='student' and r.member_phone=r.phone then null
      when r.target='student' and r.link_id is distinct from r.member_id then 'phone_changed'
      when r.roster_phone is distinct from r.phone or (r.method<>'sms' and r.kakao_phone is distinct from r.phone)
        then 'phone_changed'
      when r.link_since is null or r.link_since>r.happened then 'before_signup'
    end;
    mobile:=case when reason is null then r.phone end;
    if p_record and reason is not null and not (r.target<>'student' and coalesce(r.phone,'')='') then
      k:=case p_kind when 'answer' then 'answer' when 'vocab' then 'vocab' when 'homework' then
        case r.stage when 0 then 'homework' when 1 then 'check' else 'again' end else 'blocked' end;
      event_key_value:=case p_kind when 'answer' then p_event::text when 'vocab' then p_event::text||':'||r.stage
        when 'homework' then p_event::text else p_kind||':'||p_event||':'||p_revision||':'||r.target end;
      label:=case p_kind when 'answer' then '질문 답변' when 'attendance' then
        (case when p_revision=0 then '등원' else '출결 정정' end)||' · '||
        (case r.target when 'mother' then '어머니' else '아버지' end)
        when 'vocab' then '단어 재시험' else '숙제 확인' end;
      insert into public.course_notice_hold(class_id,student_id,kind,event_key,detail,blocked_reason)
        values(r.class_id,sid,k,event_key_value,label,reason)
        on conflict(class_id,student_id,kind,event_key) do update set blocked_reason=excluded.blocked_reason;
    end if;
    return next;
  end loop;
end;
$$;
