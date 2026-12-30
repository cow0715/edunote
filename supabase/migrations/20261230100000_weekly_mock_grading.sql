begin;
-- Approved points belong to one immutable upload. The producer's original stays intact.
alter table public.weekly_mock_material add column if not exists grading jsonb;
alter table public.course_exam add column if not exists weekly_material_id uuid;
create unique index if not exists course_exam_weekly_material_once
  on public.course_exam(week_id,weekly_material_id) where weekly_material_id is not null;

create or replace function public.approve_weekly_grading(
  p_teacher uuid, p_material uuid, p_hash text, p_points jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  m public.weekly_mock_material%rowtype;
  total integer;
  approval jsonb;
begin
  select * into strict m from public.weekly_mock_material
    where id=p_material and teacher_id=p_teacher and source_format='ex2' for update;
  if p_hash is distinct from m.source_hash or jsonb_typeof(p_points) is distinct from 'array'
    or jsonb_array_length(p_points) <> m.item_count
    or (m.item_count, m.document#>>'{material,kind}') not in ((12,'half_mock'),(45,'full_mock'))
    or exists(select from jsonb_array_elements(p_points) n where n not in ('2'::jsonb,'3'::jsonb))
  then raise exception 'invalid_grading'; end if;
  select sum(n::integer) into total from jsonb_array_elements_text(p_points) n;
  if m.item_count=45 and total<>100 then raise exception 'invalid_grading'; end if;
  if m.grading is not null then
    if m.grading->'points'=p_points and m.grading->>'hash'=p_hash then return m.grading; end if;
    raise exception 'already_approved';
  end if;
  approval := jsonb_build_object('hash',p_hash,'teacher',p_teacher,'points',p_points,'at',now());
  update public.weekly_mock_material set grading=approval,
    catalog=coalesce(catalog,'{}'::jsonb) || jsonb_build_object('gradingApproved',true,
      'mockKind',m.document#>>'{material,kind}','total',total,'confirmed',m.item_count,'blockers','[]'::jsonb)
    where id=m.id;
  return approval;
end $$;

-- One RPC is one transaction, including the existing course recipient triggers.
create or replace function public.assign_weekly_grading(
  p_teacher uuid, p_material uuid, p_hash text, p_targets jsonb, p_package jsonb
) returns integer language plpgsql security definer set search_path='' as $$
declare
  m public.weekly_mock_material%rowtype;
  target record;
  matched integer := 0;
  added integer := 0;
  existing public.course_exam%rowtype;
begin
  select * into strict m from public.weekly_mock_material
    where id=p_material and teacher_id=p_teacher and source_format='ex2' for share;
  if m.grading is null or p_hash is distinct from m.source_hash
    or m.grading->>'hash' is distinct from p_hash or m.grading->>'teacher' is distinct from p_teacher::text
    or jsonb_typeof(p_targets) is distinct from 'array' or jsonb_array_length(p_targets) not between 1 and 100
    or jsonb_array_length(p_targets) <> (select count(distinct "classId") from jsonb_to_recordset(p_targets) as t("classId" uuid))
    or jsonb_array_length(p_package->'items') is distinct from m.item_count
    or p_package->>'name' is distinct from trim(m.document#>>'{material,name}')
    or exists (
      select from jsonb_array_elements(p_package->'items') with ordinality as k(item,n)
      where item->'points' is distinct from (m.grading->'points')->(n::int-1)
        or item->>'answer' is distinct from (select q->>'answer' from jsonb_array_elements(m.document->'items') q where (q->>'seat')::int=n)
    )
  then raise exception 'approval_required'; end if;
  for target in
    select w.id from jsonb_to_recordset(p_targets) as t("classId" uuid,"weekId" uuid)
      join public.class c on c.id=t."classId"
      join public.week w on w.id=t."weekId" and w.class_id=c.id
      where c.teacher_id=p_teacher and c.archived_at is null and c.learning_mode='csat'
      order by c.id,w.id for update of c,w
  loop
    matched := matched + 1;
    select * into existing from public.course_exam
      where week_id=target.id and (weekly_material_id=m.id or package_name=p_package->>'name') for update;
    if found then
      if existing.package_digest is distinct from p_package->>'digest' then raise exception 'package_conflict'; end if;
      continue;
    end if;
    insert into public.course_exam(week_id,title,items,package_name,package_digest,package_review,weekly_material_id,results_public)
      values(target.id,m.title,p_package->'items',p_package->>'name',p_package->>'digest',p_package->'review',m.id,false);
    added := added+1;
  end loop;
  if matched<>jsonb_array_length(p_targets) then raise exception 'invalid_target'; end if;
  return added;
end $$;
revoke all on function public.approve_weekly_grading(uuid,uuid,text,jsonb),
  public.assign_weekly_grading(uuid,uuid,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.approve_weekly_grading(uuid,uuid,text,jsonb),
  public.assign_weekly_grading(uuid,uuid,text,jsonb,jsonb) to service_role;
commit;
