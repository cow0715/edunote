-- Immutable WebP files. A draft or a hidden block never grants read access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('homepage-images', 'homepage-images', false, 2097152, array['image/webp'])
on conflict (id) do nothing;

drop policy if exists homepage_storage_upload on storage.objects;
create policy homepage_storage_upload on storage.objects for insert to authenticated
with check (
  bucket_id = 'homepage-images'
  and name ~ '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}[.]webp$'
  and exists (select 1 from public.homepage_editor where auth_id = (select auth.uid()))
);

drop policy if exists homepage_storage_editor on storage.objects;
create policy homepage_storage_editor on storage.objects for select to authenticated
using (
  bucket_id = 'homepage-images'
  and exists (select 1 from public.homepage_editor where auth_id = (select auth.uid()))
);

drop policy if exists homepage_storage_published on storage.objects;
create policy homepage_storage_published on storage.objects for select to anon, authenticated
using (
  bucket_id = 'homepage-images'
  and exists (
    select 1 from public.homepage_document d
    where d.kind = 'public' and (d.body -> 'blocks') @>
      jsonb_build_array(jsonb_build_object('image', storage.objects.name, 'visible', true))
  )
);
