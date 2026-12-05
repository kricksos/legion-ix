alter table public.profiles
  add column game_roles text[] not null default '{}'::text[]
  constraint profiles_game_roles_check check (
    game_roles <@ array['rifleman', 'dmr', 'sniper', 'support', 'medic', 'radio_operator', 'team_leader']::text[]
    and array_position(game_roles, null) is null
    and cardinality(game_roles) <= 7
    and coalesce(array_ndims(game_roles), 1) = 1
  );

grant update (game_roles) on public.profiles to authenticated;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_game_roles text[] := '{}'::text[];
begin
  if new.raw_user_meta_data ? 'game_roles' then
    if jsonb_typeof(new.raw_user_meta_data -> 'game_roles') <> 'array' then
      raise exception 'invalid_game_roles' using errcode = '22023';
    end if;
    select coalesce(array_agg(role), '{}'::text[])
      into v_game_roles
      from jsonb_array_elements_text(new.raw_user_meta_data -> 'game_roles') as roles(role);
  end if;

  insert into public.profiles (id, display_name, first_name, last_name, game_roles)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    left(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), 80),
    left(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), 80),
    v_game_roles
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
