-- Apply together with the audience-aware editor. Old tabs must reload.
-- The public document stays the sole public file allowlist. A draft never grants access.
begin;

create table if not exists public.homepage_course_post (
  teacher_id uuid not null references public.teacher(id) on delete cascade,
  id text not null,
  body jsonb not null check (jsonb_typeof(body) = 'object' and not (body ? 'audience')),
  scope text not null check (scope in ('all', 'classes')),
  class_ids uuid[] not null,
  parents boolean not null,
  primary key (teacher_id, id),
  check ((scope = 'all' and cardinality(class_ids) = 0)
      or (scope = 'classes' and cardinality(class_ids) > 0))
);
alter table public.homepage_course_post enable row level security;
revoke all on public.homepage_course_post from public, anon, authenticated, service_role;
-- Even an accidental read grant must not let a browser read the server snapshot.
drop policy if exists homepage_course_post_clients on public.homepage_course_post;
create policy homepage_course_post_clients on public.homepage_course_post
  as restrictive for all to anon, authenticated using (false) with check (false);
-- Share rechecks current enrollment, teacher, class and guardian on each read and file request.
grant select on public.homepage_course_post to service_role;
grant select (id, data) on public.homepage_media to service_role;

-- No caller-supplied snapshot can bypass the RPC through the old invoker or direct writes.
drop function if exists public.save_homepage(uuid, jsonb, jsonb, boolean);
revoke insert, update, delete, truncate on public.homepage_document from public, anon, authenticated;
drop policy if exists homepage_write on public.homepage_document;
drop policy if exists homepage_draft_owner on public.homepage_document;
create policy homepage_draft_owner on public.homepage_document for select to authenticated
using (kind = 'draft' and exists (
  select 1 from public.homepage_editor e where e.auth_id = (select auth.uid())
));

-- Keep privileged functions out of the Data API. The public RPC is an invoker
-- with just one fixed call. The private writer independently checks the editor.
create schema if not exists homepage_private;
revoke all on schema homepage_private from public, anon, authenticated, service_role;
grant usage on schema homepage_private to authenticated;

