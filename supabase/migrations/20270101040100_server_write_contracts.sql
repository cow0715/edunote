-- Install additional signatures for the rolling release. Only server callers may use these.
-- Classification metadata comes from the same catalog as uploads. Keep ownership,
-- version, in-flight job and printed source checks inside the write transaction.

create function public.book_pdf_classify(p_id uuid, p_teacher uuid, p_revision integer, p_code text, p_year integer, p_volume text, p_title text)
returns boolean language plpgsql set search_path='' as $$
declare d public.book_pdf_document; correcting boolean;
begin
  if nullif(trim(p_title),'') is null then raise exception 'missing book title'; end if;
  select * into d from public.book_pdf_document where id=p_id and teacher_id=p_teacher for update;
  if not found or d.revision is distinct from p_revision then return false; end if;
  if p_code is null or p_code not in ('suteuk_english','suteuk_reading','suwan_english') or p_year is null or p_year not between 1900 and 2200
    or p_volume is null or p_volume not in ('full','upper','lower','type','practical') or (p_code='suwan_english' and p_volume in ('upper','lower')) or (p_code<>'suwan_english' and p_volume in ('type','practical')) then raise exception 'invalid book classification'; end if;
  if exists(select 1 from public.pdf_import_job where target_id=d.id and teacher_id=p_teacher and status in ('queued','running','waiting_batch'))
    then raise exception '처리 중인 자료는 분류를 변경할 수 없습니다.' using errcode='55000'; end if;
  select exists(select 1 from public.pdf_import_job where target_id=d.id and teacher_id=p_teacher and status='failed'
    and result->>'metadata_conflict'='true') into correcting;
  if jsonb_array_length(coalesce(d.manifest->'printed_years','[]'::jsonb))=1 and (d.manifest->'printed_years'->>0)::integer<>p_year then
    raise exception '선택한 학년도와 PDF에 인쇄된 학년도가 다릅니다.'; end if;
  if d.book_code is not null and d.book_code is distinct from p_code and (d.manifest->>'question_count')::integer>0 then
    raise exception '추출된 교재의 종류는 변경할 수 없습니다. 학년도·분권만 수정할 수 있습니다.'; end if;
  update public.book_pdf_document set book_code=p_code,academic_year=p_year,volume=p_volume,
    title=p_title,metadata_reviewed=true,revision=revision+1,
    status=case when correcting then 'processing' else status end,
    manifest=case when correcting then manifest-'classification_error' else manifest end where id=d.id;
  if correcting then
    update public.pdf_import_job set result=null,error='분류를 수정했습니다. 같은 작업을 재실행할 수 있습니다.'
      where target_id=d.id and teacher_id=p_teacher and status='failed' and result->>'metadata_conflict'='true';
  end if;
  return true;
end;
$$;
revoke all on function public.book_pdf_classify(uuid, uuid, integer, text, integer, text, text) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_classify(uuid, uuid, integer, text, integer, text, text) to service_role;


create function public.book_pdf_reserve(p_teacher uuid, p_hash text, p_code text, p_year integer, p_volume text, p_title text)
returns jsonb language plpgsql set search_path='' as $$
declare d public.book_pdf_document;
begin
  if nullif(trim(p_title),'') is null then raise exception 'missing book title'; end if;
  if p_hash!~'^[a-f0-9]{64}$' or p_hash is null or p_teacher is null or (p_code is null or p_code not in ('suteuk_english','suteuk_reading','suwan_english'))
    or p_year is null or p_year not between 1900 and 2200 or p_volume is null or p_volume not in ('full','upper','lower','type','practical') or (p_code='suwan_english' and p_volume in ('upper','lower')) or (p_code<>'suwan_english' and p_volume in ('type','practical')) then raise exception 'invalid book registration'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_teacher::text||':'||p_hash,0));
  select * into d from public.book_pdf_document where teacher_id=p_teacher and source_sha256=p_hash order by created_at,id limit 1;
  if found then return to_jsonb(d)||jsonb_build_object('reused',true); end if;
  insert into public.book_pdf_document(teacher_id,title,academic_year,book_code,volume,source_sha256)
    values(p_teacher,p_title,p_year,p_code,p_volume,p_hash) returning * into d;
  return to_jsonb(d)||jsonb_build_object('reused',false);
