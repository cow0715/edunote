-- Replace both entry points in place. Existing callers and grants stay valid.
create or replace function public.book_pdf_batch_prepare(p_job uuid, p_token uuid, p_requests jsonb)
returns setof public.book_pdf_batch language plpgsql set search_path='' as $$
declare
 doc uuid; import_kind text; item jsonb; previous record; outcome text;
 ceiling integer; used bigint; total integer;
begin
 select kind,target_id into import_kind,doc from public.pdf_import_job where id=p_job
  and status='running' and lease_token=p_token and lease_expires_at>now() for update;
 if not found then raise exception 'worker lease lost'; end if;
 if import_kind='bank_book' then
  -- Serialize across replacement jobs too, not just one worker's in-memory map.
  perform 1 from public.book_pdf_document where id=doc for update;
  if jsonb_typeof(p_requests) is distinct from 'array' or jsonb_array_length(p_requests) not between 1 and 10 then raise exception 'invalid book request count'; end if;
  if (select count(*) from jsonb_array_elements(p_requests))<>(select count(distinct x->>'semanticKey') from jsonb_array_elements(p_requests) x) then raise exception 'duplicate textbook evidence in batch'; end if;
  for item in select value from jsonb_array_elements(p_requests) loop
   if coalesce(item->>'semanticKey','') !~ '^[a-f0-9]{64}$' or coalesce(item->>'unitKey','') !~ '^unit-[0-9]+$'
    or not exists(select 1 from public.book_pdf_unit where document_id=doc and unit_key=item->>'unitKey')
    then raise exception 'missing textbook semantic identity'; end if;
   if exists(select 1 from public.pdf_import_checkpoint c join public.pdf_import_job j on j.id=c.job_id
    where j.target_id=doc and j.kind='bank_book' and c.call_key='book-semantic-result:v1:'||(item->>'semanticKey'))
    then raise exception 'textbook response already received'; end if;
   for previous in select b.state,b.outcomes,r from public.book_pdf_batch b join public.pdf_import_job j on j.id=b.job_id
    cross join lateral jsonb_array_elements(b.requests) r where j.target_id=doc and j.kind='bank_book'
     and (r->>'semanticKey'=item->>'semanticKey' or r->>'key'=item->>'key')
     and not coalesce(b.state='rejected' and b.outcomes->>'__not_sent__'='deferred',false) loop
    outcome=previous.outcomes->>(previous.r->>'key');
    if previous.r->>'key' is distinct from item->>'key' or previous.state in ('submitting','submitted')
     or not coalesce((previous.state='ended' and outcome in ('expired','api_error','overloaded_error','rate_limit_error','timeout_error'))
      or (previous.state='rejected' and outcome='http_429'),false)
     then raise exception 'duplicate or uncertain textbook evidence request'; end if;
   end loop;
  end loop;

  -- A replacement job shares the document's call ceiling.
  insert into public.book_pdf_cost_control(document_id) values(doc) on conflict do nothing;
  select call_limit into ceiling from public.book_pdf_cost_control where document_id=doc for update;
  select coalesce(sum(jsonb_array_length(b.requests)),0) into used
  from public.book_pdf_batch b join public.pdf_import_job j on j.id=b.job_id
  where j.kind='bank_book' and j.target_id=doc and not coalesce((b.state='rejected' and b.outcomes->>'__not_sent__'='deferred'),false);
  if used+jsonb_array_length(p_requests)>ceiling then raise exception 'file cumulative call limit exceeded'; end if;
 end if;

  if import_kind not in ('bank_book','bank_questions','bank_explanation') then
    raise exception 'worker lease lost';
  end if;
  if jsonb_typeof(p_requests)<>'array' or jsonb_array_length(p_requests) not between 1 and 1000 then raise exception 'invalid requests'; end if;
  if (select count(*) from jsonb_array_elements(p_requests))<>(select count(distinct r->>'key') from jsonb_array_elements(p_requests) r)
    then raise exception 'duplicate call keys'; end if;
  for item in select value from jsonb_array_elements(p_requests) loop
    if coalesce(item->>'key','') !~ '^[a-f0-9]{64}$' or item ? 'content' or item ? 'params'
      then raise exception 'invalid batch identity'; end if;
    if not (
      (import_kind='bank_book' and coalesce(item->>'task','') in ('book.mapSource','book.auditSource','book.enrichMaterial'))
      or (import_kind='bank_questions' and coalesce(item->>'task','') in ('examBank.parseQuestions','examBank.extractExplanations','vocab.enrich'))
      or (import_kind='bank_explanation' and coalesce(item->>'task','') in ('examBank.extractExplanations','vocab.enrich'))
    ) then raise exception 'invalid batch task'; end if;
    select count(*) into total from public.book_pdf_batch b
      where b.job_id=p_job and not coalesce((b.state='rejected' and b.outcomes->>'__not_sent__'='deferred'),false) and exists(select 1 from jsonb_array_elements(b.requests) r where r->>'key'=item->>'key');
    if total>=3 then raise exception 'batch request attempt limit'; end if;
    if exists(select 1 from public.book_pdf_batch b where b.job_id=p_job and b.state in ('submitting','submitted')
      and exists(select 1 from jsonb_array_elements(b.requests) r where r->>'key'=item->>'key')) then raise exception 'batch request already active'; end if;
  end loop;
  if import_kind='bank_book' and (jsonb_array_length(p_requests)>10 or exists(select 1 from jsonb_array_elements(p_requests) x where coalesce(x->>'unitKey','') !~ '^unit-[0-9]+$' or coalesce(x->>'maxOutputTokens','') !~ '^[0-9]+$')) then raise exception 'cost-aware worker required'; end if;
  return query insert into public.book_pdf_batch(job_id,state,requests) values(p_job,'submitting',p_requests) returning *;
