alter table public.events
  add column event_url text not null default ''
    check (event_url = '' or event_url ~* '^https?://[^[:space:]]+$'),
  add column map_path text unique
    check (map_path is null or map_path like id::text || '/%');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('event-maps', 'event-maps', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy event_maps_read_published_or_admin
  on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'event-maps'
    and (
      (select public.is_admin())
      or exists (
        select 1 from public.events
        where events.map_path = storage.objects.name
          and events.status = 'published'
      )
    )
  );

create policy event_maps_admin_upload
  on storage.objects for insert to authenticated
  with check (bucket_id = 'event-maps' and (select public.is_admin()));

create policy event_maps_admin_delete
  on storage.objects for delete to authenticated
  using (bucket_id = 'event-maps' and (select public.is_admin()));
