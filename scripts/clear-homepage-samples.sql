-- One-time data cleanup AFTER deploying the empty-board reader to the public website.
-- Match both inspected snapshots exactly. Leave media, history, posts and Q&A alone.
do $cleanup$
declare
  next_revision uuid := gen_random_uuid();
  affected integer;
begin
  update public.homepage_document
     set body = jsonb_set(body, '{blocks}', '[]'::jsonb),
         revision = next_revision, updated_at = now()
   where revision = '77e1dc35-9c16-4cf8-849a-d2a398d528d3'
     and md5(body::text) = case kind
       when 'draft' then '86a121cc4bd5093d1ac3c8df00f7081c'
       when 'public' then '094a0e057856021abd62647ce870f483'
     end;
  get diagnostics affected = row_count;
  if affected <> 2 then
    raise exception 'Homepage snapshots changed. Review both documents before cleanup.';
  end if;
end
$cleanup$;