end;
$$;

create or replace function public.book_pdf_cost_summary(p_job uuid, p_token uuid)
returns jsonb language plpgsql set search_path='' as $$
declare
 doc uuid; ctl public.book_pdf_cost_control; info jsonb;
 f public.book_pdf_bundle_file; b public.book_pdf_bundle;
 spent numeric; reserved numeric; unknown_count integer; pending integer;
 active integer; reason text; pilot numeric; used bigint; ceiling integer;
begin
 -- File charges, including unknown settled amounts.
 select target_id into doc from public.pdf_import_job where id=p_job and kind='bank_book'
  and status='running' and lease_token=p_token and lease_expires_at>now();
 if not found then raise exception 'worker lease lost'; end if;
 insert into public.book_pdf_cost_control(document_id) values(doc) on conflict do nothing;
 select * into ctl from public.book_pdf_cost_control where document_id=doc;
 select coalesce(sum(actual_usd) filter(where settled),0),coalesce(sum(reserved_usd) filter(where not settled),0),
  count(*) filter(where settled and actual_usd is null) into spent,reserved,unknown_count from public.pdf_batch_request_cost where document_id=doc;
 info := jsonb_build_object('allowed',ctl.stop_reason is null and unknown_count=0 and spent+ctl.prior_usd+reserved<ctl.limit_usd,
  'reason',coalesce(ctl.stop_reason,case when unknown_count>0 then 'unknown_usage_cost' when spent+ctl.prior_usd+reserved>=ctl.limit_usd then 'file_budget_exceeded' end),
  'limit_usd',ctl.limit_usd,'spent_usd',spent+ctl.prior_usd,'reserved_usd',reserved);

 -- One bundle lock protects the shared budget and concurrent worker slots.
 select * into f from public.book_pdf_bundle_file where document_id=doc;
 if found then
  select * into b from public.book_pdf_bundle where id=f.bundle_id for update;
  select coalesce(sum(c.prior_usd),0) into spent from public.book_pdf_cost_control c join public.book_pdf_bundle_file x on x.document_id=c.document_id where x.bundle_id=b.id;
  select spent+coalesce(sum(c.actual_usd) filter(where c.settled),0),coalesce(sum(c.reserved_usd) filter(where not c.settled),0),count(*) filter(where not c.settled)
   into spent,reserved,pending from public.pdf_batch_request_cost c join public.book_pdf_bundle_file x on x.document_id=c.document_id where x.bundle_id=b.id;
  select count(*) into active from public.book_pdf_bundle_file x where x.bundle_id=b.id and x.document_id<>doc and
   ((x.slot_until>now() and exists(select 1 from public.pdf_import_job j where j.target_id=x.document_id and j.status='running' and j.lease_token=x.slot_token and j.lease_expires_at>now()))
    or exists(select 1 from public.pdf_batch_request_cost c where c.document_id=x.document_id and not c.settled));
  if b.stop_reason is not null then reason='bundle_held';
  elsif b.state<>'ready' then reason='bundle_preparing';
  elsif exists(select 1 from public.book_pdf_bundle_file x join public.book_pdf_document d on d.id=x.document_id where x.bundle_id=b.id and x.preflight is null and d.status<>'published'
   and exists(select 1 from public.pdf_import_job j where j.id=x.job_id and j.status in('queued','running','waiting_batch'))) then reason='bundle_preparing';
  elsif f.preflight is null then reason='profile_preflight_required';
  elsif f.phase='held' then reason='profile_held';
  elsif exists(select 1 from public.pdf_batch_request_cost c join public.book_pdf_bundle_file x on x.document_id=c.document_id where x.bundle_id=b.id and c.settled and c.actual_usd is null) then reason='unknown_usage_cost';
  elsif spent+reserved>=b.limit_usd then reason='bundle_budget_exceeded';
  elsif active>=2 or pending>=8 then reason='bundle_busy'; end if;
  if reason is null and (info->>'allowed')::boolean then update public.book_pdf_bundle_file set slot_token=p_token,slot_until=now()+interval '10 minutes' where document_id=doc; end if;
  select coalesce(sum(case when settled then actual_usd else reserved_usd end),0) into pilot from public.pdf_batch_request_cost where document_id=doc and unit_key in(select jsonb_array_elements_text(f.preflight->'pilot_keys'));
  if reason is null and f.phase='pilot' and pilot>=.5 then reason='pilot_budget_exceeded'; end if;
  info := info || jsonb_build_object('allowed',(info->>'allowed')::boolean and reason is null,'reason',coalesce(info->>'reason',reason),
   'bundle_limit_usd',b.limit_usd,'bundle_spent_usd',spent,'bundle_reserved_usd',reserved,'pilot_usd',pilot,'phase',f.phase);
 end if;

 -- An already prepared batch may reserve dollars at exactly the call limit.
 select call_limit into ceiling from public.book_pdf_cost_control where document_id=doc;
 -- Count submissions, including uncertain and rejected requests, across all jobs
 -- for the same document. New prompt keys/protocols never reset this ceiling.
 select coalesce(sum(jsonb_array_length(batch.requests)),0) into used
 from public.book_pdf_batch batch join public.pdf_import_job j on j.id=batch.job_id
 where j.kind='bank_book' and j.target_id=doc and not coalesce((batch.state='rejected' and batch.outcomes->>'__not_sent__'='deferred'),false);
 info := info || jsonb_build_object('call_limit',ceiling,'calls_used',used)
  -- A batch already prepared at exactly the ceiling still needs its dollar
  -- reservation. prepare and the client enforce used + NEW requests <= ceiling.
  || case when used>ceiling then jsonb_build_object('allowed',false,'reason',coalesce(info->>'reason','file_call_limit')) else '{}'::jsonb end;
 info := info || jsonb_build_object('unit_guard_version',1);

 -- Recheck the current approval after the slot update.
 select * into f from public.book_pdf_bundle_file where document_id=doc;
 if found and (f.phase='pilot_review' or (f.phase='bulk' and f.pilot_approved_hash is distinct from public.book_pdf_pilot_hash(doc))) then
  return info||jsonb_build_object('allowed',false,'reason','pilot_review_required');
 end if;
 return info;
end;
$$;
