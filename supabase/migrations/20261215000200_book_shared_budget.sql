-- Only registrations opened after this migration can share their existing
-- total. A previously opened bundle may still be receiving its first job.
begin;
alter table public.book_pdf_bundle add column if not exists shared_budget boolean not null default false;
alter table public.book_pdf_bundle alter column shared_budget set default true;

create or replace function public.book_pdf_initialize_shared_budget()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  -- Registration attaches the document first and fills job_id later. Reusing
  -- a stopped, standalone or already budgeted document never increases its cap.
  if tg_op='UPDATE' and old.job_id is not null then return new; end if;
  insert into public.book_pdf_cost_control(document_id, limit_usd)
    select new.document_id,b.limit_usd
    from public.book_pdf_bundle b join public.pdf_import_job j on j.id=new.job_id
    where b.id=new.bundle_id and b.shared_budget and b.state='preparing' and b.recovery_authorization is null
      and jsonb_array_length(b.files)>1 and b.limit_usd<=jsonb_array_length(b.files)*5
      and j.kind='bank_book' and j.status='queued' and j.target_id=new.document_id and j.teacher_id=b.teacher_id
      and j.payload->>'bundleId'=b.id::text and jsonb_typeof(j.payload->'llmRoute')='object'
    on conflict(document_id) do nothing;
  return new;
end $$;
revoke all on function public.book_pdf_initialize_shared_budget() from public,anon,authenticated;
grant execute on function public.book_pdf_initialize_shared_budget() to service_role;
drop trigger if exists book_pdf_initialize_shared_budget on public.book_pdf_bundle_file;
create trigger book_pdf_initialize_shared_budget after insert or update of job_id on public.book_pdf_bundle_file
  for each row when (new.job_id is not null) execute function public.book_pdf_initialize_shared_budget();

-- Keep the existing bundle lock, pilot and live-request gates. Round each
-- request up to the same microdollar as book_pdf_cost_reserve_file before
-- comparing the combined reservation against either limit.
create or replace function public.book_pdf_cost_reserve(p_job uuid,p_token uuid,p_batch uuid,p_estimates jsonb,p_protocol text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare doc uuid; f public.book_pdf_bundle_file; info jsonb; price numeric=0; item jsonb; model text; live integer;
begin
 select target_id into doc from public.pdf_import_job where id=p_job;
 select * into f from public.book_pdf_bundle_file where document_id=doc;
 if not found then return public.book_pdf_cost_reserve_file(p_job,p_token,p_batch,p_estimates,p_protocol); end if;
 perform 1 from public.book_pdf_bundle where id=f.bundle_id for update;
 info=public.book_pdf_cost_summary(p_job,p_token);
 if not (info->>'allowed')::boolean then return info; end if;
 if jsonb_typeof(p_estimates)<>'array' or jsonb_array_length(p_estimates) not between 1 and 4 then raise exception 'bundle window is four per file'; end if;
 for item in select value from jsonb_array_elements(p_estimates) loop
  if f.phase='pilot' and not (f.preflight->'pilot_keys' ? (item->>'unitKey')) then raise exception 'request outside pilot'; end if;
  select r->>'model' into model from public.book_pdf_batch b cross join lateral jsonb_array_elements(b.requests) r where b.id=p_batch and r->>'key'=item->>'key';
  price=price+ceil(public.pdf_batch_token_cost(model,jsonb_build_object('inputTokens',(item->>'inputLimit')::numeric,'outputTokens',(item->>'maxOutputTokens')::numeric,'cacheReadTokens',0,'cacheWriteTokens',0))*1000000)/1000000;
 end loop;
 if price is null or price<=0 then raise exception 'unknown bundle request cost'; end if;
 select count(*) into live from public.pdf_batch_request_cost c join public.book_pdf_bundle_file x on x.document_id=c.document_id where x.bundle_id=f.bundle_id and not c.settled;
 if live+jsonb_array_length(p_estimates)>8 then return info || jsonb_build_object('allowed',false,'reason','bundle_busy'); end if;
 if (info->>'bundle_spent_usd')::numeric+(info->>'bundle_reserved_usd')::numeric+price>(info->>'bundle_limit_usd')::numeric then return info || jsonb_build_object('allowed',false,'reason','bundle_budget_exceeded'); end if;
 if f.phase='pilot' and (info->>'pilot_usd')::numeric+price>.5 then return info || jsonb_build_object('allowed',false,'reason','pilot_budget_exceeded'); end if;
 return public.book_pdf_cost_reserve_file(p_job,p_token,p_batch,p_estimates,p_protocol);
end $$;

revoke all on function public.book_pdf_cost_reserve(uuid,uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.book_pdf_cost_reserve(uuid,uuid,uuid,jsonb,text) to service_role;

-- History needs the effective file cap, including previous recovery authorizations.
create or replace function public.book_pdf_bundle_read(p_teacher uuid)
returns jsonb language sql security invoker set search_path='' as $$
 select coalesce(jsonb_agg(v order by v->>'created_at' desc),'[]'::jsonb) from (
 select jsonb_build_object('id',b.id,'state',b.state,'created_at',b.created_at,'limit_usd',b.limit_usd,'stop_reason',b.stop_reason,
  'files',coalesce((select jsonb_agg(jsonb_build_object('document_id',d.id,'title',d.title,'phase',x.phase,'reason',x.reason,
   'job_id',j.id,'status',case when d.status='published' then 'published' else coalesce(j.status,'queued') end,'error',j.error,
   'unit_count',jsonb_array_length(d.manifest->'units'),'question_count',d.manifest->'question_count',
   'done_units',(select count(*) from public.book_pdf_unit u where u.document_id=d.id and u.verification->>'status'='passed' and u.enrichment->>'status'='complete' and u.verified_version=u.version),
   'limit_usd',coalesce(c.limit_usd,5),'spent_usd',coalesce(c.prior_usd,0)+(select coalesce(sum(actual_usd) filter(where settled),0) from public.pdf_batch_request_cost where document_id=d.id),
   'reserved_usd',(select coalesce(sum(reserved_usd) filter(where not settled),0) from public.pdf_batch_request_cost where document_id=d.id)) order by x.position)
   from public.book_pdf_bundle_file x join public.book_pdf_document d on d.id=x.document_id left join public.pdf_import_job j on j.id=x.job_id
    left join public.book_pdf_cost_control c on c.document_id=d.id where x.bundle_id=b.id),'[]'::jsonb)) v
 from public.book_pdf_bundle b where b.teacher_id=p_teacher order by b.created_at desc limit 20) rows;
$$;
revoke all on function public.book_pdf_bundle_read(uuid) from public,anon,authenticated;
grant execute on function public.book_pdf_bundle_read(uuid) to service_role;
commit;
