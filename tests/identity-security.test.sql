\set ON_ERROR_STOP on
begin;

create role anon;
create role authenticated;
create schema auth;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default ''
);
create table public.user_roles (user_id uuid not null, role text not null);
create table public.events (id uuid primary key);
create table public.event_registrations (
  id uuid primary key,
  event_id uuid not null references public.events (id),
  user_id uuid not null references public.profiles (id),
  status text not null,
  registered_at timestamptz not null
);
create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'admin');
$$;
create function public.create_profile_for_new_user() returns trigger language plpgsql as $$
begin
  insert into public.profiles (id, display_name) values (new.id, new.raw_user_meta_data ->> 'display_name');
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_profile_for_new_user();
alter table public.profiles enable row level security;
create policy profiles_read_self_or_admin on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;

insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'one@example.test', '{"display_name":"One","first_name":"Ada","last_name":"Lovelace"}'),
  ('00000000-0000-0000-0000-000000000002', 'two@example.test', '{"display_name":"Two"}'),
  ('00000000-0000-0000-0000-000000000003', 'admin@example.test', '{"display_name":"Admin"}');
insert into public.user_roles values ('00000000-0000-0000-0000-000000000003', 'admin');

\ir '..\\supabase\\migrations\\20261003000000_member_identity.sql'
\ir '..\\supabase\\migrations\\20261004000000_admin_event_attendees.sql'
\ir '..\\supabase\\migrations\\20261007000000_member_game_roles.sql'

insert into auth.users values
  ('00000000-0000-0000-0000-000000000004', 'new@example.test', '{"display_name":"New","first_name":" Grace ","last_name":" Hopper ","game_roles":["rifleman","medic"]}');
insert into public.events values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002'),
  ('10000000-0000-0000-0000-000000000003');
insert into public.event_registrations values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'registered', '2026-01-02'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'registered', '2026-01-01'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000004', 'cancelled', '2026-01-03');
insert into auth.users
select md5('attendee-' || n)::uuid, 'extra@example.test', jsonb_build_object('display_name', 'extra-' || n)
from generate_series(1, 1101) as n;
insert into public.event_registrations
select md5('registration-' || n)::uuid, '10000000-0000-0000-0000-000000000002',
       md5('attendee-' || n)::uuid, 'registered', '2026-01-01'::timestamptz
from generate_series(1, 1101) as n;
do $$
begin
  if not exists (select 1 from public.profiles where first_name = 'Ada' and last_name = 'Lovelace') then
    raise exception 'existing metadata was not backfilled';
  end if;
  if not exists (select 1 from public.profiles where first_name = 'Grace' and last_name = 'Hopper') then
    raise exception 'new profile names were not created';
  end if;
end;
$$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.set_my_identity_document(' TEST-DNI-ONE ');
do $$
begin
  if not public.has_my_identity_document() then raise exception 'own document status missing'; end if;
  if exists (select 1 from public.member_identity_documents) then raise exception 'owner can read document'; end if;
  if has_table_privilege('authenticated', 'public.member_identity_documents', 'INSERT,UPDATE,DELETE') then
    raise exception 'direct writes are allowed';
  end if;
  if exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-000000000002') then
    raise exception 'another member profile is visible';
  end if;
  update public.profiles set first_name = 'Augusta' where id = auth.uid();
  if not found then raise exception 'owner cannot update their name'; end if;
  update public.profiles set first_name = 'Changed' where id = '00000000-0000-0000-0000-000000000002';
  if found then raise exception 'another member profile was changed'; end if;
  begin
    perform public.set_my_identity_document('   ');
    raise exception 'blank document accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.set_my_identity_document(repeat('X', 33));
    raise exception 'oversized document accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000002';
do $$
begin
  if public.has_my_identity_document() then raise exception 'other document status leaked'; end if;
  if exists (select 1 from public.member_identity_documents) then raise exception 'other member can read document'; end if;
  begin
    perform public.get_admin_event_attendees('10000000-0000-0000-0000-000000000001');
    raise exception 'non-admin can read event identity data';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select public.set_my_identity_document('TEST-DNI-TWO');

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
declare
  attendees jsonb;
