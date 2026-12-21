begin;

-- Keep class permissions in course_membership. Pending invitations never carry a Kakao identity.
alter table public.course_membership
  add column if not exists assistant_name text,
  add column if not exists assistant_phone text,
  add column if not exists assistant_link_hash text,
  add column if not exists assistant_revision uuid not null default gen_random_uuid(),
  add column if not exists assistant_sent_at timestamptz,
  add column if not exists assistant_joined_at timestamptz,
  add column if not exists assistant_delivery text,
  add column if not exists assistant_message_id text;

create unique index if not exists assistant_class_phone
  on public.course_membership(class_id, assistant_phone) where assistant_phone is not null;
create unique index if not exists assistant_one_time_link
  on public.course_membership(assistant_link_hash) where assistant_link_hash is not null;

-- Existing memberships and invitations are left unchanged.
create or replace function public.accept_assistant_invitation(
  p_hash text, p_phone text, p_kakao text, p_session text
) returns text language plpgsql security invoker set search_path='' as $$
declare
  member public.course_membership;
begin
  if p_phone is null or p_phone !~ '^01[016789][0-9]{7,8}$'
    or p_kakao is null or p_kakao !~ '^[1-9][0-9]*$'
    or p_session is null or p_session !~ '^[0-9a-f]{64}$' then return 'invalid'; end if;

  select m.* into member from public.course_membership m
    join public.class c on c.id=m.class_id
    where m.assistant_link_hash=p_hash and m.kakao_id is null
      and c.archived_at is null and m.invite_expires>clock_timestamp()
    for update of m for share of c;
  if not found then return 'expired'; end if;
  if member.assistant_phone is distinct from p_phone then return 'mismatch'; end if;
  if exists(select 1 from public.course_membership where class_id=member.class_id and kakao_id=p_kakao)
    then return 'duplicate'; end if;

  update public.course_membership set kakao_id=p_kakao,assistant_joined_at=now(),
    assistant_link_hash=null,invite_hash=null,invite_expires=null,assistant_revision=gen_random_uuid()
    where id=member.id;
  perform public.save_course_kakao_login(p_session,p_kakao,false,null);
  return member.class_id::text;
end;
$$;
revoke all on function public.accept_assistant_invitation(text,text,text,text) from public,anon,authenticated;
grant execute on function public.accept_assistant_invitation(text,text,text,text) to service_role;
commit;