create or replace function homepage_private.save_homepage_with_audience(
  expected uuid, draft jsonb, published jsonb, publish boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  next_version uuid := gen_random_uuid();
  item jsonb;
  audience jsonb;
  selected uuid[];
  matched integer;
  post jsonb;
  photos jsonb;
  web_blocks jsonb;
  shared_asset boolean;
begin
  select t.id into owner_id
    from public.teacher t join public.homepage_editor e on e.auth_id = t.auth_id
    where t.auth_id = (select auth.uid()) and t.approval_status = 'approved'
    for share of t, e;
  if owner_id is null then raise insufficient_privilege; end if;

  perform pg_advisory_xact_lock(7126102937);
  if expected is distinct from (select revision from public.homepage_document where kind = 'draft') then
    raise exception 'homepage_conflict';
  end if;
  if publish is null or jsonb_typeof(draft->'blocks') is distinct from 'array'
     or octet_length(draft::text) > 200000
     or draft - array['brand','channel','phones','blocks'] <> '{}'::jsonb
     or exists (select from jsonb_each(draft - 'blocks') where jsonb_typeof(value) <> 'string') then
    raise exception 'homepage_invalid_document';
  end if;

  -- Stored documents are flattened. A photo must refer to exactly one real gallery
  -- and cannot opt out of its parent's visibility or introduce a second audience.
  if exists (
    with items as (select value b from jsonb_array_elements(draft->'blocks'))
    select from items where jsonb_typeof(b) <> 'object'
      or jsonb_typeof(b->'id') is distinct from 'string' or btrim(b->>'id') = ''
      or jsonb_typeof(b->'visible') is distinct from 'boolean'
      or (b ? 'image' and jsonb_typeof(b->'image') <> 'string')
      or (b ? 'photos' and b->'photos' <> '[]'::jsonb)
      or (b ? 'group' and (
        b ?| array['audience','fields','section','kind']
        or jsonb_typeof(b->'group') <> 'string'
        or not exists (select from items p where p.b->>'id' = items.b->>'group'
          and not (p.b ? 'group') and p.b->>'kind' in ('grid2','grid3','slides')
          and p.b->'visible' = items.b->'visible')
      ))
    union all select from items group by b->>'id' having count(*) > 1
  ) then raise exception 'homepage_invalid_document'; end if;

  if publish then
    delete from public.homepage_course_post where teacher_id = owner_id;
  end if;
  -- No audience key means a legacy homepage-only post. Null or malformed is never legacy.
  for item in select b from jsonb_array_elements(draft->'blocks') b where b ? 'audience' loop
    audience := item->'audience';
    if not (coalesce(item->>'section','') in ('notice','resource')
            or (item->>'id' = 'news' and not (item ? 'section')))
       or jsonb_typeof(audience) is distinct from 'object'
       or audience - array['web','course','classIds','parents'] <> '{}'::jsonb
       or jsonb_typeof(audience->'web') is distinct from 'boolean'
       or jsonb_typeof(audience->'parents') is distinct from 'boolean'
       or coalesce(audience->>'course','') not in ('off','all','classes')
       or jsonb_typeof(audience->'classIds') is distinct from 'array'
       or (audience->>'course' <> 'classes' and audience->'classIds' <> '[]'::jsonb)
       or (audience->>'course' = 'off' and audience->>'parents' = 'true') then
      raise exception 'homepage_invalid_audience';
    end if;
    if exists (select from jsonb_array_elements(audience->'classIds') c
      where jsonb_typeof(c) <> 'string' or c #>> '{}' !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$') then
      raise exception 'homepage_invalid_classes';
    end if;
    selected := array(select x::uuid from jsonb_array_elements_text(audience->'classIds') x);
    if cardinality(selected) <> (select count(distinct id) from unnest(selected) id) then
      raise exception 'homepage_invalid_classes';
    end if;
    -- A draft may be incomplete. An archived class must not prevent hiding an old post.
    if not publish or item->>'visible' = 'false' then continue; end if;
    if audience->>'course' = 'off' then
      if audience->>'web' <> 'true' then raise exception 'homepage_invalid_audience'; end if;
      continue;
    end if;
    if audience->>'course' = 'classes' then
      if cardinality(selected) = 0 then raise exception 'homepage_invalid_audience'; end if;
      perform 1 from public.class c where c.id = any(selected)
        and c.teacher_id = owner_id and c.archived_at is null for share;
      get diagnostics matched = row_count;
      if matched <> cardinality(selected) then raise exception 'homepage_invalid_classes'; end if;
    end if;

    post := item - 'audience';
    if not (post ? 'section') then post := post || '{"section":"notice"}'::jsonb; end if;
    if post->>'kind' in ('grid2','grid3','slides') then
      select jsonb_agg(jsonb_build_object('image', b->'image', 'alt', b->'alt') order by ord)
        into photos from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
        where b->>'group' = post->>'id';
      post := post || jsonb_build_object('photos', coalesce(photos, '[]'::jsonb));
    end if;
    insert into public.homepage_course_post (teacher_id, id, body, scope, class_ids, parents)
      values (owner_id, post->>'id', post, audience->>'course', selected, (audience->>'parents')::boolean);
  end loop;

  insert into public.homepage_document(kind,revision,body) values ('draft',next_version,draft)
    on conflict (kind) do update set body=excluded.body, revision=excluded.revision, updated_at=now();
  if publish then
    -- Match ready()/toPublic()/flatten(), preserving order. Never merge arbitrary
    -- caller data into a public block. Files and gallery children follow their parent.
    with items as (
      select b, ord from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
    ), web as (
      select b->>'id' id from items
      where not (b ? 'group') and b->>'visible' = 'true'
        and coalesce(b #>> '{audience,web}', 'true') = 'true'
        and case when b->>'section' = 'review' then b #>> '{fields,approved}' = 'yes'
          else coalesce(b #>> '{fields,academy}', '') = '' or exists (
            select from items a where a.b->>'section' = 'academy' and a.b->>'visible' = 'true'
              and a.b->>'id' = items.b #>> '{fields,academy}'
          ) end
        and (b->>'kind' in ('line','space') or b->>'title' ~ '[^[:space:]]'
          or b->>'text' ~ '[^[:space:]]' or b->>'image' <> '' or b->>'link' <> ''
          or exists (select from items photo where photo.b->>'group' = items.b->>'id'))
    ), classified as (
      select b, ord, (web.id is not null) on_web
        from items left join web on web.id = coalesce(b->>'group',b->>'id')
    ), assets as (
      select on_web, b->>'image' asset from classified where b->>'image' not in ('','syntax','collection')
      union all
      select on_web, b #>> '{fields,file}' from classified where b #>> '{fields,file}' <> ''
    )
    select coalesce(jsonb_agg(b - 'audience' order by ord) filter (where on_web), '[]'::jsonb),
      exists (select from assets group by asset having bool_or(on_web) and not bool_and(on_web))
      into web_blocks, shared_asset from classified;
    if shared_asset then raise exception 'homepage_shared_asset'; end if;
    if published is distinct from jsonb_set(draft, '{blocks}', web_blocks)
      or published @? '$.**.audience' or published @? '$.**.classIds' then
      raise exception 'homepage_invalid_publication';
    end if;
    insert into public.homepage_document(kind,revision,body) values ('public',next_version,published)
      on conflict (kind) do update set body=excluded.body, revision=excluded.revision, updated_at=now();
  end if;
  return next_version;
end;
$$;
revoke all on function homepage_private.save_homepage_with_audience(uuid,jsonb,jsonb,boolean) from public, anon, service_role;
grant execute on function homepage_private.save_homepage_with_audience(uuid,jsonb,jsonb,boolean) to authenticated;

create or replace function public.save_homepage_with_audience(
  expected uuid, draft jsonb, published jsonb, publish boolean
) returns uuid language sql security invoker set search_path = '' as $$
  select homepage_private.save_homepage_with_audience($1,$2,$3,$4);
$$;
revoke all on function public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean) from public, anon, service_role;
grant execute on function public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean) to authenticated;

-- Other Storage policies are additive. Limit reads even if an unrelated bucket gets
-- a permissive policy. This predicate never reads a draft or private course snapshot.
update storage.buckets set public = false where id in ('homepage-files','homepage-images') and public;

create or replace function homepage_private.homepage_asset_visible(bucket text, object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select bucket in ('homepage-files','homepage-images') and (
    exists (select from public.homepage_editor e join public.teacher t on t.auth_id = e.auth_id
      where e.auth_id = (select auth.uid()) and t.approval_status = 'approved')
    or exists (
      select from public.homepage_document d, lateral jsonb_array_elements(d.body->'blocks') b
      where d.kind = 'public' and b->'visible' = 'true'::jsonb
        and ((bucket = 'homepage-images' and b->>'image' = object_name)
          or (bucket = 'homepage-files' and b #>> '{fields,file}' = object_name
            and (b->>'section' in ('notice','resource')
              or (b->>'id' = 'news' and not (b ? 'section')))))
    )
  );
$$;
revoke all on function homepage_private.homepage_asset_visible(text,text) from public, service_role;
grant execute on function homepage_private.homepage_asset_visible(text,text) to anon, authenticated;
drop policy if exists homepage_files_live on storage.objects;
create policy homepage_files_live on storage.objects for select to anon, authenticated
using (bucket_id = 'homepage-files' and homepage_private.homepage_asset_visible(bucket_id, name));
drop policy if exists homepage_asset_boundary on storage.objects;
create policy homepage_asset_boundary on storage.objects as restrictive for select to anon, authenticated
using (bucket_id not in ('homepage-files','homepage-images') or homepage_private.homepage_asset_visible(bucket_id, name));

commit;
