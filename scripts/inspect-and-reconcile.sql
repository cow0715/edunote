-- Operator only. Use psql -v environment=development (or production) for the
-- optional historical repair. Without the variable, only the summary is read.
select kind, count(*) from public.exam_integrity_issue group by kind order by count(*) desc;

\if :{?environment}
begin;
select set_config('edunote.repair_environment', :'environment', true);
do $repair$
declare p_environment text := current_setting('edunote.repair_environment');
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
end;
$repair$;
commit;
\endif
