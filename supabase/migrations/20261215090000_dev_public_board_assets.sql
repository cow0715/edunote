-- edunote-dev only. Production has no dev_copy_deny_anon and must not
-- install this exception. Requires 20261214210000_homepage_post_audience.
-- Preserve the dev-copy blanket ban on writes, even when other policies
-- grant access. Only public homepage references are eligible for SELECT.
begin;
do $dev$
begin
  if not exists (
    select from pg_policies where schemaname='storage' and tablename='objects'
      and policyname='dev_copy_deny_anon'
  ) then return; end if;

  if not exists (
    select from pg_policies where schemaname='storage' and tablename='objects'
      and policyname='dev_copy_deny_anon' and permissive='RESTRICTIVE'
      and roles=array['anon']::name[] and cmd='ALL' and with_check='false'
      and (qual='false' or (qual like '%homepage_asset_visible(%'
        and qual like '%homepage-images%' and qual like '%homepage-files%'))
  ) then raise exception 'unexpected dev_copy_deny_anon policy'; end if;

  drop policy if exists dev_copy_board_block_update on storage.objects;
  create policy dev_copy_board_block_update on storage.objects
    as restrictive for update to anon using (false) with check (false);
  drop policy if exists dev_copy_board_block_delete on storage.objects;
  create policy dev_copy_board_block_delete on storage.objects
    as restrictive for delete to anon using (false);
  -- FOR ALL + WITH CHECK (false) still blocks every INSERT. No object can
  -- become public solely because a different bucket has a permissive policy.
  alter policy dev_copy_deny_anon on storage.objects to anon
    using (bucket_id in ('homepage-files','homepage-images')
      and (select auth.uid()) is null
      and homepage_private.homepage_asset_visible(bucket_id, name))
    with check (false);
end $dev$;
commit;
