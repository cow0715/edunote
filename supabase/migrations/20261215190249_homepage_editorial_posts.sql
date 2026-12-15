-- Apply after homepage_scoped_publish. Reuse the existing RPC signatures, tables
-- and policies. No draft, live post, student record or history is rewritten here.
begin;

-- Import the old homepage builder's question blocks without reclassifying
-- titled profile, schedule or notice entries as FAQs.
create or replace function homepage_private.post_section(b jsonb)
returns text language sql immutable set search_path = '' as $$
  select case
    when b ? 'group' then null
    when b->>'section' in ('notice','resource','review','faq') then b->>'section'
    when b ? 'section' then null
    when b->>'id' = 'news' then 'notice'
    when b->>'kind' = 'faq' or (not (b ? 'kind') and b->>'title' ~* '^Q[.．]') then 'faq'
  end;
$$;
revoke all on function homepage_private.post_section(jsonb) from public, anon, authenticated, service_role;

-- The same predicate drives site-only publishing, gallery ancestry and history.
create or replace function homepage_private.board_item(b jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select homepage_private.post_section(b) is not null;
$$;
revoke all on function homepage_private.board_item(jsonb) from public, anon, authenticated, service_role;

create or replace function homepage_private.read_homepage_posts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  owner_id uuid;
  posts jsonb;
begin
  select t.id into owner_id from public.teacher t join public.homepage_editor e on e.auth_id = t.auth_id
    where t.auth_id = (select auth.uid()) and t.approval_status = 'approved';
  if owner_id is null then raise insufficient_privilege; end if;

  with items as (
    select b, ord from public.homepage_document d,
      jsonb_array_elements(d.body->'blocks') with ordinality t(b,ord)
    where d.kind = 'public'
  ), web as (
    select b->>'id' id, ord, b || case when b->>'kind' in ('grid2','grid3','slides') then
      jsonb_build_object('photos', coalesce((
        select jsonb_agg(jsonb_build_object('image', p.b->'image', 'alt', p.b->'alt') order by p.ord)
        from items p where p.b->>'group' = i.b->>'id'
      ), '[]'::jsonb)) else '{}'::jsonb end as body
    from items i where homepage_private.board_item(b)
      and (b->>'section' is distinct from 'review' or b #>> '{fields,approved}' = 'yes')
  ), course as (
    select * from public.homepage_course_post where teacher_id = owner_id
      and homepage_private.post_section(body) in ('notice','resource')
  )
  select coalesce(jsonb_agg(case when homepage_private.post_section(w.body) in ('review','faq') then
    (w.body - 'audience') || jsonb_build_object('section', homepage_private.post_section(w.body))
  else coalesce(w.body,c.body) || jsonb_build_object(
    'section', coalesce(w.body->>'section',c.body->>'section','notice'),
    'audience', jsonb_build_object('web', w.id is not null, 'course', coalesce(c.scope,'off'),
      'classIds', coalesce(c.class_ids,'{}'::uuid[]), 'parents', coalesce(c.parents,false))
  ) end order by w.ord, c.id), '[]'::jsonb) into posts
  from web w full join course c on w.id = c.id;
  return posts;
end;
$$;
revoke all on function homepage_private.read_homepage_posts() from public, anon, authenticated, service_role;
grant execute on function homepage_private.read_homepage_posts() to authenticated;

create or replace function homepage_private.save_homepage_scoped(
  expected uuid, draft jsonb, published jsonb, publish boolean, post_id text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  next_version uuid;
  owner_id uuid;
  current_web jsonb;
  next_web jsonb;
  website jsonb;
  board jsonb;
  item jsonb;
  section_key text;
  audience jsonb;
  selected uuid[];
  matched integer;
  post jsonb;
  photos jsonb;
begin
  -- The old private writer is now owner-only. Its draft path checks the
  -- approved teacher/editor, locks the revision and validates the full input
  -- (including gallery ancestry, UUIDs, duplicates and audience shape).
  -- This write and the projections below commit or roll back together.
  next_version := homepage_private.save_homepage_with_audience(expected, draft, null, false);
  if publish is null or (not publish and (post_id is not null or published is not null))
    or (post_id is not null and (btrim(post_id) = '' or published is not null)) then
    raise exception 'homepage_invalid_publication';
  end if;
  if exists (
    select from jsonb_array_elements(draft->'blocks') b
    where b ? 'pending' and (not homepage_private.board_item(b) or jsonb_typeof(b->'pending') <> 'boolean')
  ) then raise exception 'homepage_invalid_document'; end if;
  if not publish then return next_version; end if;

  select id into strict owner_id from public.teacher where auth_id = (select auth.uid()) and approval_status = 'approved';
  select body into current_web from public.homepage_document where kind = 'public';
  -- A course-only source ID cannot be silently converted to an editorial
  -- or layout item to re-expose its contents and attachments.
  if exists (
    select from public.homepage_course_post c, jsonb_array_elements(draft->'blocks') b
    where c.teacher_id = owner_id and c.id = b->>'id'
      and (post_id is null or c.id = post_id)
      and coalesce(homepage_private.post_section(b), '') not in ('notice','resource')
  ) then raise exception 'homepage_invalid_publication'; end if;
  if post_id is null then
    -- A site publication must match exactly the non-board projection.
    -- Carry all four post types forward from the public snapshot,
    -- even if a newer edit of the same post exists in the private draft.
    with items as (
      select b, ord from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
    ), web as (
      select b->>'id' id from items
      where not (b ? 'group') and not homepage_private.board_item(b) and b->>'visible' = 'true'
        and (coalesce(b #>> '{fields,academy}', '') = '' or exists (
            select from items a where a.b->>'section' = 'academy' and a.b->>'visible' = 'true'
              and a.b->>'id' = items.b #>> '{fields,academy}'
          ))
        and (b->>'kind' in ('line','space') or b->>'title' ~ '[^[:space:]]'
          or b->>'text' ~ '[^[:space:]]' or b->>'image' <> '' or b->>'link' <> ''
          or exists (select from items photo where photo.b->>'group' = items.b->>'id'))
    )
    select coalesce(jsonb_agg(b order by ord), '[]'::jsonb) into website
      from items join web on web.id = coalesce(b->>'group', b->>'id');
    if published is distinct from jsonb_set(draft, '{blocks}', website) then
      raise exception 'homepage_invalid_publication';
    end if;
    with live as (
      select b, ord from jsonb_array_elements(current_web->'blocks') with ordinality t(b,ord)
    )
    select coalesce(jsonb_agg(b order by ord), '[]'::jsonb) into board
      from live where homepage_private.board_item(b)
        or b->>'group' in (select p.b->>'id' from live p where homepage_private.board_item(p.b));
    next_web := jsonb_set(published, '{blocks}', website || board);
  else
    -- Publishing, hiding and deleting a single post affect only that ID.
    -- Never accept a caller-assembled public body on this path.
    select b into item from jsonb_array_elements(draft->'blocks') b where b->>'id' = post_id;
    section_key := homepage_private.post_section(item);
    if (item is not null and section_key is null) or exists (
      select from jsonb_array_elements(current_web->'blocks') b
      where b->>'id' = post_id and (not homepage_private.board_item(b)
        or (item is not null and homepage_private.post_section(b) <> section_key))
    ) then raise exception 'homepage_invalid_publication'; end if;

    delete from public.homepage_course_post where teacher_id = owner_id and id = post_id;
    select coalesce(jsonb_agg(b order by ord), '[]'::jsonb) into website
      from jsonb_array_elements(current_web->'blocks') with ordinality t(b,ord)
      where coalesce(b->>'group', b->>'id') <> post_id;
    if item->>'visible' = 'true' then
      if item->>'pending' = 'true' then raise exception 'homepage_invalid_publication'; end if;
      -- The draft validator already prohibits audiences on reviews and FAQs.
      -- Recheck content and approval at the actual publication boundary.
      if section_key = 'review' then
        if item #>> '{fields,approved}' is distinct from 'yes'
          or not (coalesce(item->>'title','') ~ '[^[:space:]]'
            or coalesce(item->>'text','') ~ '[^[:space:]]'
            or coalesce(item->>'image','') ~ '[^[:space:]]') then
          raise exception 'homepage_invalid_publication';
        end if;
      elsif coalesce(item->>'title','') !~ '[^[:space:]]'
        or (section_key = 'faq' and coalesce(item->>'text','') !~ '[^[:space:]]') then
        raise exception 'homepage_invalid_publication';
      end if;
      audience := coalesce(item->'audience', '{"web":true,"course":"off"}'::jsonb);
      if audience->>'web' = 'true' then
        select jsonb_agg(b - 'audience' - 'pending' order by ord) into board
          from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
          where coalesce(b->>'group', b->>'id') = post_id;
        website := website || board;
      elsif audience->>'course' = 'off' then
        raise exception 'homepage_invalid_audience';
      end if;
      if audience->>'course' <> 'off' then
        selected := array(select x::uuid from jsonb_array_elements_text(audience->'classIds') x);
        if audience->>'course' = 'classes' then
          if cardinality(selected) = 0 then raise exception 'homepage_invalid_audience'; end if;
          perform 1 from public.class c where c.id = any(selected)
            and c.teacher_id = owner_id and c.archived_at is null for share;
          get diagnostics matched = row_count;
          if matched <> cardinality(selected) then raise exception 'homepage_invalid_classes'; end if;
        end if;
        post := item - 'audience' - 'pending';
        if not (post ? 'section') then post := post || '{"section":"notice"}'::jsonb; end if;
        if post->>'kind' in ('grid2','grid3','slides') then
          select jsonb_agg(jsonb_build_object('image', b->'image', 'alt', b->'alt') order by ord)
            into photos from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
            where b->>'group' = post_id;
          post := post || jsonb_build_object('photos', coalesce(photos, '[]'::jsonb));
        end if;
        if post @? '$.**.audience' or post @? '$.**.classIds' or post @? '$.**.pending' then
          raise exception 'homepage_invalid_publication';
        end if;
        insert into public.homepage_course_post (teacher_id, id, body, scope, class_ids, parents)
          values (owner_id, post_id, post, audience->>'course', selected, (audience->>'parents')::boolean);
      end if;
    end if;
    if current_web is null and website = '[]'::jsonb then return next_version; end if;
    -- The first public notice must not release draft contact details.
    next_web := jsonb_set(coalesce(current_web,
      '{"brand":"추지혜 영어","phones":"","channel":"","blocks":[]}'::jsonb), '{blocks}', website);
  end if;

  if next_web @? '$.**.audience' or next_web @? '$.**.classIds' or next_web @? '$.**.pending'
      or exists (select from jsonb_array_elements(next_web->'blocks') b group by b->>'id' having count(*) > 1) then
    raise exception 'homepage_invalid_publication';
  end if;
  -- Compare against actual live course rows as well as draft-only references.
  -- The same post can intentionally appear on both surfaces. A private post
  -- cannot make its file public by reusing it in a different published entry.
  if exists (
    -- Ignore collisions wholly outside this operation: e.g. a temporary
    -- copy of an existing file must not block an unrelated urgent notice.
    with scope_ids as (
      select post_id id where post_id is not null
      union all
      select b->>'id' from jsonb_array_elements(draft->'blocks') b
        where post_id is null and not (b ? 'group') and not homepage_private.board_item(b)
    ), web_assets as (
      select coalesce(b->>'group',b->>'id') id, asset
      from jsonb_array_elements(next_web->'blocks') b, homepage_private.item_assets(b) asset
    ), refs as (
      select coalesce(b->>'group',b->>'id') id, asset
      from jsonb_array_elements(draft->'blocks') b, homepage_private.item_assets(b) asset
      union all
      select c.id, asset from public.homepage_course_post c, homepage_private.item_assets(c.body) asset
      where c.teacher_id = owner_id
    )
    select from refs r join web_assets shared using(asset)
      where (r.id in (select id from scope_ids) or shared.id in (select id from scope_ids))
      and not exists (select from web_assets w where w.asset = r.asset and w.id = r.id)
  ) then raise exception 'homepage_shared_asset'; end if;
  if post_id is null or current_web is distinct from next_web then
    insert into public.homepage_document(kind, revision, body) values ('public', next_version, next_web)
      on conflict (kind) do update set body = excluded.body, revision = excluded.revision, updated_at = now();
  end if;
  return next_version;
end;
$$;
revoke all on function homepage_private.save_homepage_scoped(uuid,jsonb,jsonb,boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function homepage_private.save_homepage_scoped(uuid,jsonb,jsonb,boolean,text) to authenticated;

commit;
