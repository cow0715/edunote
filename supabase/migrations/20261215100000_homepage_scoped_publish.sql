-- Replace the blanket publisher together with the new editor. A stale browser
-- must reload before it can write, otherwise it might expose a pending post.
begin;

drop function if exists public.save_homepage_with_audience(uuid,jsonb,jsonb,boolean);
revoke all on function homepage_private.save_homepage_with_audience(uuid,jsonb,jsonb,boolean)
  from public, anon, authenticated, service_role;

create or replace function homepage_private.board_item(b jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select not (b ? 'group') and (coalesce(b->>'section','') in ('notice','resource')
    or (b->>'id' = 'news' and not (b ? 'section')));
$$;
revoke all on function homepage_private.board_item(jsonb) from public, anon, authenticated, service_role;

-- Publishing a post must not displace any of the five restorable site versions.
create or replace function homepage_private.site_content(doc jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  with items as (
    select b, ord from jsonb_array_elements(doc->'blocks') with ordinality t(b,ord)
  )
  select jsonb_set(doc, '{blocks}', coalesce(jsonb_agg(b order by ord), '[]'::jsonb))
  from items where coalesce(b->>'group', b->>'id') not in (
    select p.b->>'id' from items p where homepage_private.board_item(p.b)
  );
$$;
revoke all on function homepage_private.site_content(jsonb) from public, anon, authenticated, service_role;

create or replace function public.archive_homepage_publication()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if homepage_private.site_content(old.body) is distinct from homepage_private.site_content(new.body) then
    insert into public.homepage_history (published_at, body) values (old.updated_at, old.body);
    delete from public.homepage_history where id in (
      select id from public.homepage_history order by id desc offset 5
    );
  end if;
  return new;
end;
$$;
revoke all on function public.archive_homepage_publication() from public, anon, authenticated, service_role;

-- Only the approved editor can see the union of website + their own course posts.
-- Decode the legacy 'news' item as a notice and rehydrate web gallery photos.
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
  ), course as (
    select * from public.homepage_course_post where teacher_id = owner_id
  )
  select coalesce(jsonb_agg(coalesce(w.body,c.body) || jsonb_build_object(
    'section', coalesce(w.body->>'section',c.body->>'section','notice'),
    'audience', jsonb_build_object('web', w.id is not null, 'course', coalesce(c.scope,'off'),
      'classIds', coalesce(c.class_ids,'{}'::uuid[]), 'parents', coalesce(c.parents,false))
  ) order by w.ord, c.id), '[]'::jsonb) into posts
  from web w full join course c on w.id = c.id;
  return posts;
end;
$$;
revoke all on function homepage_private.read_homepage_posts() from public, anon, authenticated, service_role;
grant execute on function homepage_private.read_homepage_posts() to authenticated;

create or replace function public.read_homepage_posts()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select homepage_private.read_homepage_posts();
$$;
revoke all on function public.read_homepage_posts() from public, anon, authenticated, service_role;
grant execute on function public.read_homepage_posts() to authenticated;

-- Web and draft galleries are flattened. Course snapshots keep photos inline.
create or replace function homepage_private.item_assets(b jsonb)
returns setof text language sql immutable set search_path = '' as $$
  select b->>'image' where b->>'image' not in ('','syntax','collection')
  union all select b #>> '{fields,file}' where b #>> '{fields,file}' <> ''
  union all select p->>'image' from jsonb_array_elements(b->'photos') p
    where p->>'image' not in ('','syntax','collection');
$$;
revoke all on function homepage_private.item_assets(jsonb) from public, anon, authenticated, service_role;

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
  if post_id is null then
    -- A site publication must match exactly the non-board projection.
    -- Carry live notices and resources forward from the public snapshot,
    -- even if a newer edit of the same post exists in the private draft.
    with items as (
      select b, ord from jsonb_array_elements(draft->'blocks') with ordinality t(b,ord)
    ), web as (
      select b->>'id' id from items
      where not (b ? 'group') and not homepage_private.board_item(b) and b->>'visible' = 'true'
        and case when b->>'section' = 'review' then b #>> '{fields,approved}' = 'yes'
          else coalesce(b #>> '{fields,academy}', '') = '' or exists (
            select from items a where a.b->>'section' = 'academy' and a.b->>'visible' = 'true'
              and a.b->>'id' = items.b #>> '{fields,academy}'
          ) end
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
    if (item is not null and not homepage_private.board_item(item)) or exists (
      select from jsonb_array_elements(current_web->'blocks') b
      where b->>'id' = post_id and not homepage_private.board_item(b)
    ) then raise exception 'homepage_invalid_publication'; end if;

    delete from public.homepage_course_post where teacher_id = owner_id and id = post_id;
    select coalesce(jsonb_agg(b order by ord), '[]'::jsonb) into website
      from jsonb_array_elements(current_web->'blocks') with ordinality t(b,ord)
      where coalesce(b->>'group', b->>'id') <> post_id;
    if item->>'visible' = 'true' then
      if item->>'pending' = 'true' or coalesce(item->>'title','') !~ '[^[:space:]]' then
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

create or replace function public.save_homepage_scoped(
  expected uuid, draft jsonb, published jsonb, publish boolean, post_id text
) returns uuid language sql security invoker set search_path = '' as $$
  select homepage_private.save_homepage_scoped($1,$2,$3,$4,$5);
$$;
revoke all on function public.save_homepage_scoped(uuid,jsonb,jsonb,boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function public.save_homepage_scoped(uuid,jsonb,jsonb,boolean,text) to authenticated;

commit;