end;
$$;
revoke all on function public.book_pdf_reserve(uuid, text, text, integer, text, text) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_reserve(uuid, text, text, integer, text, text) to service_role;


create function public.book_pdf_publish(p_document_id uuid, p_teacher_id uuid, p_expected_revision integer, p_versions jsonb, p_hashes jsonb, p_vocab jsonb, p_display jsonb)
returns uuid language plpgsql set search_path='' as $$
declare d public.book_pdf_document; u public.book_pdf_unit; q jsonb; ref jsonb;
  display jsonb; bank uuid; question_id uuid; collection uuid; ordinal integer:=0; expected integer;
begin
  select * into d from public.book_pdf_document where id=p_document_id and teacher_id=p_teacher_id for update;
  if not found then raise exception '자료를 찾을 수 없습니다.' using errcode='55000'; end if;
  if d.status='published' then return d.exam_bank_id; end if;
  if d.status<>'review' or d.revision<>p_expected_revision or not d.metadata_reviewed or d.manifest is null
    or coalesce(jsonb_array_length(d.manifest->'errors'),-1)<>0 then
    raise exception '자료 정보와 문서 경계를 확인해주세요.' using errcode='55000'; end if;
  expected:=jsonb_array_length(d.manifest->'units');
  if expected=0 or (select count(*) from public.book_pdf_unit where document_id=d.id)<>expected then
    raise exception '추출되지 않은 지문 묶음이 있습니다.' using errcode='55000'; end if;
  for u in select * from public.book_pdf_unit where document_id=d.id order by unit_order for update loop
    if u.extraction is null or u.verified_version is distinct from u.version
      or (p_versions->>u.unit_key)::integer is distinct from u.version
      or coalesce(jsonb_array_length(u.validation->'errors'),-1)<>0
      or u.verification->>'status' is distinct from 'passed'
      or not public.book_pdf_valid_proof(u.verification,u.extraction,u.manifest,u.enrichment,d.source_sha256)
      or d.source_sha256 is null or u.verification->>'pdf_hash' is distinct from d.source_sha256
      or coalesce(jsonb_array_length(u.verification->'issues'),-1)<>0
      or u.verification->'checks' is distinct from '{"boundaries":true,"legibility":true,"formatting":true,"visual_reference":true}'::jsonb
      or (p_hashes->>u.unit_key) is null or (p_hashes->>u.unit_key) is distinct from (u.verification->>'extraction_hash')
      or jsonb_array_length(u.extraction->'questions')<>jsonb_array_length(u.manifest->'questions') then
      raise exception '모든 묶음의 최신 자동 검증이 필요합니다.' using errcode='55000'; end if;
  end loop;
  bank:=d.exam_bank_id;
  if bank is not null then
    perform 1 from public.exam_bank where id=bank and teacher_id=d.teacher_id and material_kind='textbook' for update;
    if not found then raise exception '기존 문제은행 소유권 또는 자료 유형 오류'; end if;
    if exists(select 1 from public.exam_bank_question e where e.exam_bank_id=bank and
      (e.source_document_id is distinct from d.id or e.source_key is null or not exists(
        select 1 from public.book_pdf_unit x cross join lateral jsonb_array_elements(x.manifest->'questions') r
        where x.document_id=d.id and r->>'key'=e.source_key))) then
      raise exception '기존 문제은행 문항이 원문 목록과 다릅니다.'; end if;
  else
  insert into public.exam_bank(teacher_id,title,exam_year,exam_month,grade,source,form_type,material_kind)
    values(d.teacher_id,d.title,d.academic_year,null,null,'교재',null,'textbook') returning id into bank;
  end if;
  for u in select * from public.book_pdf_unit where document_id=d.id order by unit_order loop
    for ref in select value from jsonb_array_elements(u.manifest->'questions') loop
      select value into q from jsonb_array_elements(u.extraction->'questions') where value->>'key'=ref->>'key';
      if q is null or (q->>'answer')::integer is distinct from (ref->>'printed_answer')::integer
        or jsonb_typeof(q->'choices') is distinct from 'array'
        or not (jsonb_array_length(q->'choices')=5 or (
          jsonb_array_length(q->'choices')=0
          and coalesce(q->>'question_type','') in ('grammar','vocabulary','irrelevant','insert')
          and not exists (select 1 from unnest(array['①','②','③','④','⑤']) as markers(marker)
            where strpos(translate(coalesce(u.extraction->>'passage',''),'❶❷❸❹❺','①②③④⑤'),marker)=0))) then raise exception '원문 문항·정답 대응 오류'; end if;
      ordinal:=ordinal+1;
      display := p_display->(ordinal-1);
      if display->>'key' is distinct from ref->>'key' or display->>'unit' is distinct from u.unit_key
        or display->>'answer' is distinct from substr('①②③④⑤',(q->>'answer')::integer,1)
        or display->>'solution' is null or display->>'vocabulary' is null
        then raise exception 'invalid question projection'; end if;
      -- Preserve existing questions, edits, references and vocabulary. Never overwrite.
      if exists(select 1 from public.exam_bank_question e where e.exam_bank_id=bank
        and e.source_document_id=d.id and e.source_key=ref->>'key') then continue; end if;
      insert into public.exam_bank_question(exam_bank_id,question_number,question_type,passage,question_text,choices,answer,raw_text,
        explanation_intent,explanation_translation,explanation_solution,explanation_vocabulary,
        source_key,source_label,source_group_key,source_pages,source_document_id)
      values(bank,ordinal,q->>'question_type',u.extraction->>'passage',q->>'stem',q->'choices',
        display->>'answer',u.manifest->>'left_text',q->>'intent',u.extraction->>'translation',
        display->>'solution',display->>'vocabulary',
        ref->>'key',ref->>'label',u.unit_key,array(select value::integer from jsonb_array_elements_text(u.manifest->'pages')),d.id)
        returning id into question_id;
      insert into public.exam_bank_question_vocab(question_id,word,normalized_word,meaning,topic,sort_order)
        select question_id,v->>'word',v->>'normalized_word',v->>'meaning',v->>'topic',n::integer
        from jsonb_array_elements(p_vocab) with ordinality as x(v,n) where v->>'key'=ref->>'key';
    end loop;
  end loop;
  if jsonb_array_length(p_display) is distinct from ordinal or ordinal<>(d.manifest->>'question_count')::integer then raise exception '문항 수가 원문과 다릅니다.'; end if;
  if (select count(*) from public.exam_bank_question where exam_bank_id=bank)<>ordinal then raise exception '저장 문항 수 불일치'; end if;
  if exists(select 1 from public.exam_bank_question_vocab v join public.exam_bank_question q2 on q2.id=v.question_id where q2.exam_bank_id=bank) then
    insert into public.vocab_collection(teacher_id,title,grade,year_from,year_to,months,source_document_id)
      values(d.teacher_id,d.title||' 어휘',null,d.academic_year,d.academic_year,'{}',d.id) returning id into collection;
    insert into public.vocab_collection_item(collection_id,word,meaning,frequency,topic,sources,sort_order)
      select collection,min(v.word),string_agg(distinct v.meaning,' / '),count(distinct q2.source_group_key)::integer,min(v.topic),
        jsonb_agg(distinct jsonb_build_object('source','교재','source_title',d.title,'source_label',q2.source_label,
          'question_number',q2.question_number,'year',d.academic_year,'month',null,'grade',null)),
        row_number() over(order by v.normalized_word)::integer
      from public.exam_bank_question_vocab v join public.exam_bank_question q2 on q2.id=v.question_id
      where q2.exam_bank_id=bank group by v.normalized_word;
    update public.vocab_collection set item_count=(select count(*) from public.vocab_collection_item where collection_id=collection) where id=collection;
  end if;
  update public.book_pdf_document set status='published',exam_bank_id=bank,published_at=now(),revision=revision+1 where id=d.id;
  return bank;
