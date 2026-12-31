-- Expand first. Keep the previous RPCs available until web and both workers have switched.
-- Only the server role reads the PDF projections. RLS on the underlying relations still applies.
create view public.book_bundle_progress with (security_invoker=true) as
select b.id,b.teacher_id,b.state,b.created_at,b.limit_usd,b.stop_reason,
  (select jsonb_agg(jsonb_build_object(
    'document_id',d.id,'title',d.title,'phase',x.phase,'reason',x.reason,
    'job_id',j.id,'job_status',j.status,'document_status',d.status,'error',j.error,
    'unit_count',jsonb_array_length(d.manifest->'units'),'question_count',d.manifest->'question_count',
    'done_units',(select count(*) from public.book_pdf_unit u where u.document_id=d.id
      and u.verification->>'status'='passed' and u.enrichment->>'status'='complete'
      and u.verified_version=u.version),
    'limit_usd',c.limit_usd,'spent_usd',coalesce(c.prior_usd,0)+cost.spent,
    'reserved_usd',cost.reserved) order by x.position)
   from public.book_pdf_bundle_file x
   join public.book_pdf_document d on d.id=x.document_id
   left join public.pdf_import_job j on j.id=x.job_id
   left join public.book_pdf_cost_control c on c.document_id=d.id
   cross join lateral (
     select coalesce(sum(actual_usd) filter(where settled),0) spent,
       coalesce(sum(reserved_usd) filter(where not settled),0) reserved
     from public.pdf_batch_request_cost where document_id=d.id
   ) cost where x.bundle_id=b.id) files
from public.book_pdf_bundle b;

-- One snapshot for the review and hash. Never check approval across two separate HTTP reads.
create view public.book_pilot_snapshot with (security_invoker=true) as
select f.document_id,d.teacher_id,f.phase,f.pilot_review,
  public.book_pdf_pilot_hash(f.document_id) as snapshot_current,
  f.pilot_approved_hash is not null as approved
from public.book_pdf_bundle_file f join public.book_pdf_document d on d.id=f.document_id;

revoke all on public.book_bundle_progress,public.book_pilot_snapshot from public,anon,authenticated,service_role,edunote_app;
grant select on public.book_bundle_progress,public.book_pilot_snapshot to service_role;

-- A non-API view grants no access to the question body, photos, answers or base table.
-- The app supplies the target and verified owner/editor scope for one statement.
create schema edunote_moderation;
revoke all on schema edunote_moderation from public,anon,authenticated,service_role;
grant usage on schema edunote_moderation to edunote_app;
create view edunote_moderation.question_state with (security_barrier=true) as
select id,owner_key,deleted_at,expires_at,requested_public,published from public.homepage_question
where (deleted_at is not null or expires_at>now());
revoke all on edunote_moderation.question_state from public,anon,authenticated,service_role,edunote_app;
grant select(id,owner_key,deleted_at,expires_at),
  update(requested_public,published,deleted_at) on edunote_moderation.question_state to edunote_app;
notify pgrst, 'reload schema';
