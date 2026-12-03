-- Esvyra storage: buckets and access rules for uploads.
-- Every object lives under a folder named after its owner's user id:
--   profile-media/<user id>/avatar-<time>.webp
--   attachments/<user id>/<time>-<name>.mp4
-- Run once in the Supabase SQL editor (already applied to Esvyra_Database).

-- Avatars and banners: public so <img> tags work without signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-media', 'profile-media', true, 8388608,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Attachments: private, read through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 52428800,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif',
              'video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Owners manage only their own folder. Public reads of profile-media need no
-- SELECT policy; the one below lets owners list and replace their files.
drop policy if exists "esvyra media: owner reads" on storage.objects;
create policy "esvyra media: owner reads" on storage.objects
  for select to authenticated
  using (bucket_id in ('profile-media', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "esvyra media: owner uploads" on storage.objects;
create policy "esvyra media: owner uploads" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('profile-media', 'attachments')
              and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "esvyra media: owner updates" on storage.objects;
create policy "esvyra media: owner updates" on storage.objects
  for update to authenticated
  using (bucket_id in ('profile-media', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id in ('profile-media', 'attachments')
              and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "esvyra media: owner deletes" on storage.objects;
create policy "esvyra media: owner deletes" on storage.objects
  for delete to authenticated
  using (bucket_id in ('profile-media', 'attachments')
         and (storage.foldername(name))[1] = (select auth.uid())::text);