end;
$$;
revoke all on function public.book_pdf_publish(uuid, uuid, integer, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_publish(uuid, uuid, integer, jsonb, jsonb, jsonb, jsonb) to service_role;


-- The worker computes the quality outcome. Compare the full observed snapshot under
-- the document lock before committing the signal and the stop reason together.
create function public.book_pdf_cost_quality(p_job uuid, p_token uuid, p_unit text, p_status text, p_expected jsonb, p_reason text)
returns boolean language plpgsql set search_path='' as $$
declare doc uuid; current_flags jsonb;
begin
 select target_id into doc from public.pdf_import_job where id=p_job and kind='bank_book'
  and status='running' and lease_token=p_token and lease_expires_at>now() for update;
 if not found then raise exception 'worker lease lost'; end if;
 if p_unit is null or p_status is null or p_unit !~ '^unit-[0-9]+$' or p_status not in ('mapped','repair','failed','passed')
    or p_reason not in ('quality_failure_rate','quality_repair_rate') then raise exception 'invalid quality signal'; end if;
 insert into public.book_pdf_cost_control(document_id) values(doc) on conflict do nothing;
 select quality into current_flags from public.book_pdf_cost_control where document_id=doc for update;
 if current_flags is distinct from p_expected then return false; end if;
 update public.book_pdf_cost_control set
  quality=jsonb_set(quality,array[p_unit],coalesce(quality->p_unit,'{}'::jsonb)||jsonb_build_object('checked',true,p_status,true)),
  stop_reason=coalesce(stop_reason,p_reason), updated_at=now()
 where document_id=doc;
 return true;
end;
$$;
revoke all on function public.book_pdf_cost_quality(uuid, uuid, text, text, jsonb, text) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_cost_quality(uuid, uuid, text, text, jsonb, text) to service_role;


create function public.book_pdf_profile_plan(p_job uuid, p_token uuid, p_plan jsonb, p_unit_count integer)
returns jsonb language plpgsql set search_path='' as $$
declare doc uuid; f public.book_pdf_bundle_file;
begin
 select target_id into doc from public.pdf_import_job where id=p_job and kind='bank_book' and status='running' and lease_token=p_token and lease_expires_at>now();
 if not found then raise exception 'worker lease lost'; end if;
 select * into f from public.book_pdf_bundle_file where document_id=doc for update;
 if not found then raise exception 'bundle required'; end if;
 if p_unit_count is distinct from (p_plan->>'unit_count')::int
  or p_unit_count is distinct from (select count(*) from public.book_pdf_unit where document_id=doc)
  or exists(select 1 from jsonb_array_elements_text(p_plan->'pilot_keys') k where not exists(select 1 from public.book_pdf_unit where document_id=doc and unit_key=k)) then raise exception 'invalid profile plan'; end if;
 if f.preflight is not null and f.preflight is distinct from p_plan then
  update public.book_pdf_bundle_file set phase='held',reason='처리 중 형식별 파서·원문 좌표가 변경돼 새 요청을 차단했습니다.' where document_id=doc;
  update public.book_pdf_bundle set stop_reason='처리 중 원문·파서 버전이 바뀌어 묶음의 새 요청을 차단했습니다.' where id=f.bundle_id;
 else update public.book_pdf_bundle_file set preflight=p_plan where document_id=doc; end if;
 select * into f from public.book_pdf_bundle_file where document_id=doc;
 return jsonb_build_object('phase',f.phase,'reason',f.reason,'pilot_keys',f.preflight->'pilot_keys');
end;
$$;
revoke all on function public.book_pdf_profile_plan(uuid, uuid, jsonb, integer) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_profile_plan(uuid, uuid, jsonb, integer) to service_role;


create function public.book_pdf_stage(p_job_id uuid, p_token uuid, p_unit_key text, p_extraction jsonb, p_validation jsonb, p_verification jsonb, p_enrichment jsonb, p_complete boolean)
returns void language plpgsql set search_path='' as $$
declare j public.pdf_import_job; d public.book_pdf_document;
begin
  select * into j from public.pdf_import_job where id=p_job_id and kind='bank_book';
  if not found then raise exception 'worker job missing' using errcode='55000'; end if;
  select * into d from public.book_pdf_document where id=j.target_id and teacher_id=j.teacher_id for update;
  if not found or d.status<>'processing' then raise exception 'draft is no longer processing' using errcode='55000'; end if;
  perform 1 from public.pdf_import_job where id=j.id and status='running' and lease_token=p_token and lease_expires_at>now() for update;
  if not found then raise exception 'worker lease lost' using errcode='55000'; end if;
  if p_complete is distinct from (p_unit_key is null) then raise exception 'invalid stage'; end if;
  if p_complete then
    update public.book_pdf_document set status='review' where id=d.id;
  else
    if p_verification->>'status'='passed' and (
      coalesce(jsonb_array_length(p_validation->'errors'),-1)<>0
      or not public.book_pdf_valid_proof(p_verification,p_extraction,
        (select manifest from public.book_pdf_unit where document_id=d.id and unit_key=p_unit_key),p_enrichment,d.source_sha256)
    ) then raise exception 'invalid automated verification' using errcode='55000'; end if;
    update public.book_pdf_unit set extraction=p_extraction,enrichment=p_enrichment,validation=p_validation,verification=p_verification,
      verified_version=case when p_verification->>'status'='passed' then version else null end
      where document_id=d.id and unit_key=p_unit_key;
    if not found then raise exception 'draft unit missing' using errcode='55000'; end if;
  end if;
end;
$$;
revoke all on function public.book_pdf_stage(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, boolean) from public, anon, authenticated, edunote_app;
grant execute on function public.book_pdf_stage(uuid, uuid, text, jsonb, jsonb, jsonb, jsonb, boolean) to service_role;


-- Ordinary logins use a direct server insert. For enrollment, save the
-- single-use phone consent and claim the invitation in the same transaction.
create function public.begin_course_signup(p_session text,p_kakao text,p_phone text,p_invite text)
returns text language plpgsql set search_path='' as $$
declare
 member public.course_membership;
 owner_id uuid;
 pending_phone text;
begin
 if p_invite is null or p_invite not like 'phone:%' then return 'invalid'; end if;
 update public.course_session set signup_phone=null where kakao_id=p_kakao and signup_phone is not null;
 if not exists(select 1 from public.course_membership where kakao_id=p_kakao and student_id is not null)
 then pending_phone:=p_phone; end if;
 insert into public.course_session(token_hash,kakao_id,expires_at,signup_phone)
 values (p_session,p_kakao,now()+interval '7 days',pending_phone);
 if pending_phone is null then return 'phone_required'; end if;
 select * into member from public.course_membership where invite_hash=p_invite and invite_expires>now() and student_id is not null and kakao_id is null for update;
 if not found then return 'invalid'; end if;
 select teacher_id into owner_id from public.student where id=member.student_id and regexp_replace(phone,'[^0-9]','','g')=pending_phone for update;
 if owner_id is null or (select count(*) from public.student where teacher_id=owner_id and regexp_replace(phone,'[^0-9]','','g')=pending_phone)<>1
   or not exists(select 1 from public.class_student cs join public.class c on c.id=cs.class_id where cs.student_id=member.student_id and c.teacher_id=owner_id and c.archived_at is null and cs.left_at is null and cs.joined_at<=now())
 then return 'mismatch'; end if;
 return public.claim_course_invite(p_session,p_invite);
end;
$$;
revoke all on function public.begin_course_signup(text,text,text,text) from public,anon,authenticated,edunote_app;
grant execute on function public.begin_course_signup(text,text,text,text) to service_role;

notify pgrst, 'reload schema';
