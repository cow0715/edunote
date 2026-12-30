begin;

-- Called only from a student OAuth callback returning to a class QR.
-- Keep portal identity checks and lesson selection in their existing functions.
create function public.login_and_scan_class_qr(p_token text,p_kakao text,p_session text,p_phone text)
returns jsonb language plpgsql set search_path='' as $$
declare
  login_status text;
  sid uuid;
  arrival jsonb;
begin
  login_status := public.portal_direct_login('student',p_kakao,p_session,p_phone);
  if login_status is distinct from 'linked' then
    return jsonb_build_object('status',login_status);
  end if;
  select student_id into strict sid from public.course_membership
    where kakao_id=p_kakao and student_id is not null for share;
  arrival := public.scan_lesson_attendance(p_token,sid,null);
  -- A student enrolled elsewhere can still sign up for this class.
  -- Roll back the session and any new binding if the QR was retired during login.
  if arrival->>'status'='closed' then
    raise exception 'Class QR expired';
  end if;
  return jsonb_build_object('status','linked','attendance',arrival);
end;
$$;

revoke all on function public.login_and_scan_class_qr(text,text,text,text) from public,anon,authenticated;
grant execute on function public.login_and_scan_class_qr(text,text,text,text) to service_role;

commit;