begin
  if (select count(*) from public.member_identity_documents) <> 2 then raise exception 'admin cannot read documents'; end if;
  if not exists (select 1 from public.member_identity_documents where document = 'TEST-DNI-ONE') then
    raise exception 'document was not trimmed';
  end if;
  attendees := public.get_admin_event_attendees('10000000-0000-0000-0000-000000000001');
  if jsonb_array_length(attendees) <> 2
    or attendees -> 0 ->> 'display_name' <> 'Two'
    or attendees -> 0 ->> 'document' <> 'TEST-DNI-TWO'
    or attendees -> 1 ->> 'first_name' <> 'Augusta'
    or attendees -> 1 ->> 'last_name' <> 'Lovelace'
    or attendees -> 1 ->> 'document' <> 'TEST-DNI-ONE' then
    raise exception 'event attendees, order or identity data are incorrect';
  end if;
  if jsonb_array_length(public.get_admin_event_attendees('10000000-0000-0000-0000-000000000002')) <> 1101 then
    raise exception 'large event attendee list was truncated';
  end if;
  if public.get_admin_event_attendees('10000000-0000-0000-0000-000000000002') -> 0 -> 'document' <> 'null'::jsonb then
    raise exception 'missing DNI was not returned as null';
  end if;
  if public.get_admin_event_attendees('10000000-0000-0000-0000-000000000003') <> '[]'::jsonb then
    raise exception 'empty event did not return an empty list';
  end if;
  begin
    perform public.get_admin_event_attendees('10000000-0000-0000-0000-000000000004');
    raise exception 'missing event was accepted';
  exception when no_data_found then null;
  end;
end;
$$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select public.set_my_identity_document('TEST-DNI-REPLACED');
reset role;
do $$
begin
  if not exists (select 1 from public.member_identity_documents where user_id = '00000000-0000-0000-0000-000000000001' and document = 'TEST-DNI-REPLACED') then
    raise exception 'document was not replaced';
  end if;
end;
$$;
set role authenticated;
select public.set_my_identity_document(null);
do $$
begin
  if public.has_my_identity_document() then raise exception 'document was not deleted'; end if;
  if has_function_privilege('anon', 'public.set_my_identity_document(text)', 'EXECUTE')
    or has_function_privilege('anon', 'public.has_my_identity_document()', 'EXECUTE')
    or has_function_privilege('anon', 'public.get_admin_event_attendees(uuid)', 'EXECUTE')
    or has_table_privilege('anon', 'public.member_identity_documents', 'SELECT') then
    raise exception 'anonymous access is allowed';
  end if;
end;
$$;

set request.jwt.claim.sub = '';
do $$
begin
  begin
    perform public.set_my_identity_document('TEST');
    raise exception 'missing identity accepted';
  exception when invalid_authorization_specification then null;
  end;
end;
$$;

reset role;
do $$
begin
  if not exists (select 1 from public.member_identity_documents where user_id = '00000000-0000-0000-0000-000000000002') then
    raise exception 'another member document was deleted';
  end if;
end;
$$;
do $$
begin
  if (select game_roles from public.profiles where id = '00000000-0000-0000-0000-000000000004') <> array['rifleman', 'medic'] then
    raise exception 'signup roles were not copied to the profile';
  end if;
  if (select game_roles from public.profiles where id = '00000000-0000-0000-0000-000000000001') <> '{}'::text[] then
    raise exception 'existing account roles were not left empty';
  end if;
  begin
    insert into auth.users values
      ('00000000-0000-0000-0000-000000000005', 'invalid@example.test', '{"game_roles":["admin"]}');
    raise exception 'invalid signup role accepted';
  exception when check_violation then null;
  end;
  begin
    insert into auth.users values
      ('00000000-0000-0000-0000-000000000005', 'invalid@example.test', '{"game_roles":"medic"}');
    raise exception 'non-array signup roles accepted';
  exception when invalid_parameter_value then null;
  end;
end;
$$;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
update public.profiles set game_roles = array['dmr', 'team_leader'] where id = auth.uid();
do $$
declare
  affected integer;
begin
  if (select game_roles from public.profiles where id = auth.uid()) <> array['dmr', 'team_leader'] then
    raise exception 'account roles were not saved';
  end if;
  if public.is_admin() then raise exception 'game role granted admin permissions'; end if;
  update public.profiles set game_roles = array['support']
    where id = '00000000-0000-0000-0000-000000000002';
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'another account roles could be modified'; end if;
  begin
    update public.profiles set game_roles = array['rifleman', null] where id = auth.uid();
    raise exception 'null role accepted';
  exception when check_violation then null;
  end;
  begin
    update public.profiles set game_roles = array['admin'] where id = auth.uid();
    raise exception 'admin accepted as a game role';
  exception when check_violation then null;
  end;
end;
$$;
update public.profiles set game_roles = '{}'::text[] where id = auth.uid();
reset role;
rollback;
