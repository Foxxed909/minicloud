-- Run after making the bucket private and setting its file limit in Storage.
begin;
do $$
begin
  if not exists (
    select 1 from storage.buckets where id = 'minicloud'
      and public is false and file_size_limit between 1 and 52428800
  ) then
    raise exception 'Create or configure private minicloud with a maximum of 50 MiB first';
  end if;
end $$;

-- Restrictive policies also constrain any existing permissive grants.
-- Leave unrelated buckets and policies intact.
drop policy if exists minicloud_boundary on storage.objects;
create policy minicloud_boundary on storage.objects as restrictive for all
using (
  bucket_id <> 'minicloud' or (
    (select auth.uid())::text = owner_id
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name like '%/_%'
    and (select auth.jwt()->>'is_anonymous') = 'false'
  )
)
with check (
  bucket_id <> 'minicloud' or (
    (select auth.uid())::text = owner_id
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name like '%/_%'
    and (select auth.jwt()->>'is_anonymous') = 'false'
  )
);

drop policy if exists minicloud_immutable on storage.objects;
create policy minicloud_immutable on storage.objects as restrictive for update
using (bucket_id <> 'minicloud') with check (bucket_id <> 'minicloud');

drop policy if exists minicloud_read on storage.objects;
create policy minicloud_read on storage.objects for select to authenticated
using (bucket_id = 'minicloud');
drop policy if exists minicloud_upload on storage.objects;
create policy minicloud_upload on storage.objects for insert to authenticated
with check (bucket_id = 'minicloud');
drop policy if exists minicloud_delete on storage.objects;
create policy minicloud_delete on storage.objects for delete to authenticated
using (bucket_id = 'minicloud');
commit;
