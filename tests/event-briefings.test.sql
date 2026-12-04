\set ON_ERROR_STOP on
begin;
create role anon;
create role authenticated;
create schema auth;
create schema storage;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth, storage to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (bucket_id text, name text);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to anon, authenticated;

\ir '..\\supabase\\migrations\\20261001000000_initial_schema.sql'
\ir '..\\supabase\\migrations\\20261005000000_event_briefings.sql'

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'member@example.test', '{"display_name":"Member"}'),
  ('00000000-0000-0000-0000-000000000002', 'admin@example.test', '{"display_name":"Admin"}');
insert into public.user_roles values ('00000000-0000-0000-0000-000000000002', 'admin');
insert into public.events (id, title, slug, status, created_by, event_url, map_path) values
  ('10000000-0000-0000-0000-000000000001', 'Published', 'published', 'published', '00000000-0000-0000-0000-000000000002', 'https://example.com', '10000000-0000-0000-0000-000000000001/map.png'),
  ('10000000-0000-0000-0000-000000000002', 'Draft', 'draft', 'draft', '00000000-0000-0000-0000-000000000002', '', '10000000-0000-0000-0000-000000000002/map.png');
insert into storage.objects values
  ('event-maps', '10000000-0000-0000-0000-000000000001/map.png'),
  ('event-maps', '10000000-0000-0000-0000-000000000002/map.png'),
  ('event-maps', '10000000-0000-0000-0000-000000000001/orphan.png');
insert into public.event_registrations (event_id, user_id) values ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001');
insert into public.albums (id, event_id, title, slug, created_by) values ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Album', 'album', '00000000-0000-0000-0000-000000000002');
insert into public.album_photos (album_id, storage_path, uploaded_by) values ('20000000-0000-0000-0000-000000000001', 'album/photo.jpg', '00000000-0000-0000-0000-000000000002');

do $$
begin
  if not exists (select 1 from storage.buckets where id = 'event-maps' and not public and file_size_limit = 10485760 and allowed_mime_types = array['image/jpeg','image/png','image/webp']) then
    raise exception 'incorrect bucket configuration';
  end if;
  begin
    update public.events set event_url = 'javascript:alert(1)' where slug = 'published';
    raise exception 'unsafe URL accepted';
  exception when check_violation then null; end;
  begin
    update public.events set map_path = '10000000-0000-0000-0000-000000000002/map.png' where slug = 'published';
    raise exception 'another event map accepted';
  exception when check_violation then null; end;
end;
$$;

\ir '..\\supabase\\migrations\\20261006000000_event_map_library.sql'

do $$
begin
  if (select count(*) from public.event_maps) <> 2 then raise exception 'existing event maps were not migrated'; end if;
  update public.events set map_path = '10000000-0000-0000-0000-000000000001/map.png' where slug = 'draft';
  if (select count(*) from public.events where map_path = '10000000-0000-0000-0000-000000000001/map.png') <> 2 then
    raise exception 'map cannot be shared between events';
  end if;
  begin
    update public.events set map_path = 'missing/map.png' where slug = 'draft';
    raise exception 'unknown map accepted';
  exception when foreign_key_violation then null; end;
  if has_table_privilege('anon', 'public.event_maps', 'SELECT') then raise exception 'anonymous can read map catalog'; end if;
end;
$$;

set role anon;
do $$
begin
  if (select count(*) from storage.objects where bucket_id = 'event-maps') <> 1 then
    raise exception 'anonymous access is not limited to published event maps';
  end if;
end;
$$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
begin
  if exists (select 1 from public.event_maps) then raise exception 'member can read map catalog'; end if;
  begin
    insert into public.event_maps (id, name, storage_path) values ('30000000-0000-0000-0000-000000000001', 'Denied', '30000000-0000-0000-0000-000000000001/map.png');
    raise exception 'member can insert map catalog entries';
  exception when insufficient_privilege then null; end;
  if (select count(*) from storage.objects where bucket_id = 'event-maps') <> 1 then raise exception 'member can read unpublished maps'; end if;
  begin
    insert into storage.objects values ('event-maps', 'unauthorized.png');
    raise exception 'member can upload maps';
  exception when insufficient_privilege then null; end;
  delete from storage.objects where bucket_id = 'event-maps';
  if found then raise exception 'member can delete maps'; end if;
  delete from public.events where slug = 'published';
  if found then raise exception 'member can delete events'; end if;
end;
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if (select count(*) from public.event_maps) <> 2 then raise exception 'admin cannot inspect map catalog'; end if;
  begin
    delete from public.event_maps where storage_path = '10000000-0000-0000-0000-000000000001/map.png';
    raise exception 'referenced map was deleted';
  exception when foreign_key_violation then null; end;
  delete from storage.objects where name = '10000000-0000-0000-0000-000000000001/map.png';
  if found then raise exception 'cataloged map object was deleted'; end if;
  delete from storage.objects where name = '10000000-0000-0000-0000-000000000002/map.png';
  if found then raise exception 'unlinked but cataloged map object was deleted'; end if;
  if (select count(*) from storage.objects where bucket_id = 'event-maps') <> 3 then raise exception 'admin cannot inspect maps'; end if;
  insert into storage.objects values ('event-maps', 'admin-upload.png');
  delete from storage.objects where name = 'admin-upload.png';
  if not found then raise exception 'admin cannot delete map'; end if;
  update public.events set status = 'draft' where slug = 'published';
end;
$$;
reset role;
set request.jwt.claim.sub = '';
set role anon;
do $$
begin
  if exists (select 1 from storage.objects where bucket_id = 'event-maps') then raise exception 'unpublished map remains readable'; end if;
end;
$$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
delete from public.events where slug = 'published';
reset role;
do $$
begin
  if exists (select 1 from public.event_registrations) then raise exception 'registrations survived event deletion'; end if;
  if not exists (select 1 from public.albums where id = '20000000-0000-0000-0000-000000000001' and event_id is null) then raise exception 'album was deleted or still linked'; end if;
  if not exists (select 1 from public.album_photos where storage_path = 'album/photo.jpg') then raise exception 'album photo was deleted'; end if;
  if not exists (select 1 from public.event_maps where storage_path = '10000000-0000-0000-0000-000000000001/map.png') then raise exception 'map was deleted with event'; end if;
  if not exists (select 1 from storage.objects where name = '10000000-0000-0000-0000-000000000001/map.png') then raise exception 'map object was deleted with event'; end if;
end;
$$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  begin
    delete from public.event_maps where storage_path = '10000000-0000-0000-0000-000000000001/map.png';
    raise exception 'shared map deleted while referenced by another event';
  exception when foreign_key_violation then null; end;
  update public.events set map_path = null where slug = 'draft';
  delete from public.event_maps where storage_path = '10000000-0000-0000-0000-000000000001/map.png';
  if not found then raise exception 'admin cannot remove unused catalog map'; end if;
  delete from storage.objects where name = '10000000-0000-0000-0000-000000000001/map.png';
  if not found then raise exception 'admin cannot clean an uncataloged object'; end if;
  if not exists (select 1 from public.event_maps where storage_path = '10000000-0000-0000-0000-000000000002/map.png') then raise exception 'other map was removed'; end if;
end;
$$;
reset role;
rollback;
