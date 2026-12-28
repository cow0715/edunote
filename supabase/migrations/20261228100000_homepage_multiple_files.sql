create or replace function homepage_private.item_assets(b jsonb)
returns setof text language sql immutable set search_path = '' as $$
  select b->>'image' where b->>'image' not in ('','syntax','collection')
  union all select b #>> '{fields,file}' where b #>> '{fields,file}' <> ''
  union all select f->>'file' from jsonb_array_elements(b->'extraFiles') f where f->>'file' <> ''
  union all select p->>'image' from jsonb_array_elements(b->'photos') p
    where p->>'image' not in ('','syntax','collection');
$$;
revoke all on function homepage_private.item_assets(jsonb) from public, anon, authenticated, service_role;
create or replace function homepage_private.homepage_asset_visible(bucket text, object_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select bucket in ('homepage-files','homepage-images') and (
    exists (select from public.homepage_editor e join public.teacher t on t.auth_id = e.auth_id
      where e.auth_id = (select auth.uid()) and t.approval_status = 'approved')
    or exists (
      select from public.homepage_document d, lateral jsonb_array_elements(d.body->'blocks') b
      where d.kind = 'public' and b->'visible' = 'true'::jsonb
        and ((bucket = 'homepage-images' and b->>'image' = object_name)
          or (bucket = 'homepage-files' and (b #>> '{fields,file}' = object_name
            or exists (select from jsonb_array_elements(b->'extraFiles') f where f->>'file' = object_name))
            and (b->>'section' in ('notice','resource')
              or (b->>'id' = 'news' and not (b ? 'section')))))
    )
  );
$$;
revoke all on function homepage_private.homepage_asset_visible(text,text) from public, service_role;
grant execute on function homepage_private.homepage_asset_visible(text,text) to anon, authenticated;
