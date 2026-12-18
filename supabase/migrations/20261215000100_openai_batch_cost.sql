-- Apply before enabling OpenAI. No backfill, job resume or change to an existing approval.
begin;
alter table public.cost_entry drop constraint if exists cost_entry_provider_check;
alter table public.cost_entry add constraint cost_entry_provider_check
 check (provider in ('vercel','supabase','naver','claude','openai','solapi','gcp','other'));

create or replace function public.book_pdf_batch_update(p_job uuid,p_token uuid,p_batch uuid,p_state text,p_provider text,p_outcomes jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare old_state text;
begin
  perform 1 from public.pdf_import_job where id=p_job and kind in ('bank_book','bank_questions','bank_explanation') and status='running'
    and lease_token=p_token and lease_expires_at>now() for update;
  if not found then raise exception 'worker lease lost'; end if;
  select state into old_state from public.book_pdf_batch where id=p_batch and job_id=p_job for update;
  if not found or not ((old_state='submitting' and p_state in ('submitted','rejected')) or (old_state='submitted' and p_state='ended'))
    then raise exception 'invalid batch transition'; end if;
  if p_state in ('submitted','ended') and coalesce(p_provider,'') !~
    (case when (select payload #>> '{llmRoute,provider}' from public.pdf_import_job where id=p_job)='openai'
     then '^batch_[a-zA-Z0-9_-]+$' else '^msgbatch_[a-zA-Z0-9_-]+$' end) then raise exception 'invalid provider batch'; end if;
  if p_state='ended' and p_provider is distinct from (select provider_id from public.book_pdf_batch where id=p_batch)
   then raise exception 'batch id changed'; end if;
  update public.book_pdf_batch set state=p_state,provider_id=p_provider,outcomes=p_outcomes,updated_at=now() where id=p_batch;
end $$;

-- Batch is half the standard rate. Inputs are uncached, read and 30-minute write buckets.
-- Compute the long-context multiplier once per request, never over monthly totals.
create or replace function public.pdf_batch_token_cost(p_model text,p_usage jsonb)
returns numeric language sql immutable security invoker set search_path='' as $$
 select case when i>=0 and o>=0 and r>=0 and w>=0 then
  case regexp_replace(p_model,'-[0-9]{8}$','')
   when 'gpt-6-luna' then ((i*0.05+r*0.005+w*0.0625)*x+o*0.25*y)/1000000
   when 'gpt-6.1-terra' then ((i*0.5+r*0.025+w*0.625)*x+o*2.5*y)/1000000
   when 'gpt-6.2-sol' then ((i+r*0.05+w*1.25)*x+o*5*y)/1000000
   when 'gpt-6.3-astra' then ((i*4+r*0.2+w*5)*x+o*20*y)/1000000
   when 'claude-haiku-5-5' then (i*0.05+o*0.25+r*0.005+w*0.0625)*(case when i+r+w>100000 then 5 else 1 end)/1000000
   when 'claude-sonnet-5-5' then (i+o*5+r*0.05+w*1.25)/1000000
   when 'claude-sonnet-5' then (i+o*5+r*0.1+w*1.25)/1000000
   when 'claude-opus-5-5' then (i*2+o*10+r*0.1+w*2.5)/1000000
   when 'claude-opus-5' then (i*2.5+o*12.5+r*0.25+w*3.125)/1000000
   when 'claude-sonnet-4-6' then (i*1.5+o*7.5+r*0.15+w*1.875)/1000000
   when 'claude-haiku-4-5' then (i*0.5+o*2.5+r*0.05+w*0.625)/1000000 end end
 from (select (p_usage->>'inputTokens')::numeric i,(p_usage->>'outputTokens')::numeric o,
  (p_usage->>'cacheReadTokens')::numeric r,(p_usage->>'cacheWriteTokens')::numeric w) t
 cross join lateral (select case when i+r+w>272000 then 2 else 1 end x, case when i+r+w>272000 then 1.5 else 1 end y) m;
$$;

create or replace function public.pdf_batch_record_usage(p_job uuid,p_token uuid,p_batch uuid,p_environment text)
returns void language plpgsql security invoker set search_path='' as $$
declare batch public.book_pdf_batch; item jsonb; delivery jsonb; doc uuid; price numeric; stamp timestamptz; vendor text; billed_model text;
begin
 select case when kind='bank_book' then target_id end into doc from public.pdf_import_job
  where id=p_job and status='running' and lease_token=p_token and lease_expires_at>now() for update;
 if not found then raise exception 'worker lease lost'; end if;
 if p_environment not in ('production','development','test') then raise exception 'invalid environment'; end if;
 select * into batch from public.book_pdf_batch where id=p_batch and job_id=p_job and state in ('ended','rejected');
 if not found then raise exception 'batch not settled'; end if;
 if doc is not null then
  insert into public.book_pdf_cost_control(document_id) values(doc) on conflict do nothing;
  perform 1 from public.book_pdf_cost_control where document_id=doc for update;
 end if;
 for item in select value from jsonb_array_elements(batch.requests) loop
  select value->'result',created_at into delivery,stamp from public.pdf_import_checkpoint where job_id=p_job and call_key='batch-result:'||(item->>'key')
   and value->'result'->'execution'->>'batchId'=batch.provider_id;
  if delivery is not null then
   vendor=case when delivery->'execution'->>'provider'='openai' then 'openai' else 'claude' end;
   billed_model=case when vendor='openai' then item->>'model' else delivery->'execution'->>'responseModel' end;
   price=public.pdf_batch_token_cost(billed_model,delivery->'usage');
   insert into public.cost_usage_event(occurred_at,provider,environment,feature,model,request_id,service_tier,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens)
    values(stamp,vendor,p_environment,item->>'task',billed_model,
     'pdf-batch:'||p_batch::text||':'||(item->>'key'),'batch',
     (delivery->'usage'->>'inputTokens')::bigint,(delivery->'usage'->>'outputTokens')::bigint,
     (delivery->'usage'->>'cacheReadTokens')::bigint,(delivery->'usage'->>'cacheWriteTokens')::bigint)
    on conflict(provider,environment,request_id) do nothing;
  elsif batch.state='rejected' or (batch.outcomes ? (item->>'key') and batch.outcomes->>(item->>'key')<>'succeeded') then price=0;
  else raise exception 'missing billed result'; end if;
  insert into public.pdf_batch_request_cost(batch_id,call_key,document_id,unit_key,reserved_usd,actual_usd,settled)
   values(p_batch,item->>'key',doc,item->>'unitKey',coalesce(price,0),price,true)
   on conflict(batch_id,call_key) do update set actual_usd=excluded.actual_usd,settled=true;
  if doc is not null and (price is null or exists(select 1 from public.pdf_batch_request_cost where batch_id=p_batch and call_key=item->>'key' and actual_usd>reserved_usd)) then
   update public.book_pdf_cost_control set stop_reason=coalesce(stop_reason,case when price is null then 'unknown_usage_cost' else 'reservation_overrun' end) where document_id=doc;
  end if;
 end loop;
end $$;

create or replace function public.pdf_batch_backfill_usage(p_environment text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_environment not in ('production','development','test') then raise exception 'invalid environment'; end if;
insert into public.cost_usage_event(occurred_at,provider,environment,feature,model,request_id,service_tier,input_tokens,output_tokens,cache_read_tokens,cache_write_tokens)
 select c.created_at,case when c.value#>>'{result,execution,provider}'='openai' then 'openai' else 'claude' end,p_environment,
 r->>'task',case when c.value#>>'{result,execution,provider}'='openai' then r->>'model' else c.value#>>'{result,execution,responseModel}' end,'pdf-batch:'||b.id::text||':'||(r->>'key'),'batch',
 (c.value->'result'->'usage'->>'inputTokens')::bigint,(c.value->'result'->'usage'->>'outputTokens')::bigint,
 (c.value->'result'->'usage'->>'cacheReadTokens')::bigint,(c.value->'result'->'usage'->>'cacheWriteTokens')::bigint
 from public.book_pdf_batch b cross join lateral jsonb_array_elements(b.requests) r
 join public.pdf_import_checkpoint c on c.job_id=b.job_id and c.call_key='batch-result:'||(r->>'key') where c.value ? 'result' and c.value->'result'->'execution'->>'batchId'=b.provider_id
 on conflict(provider,environment,request_id) do nothing;
end $$;

create or replace function public.cost_usage_summary(p_start timestamptz,p_end timestamptz,p_environment text)
returns table(provider text,feature text,model text,calls bigint,units numeric,input_tokens numeric,output_tokens numeric,cache_read_tokens numeric,cache_write_tokens numeric,service_tier text,estimated_usd numeric)
language sql stable security invoker set search_path='' as $$
 select e.provider,e.feature,e.model,count(*),sum(e.units),sum(e.input_tokens),sum(e.output_tokens),sum(e.cache_read_tokens),sum(e.cache_write_tokens),e.service_tier,
  case when e.provider='openai' or e.provider='claude' and regexp_replace(e.model,'-[0-9]{8}$','')='claude-haiku-5-5' then
   sum(public.pdf_batch_token_cost(e.model,jsonb_build_object('inputTokens',e.input_tokens,'outputTokens',e.output_tokens,
    'cacheReadTokens',e.cache_read_tokens,'cacheWriteTokens',e.cache_write_tokens))*(case when e.service_tier='batch' then 1 else 2 end)) end
 from public.cost_usage_event e where e.occurred_at>=p_start and e.occurred_at<p_end and e.environment=p_environment
 group by e.provider,e.feature,e.model,e.service_tier;
$$;

-- CREATE OR REPLACE preserves existing service_role-only grants.
commit;
