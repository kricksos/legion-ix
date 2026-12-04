create table public.event_maps (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  storage_path text not null unique check (storage_path like id::text || '/%'),
  created_at timestamptz not null default now()
);

alter table public.event_maps enable row level security;

create policy event_maps_admin_manage
  on public.event_maps for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select, insert, delete on public.event_maps to authenticated;

insert into public.event_maps (id, name, storage_path)
select id, title, map_path from public.events where map_path is not null;

alter table public.events
  drop constraint events_map_path_key,
  drop constraint events_check,
  add constraint events_map_path_fkey foreign key (map_path)
    references public.event_maps (storage_path) on delete restrict;

drop policy event_maps_admin_delete on storage.objects;
create policy event_maps_admin_delete_unlinked
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'event-maps'
    and (select public.is_admin())
    and not exists (
      select 1 from public.event_maps where event_maps.storage_path = storage.objects.name
    )
  );
