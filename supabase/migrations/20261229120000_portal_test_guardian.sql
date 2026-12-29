-- Provision separately per environment. No phone, login secret or account ID in source.
create table public.portal_test_account (
  student_id uuid primary key references public.student(id) on delete cascade,
  teacher_id uuid not null references public.teacher(id) on delete cascade,
  identity_digest bytea not null unique check (octet_length(identity_digest)=32)
);
alter table public.portal_test_account enable row level security;
revoke all on public.portal_test_account from public,anon,authenticated,service_role;
grant select on public.portal_test_account to service_role;

-- Only an existing, verified student identity gets the additional guardian role.
-- Recheck membership, roster, ownership, approval and active enrollment on every read.
create function public.portal_test_child(p_kakao text)
returns uuid language sql stable set search_path='' as $$
  select s.id from public.portal_test_account a
  join public.student s on s.id=a.student_id and s.teacher_id=a.teacher_id
  join public.teacher t on t.id=a.teacher_id and t.is_admin and t.approval_status='approved'
  join public.course_membership m on m.student_id=s.id and m.kakao_id=p_kakao
  where public.portal_active_student(s.id)
    and public.portal_roster_phone(s.phone)=public.portal_roster_phone(m.kakao_phone)
    and a.identity_digest=sha256(convert_to(p_kakao||':'||public.portal_roster_phone(s.phone),'UTF8'));
$$;
revoke all on function public.portal_test_child(text) from public,anon,authenticated;
grant execute on function public.portal_test_child(text) to service_role;

create or replace function public.portal_guardian_children(p_kakao text)
returns table(student_id uuid, name text, report_token uuid)
language sql stable set search_path='' as $$
 select distinct s.id,s.name,s.share_token
 from public.course_contact_link link join public.student s on s.id=link.student_id
 where link.kakao_id=p_kakao and link.relation in ('mother','father')
   and link.roster_phone=public.portal_roster_phone(
     case link.relation when 'mother' then s.mother_phone else s.father_phone end)
   and public.portal_active_student(s.id)
 union
 select s.id,s.name,s.share_token from public.student s where s.id=public.portal_test_child(p_kakao)
 order by 2,1;
$$;
