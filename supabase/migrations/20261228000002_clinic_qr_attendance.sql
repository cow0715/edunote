-- Apply after class_clinic_slots and the existing fixed QR migrations.
begin;
alter table public.clinic_attendance
  add column if not exists scanned_at timestamptz,
  add column if not exists qr_review boolean not null default false;

-- Resolve and record atomically. A choice is only a hint and is revalidated on every call.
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
    where qr.token=p_token and qr.expires_at='infinity' and c.archived_at is null and c.learning_mode='csat'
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
      and (s.class_id=q.class_id or (s.class_id is null and (
        not exists(select 1 from public.clinic_slot own where own.class_id=q.class_id and not own.use_common)
        -- A previously enrolled common session survives a move to a custom schedule.
        or not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id
          where cs.student_id=p_student and cs.left_at is null and cs.joined_at<=now()
            and c.teacher_id=owner_id and c.archived_at is null and not exists(
              select 1 from public.clinic_slot own where own.class_id=c.id and not own.use_common))
      )))
    order by s.starts_at,s.id for share of s,e
  loop
    scheduled := true;
    if local_now between day+item.starts_at-interval '60 minutes' and day+item.ends_at+interval '30 minutes'
      and not (choices @> jsonb_build_array(jsonb_build_object('id',item.id::text))) then
      choices := choices || jsonb_build_array(jsonb_build_object('id',item.id::text,
        'label',case when item.class_id is null then '공통 클리닉' else '클리닉' end,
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
revoke all on function public.scan_lesson_attendance(text,uuid,text) from public,anon,authenticated;
grant execute on function public.scan_lesson_attendance(text,uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
