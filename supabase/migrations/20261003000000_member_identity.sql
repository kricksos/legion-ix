alter table public.profiles
  add column first_name text not null default '' check (char_length(first_name) <= 80),
  add column last_name text not null default '' check (char_length(last_name) <= 80);

grant update (first_name, last_name) on public.profiles to authenticated;

update public.profiles as profile
set first_name = left(trim(coalesce(auth_user.raw_user_meta_data ->> 'first_name', '')), 80),
    last_name = left(trim(coalesce(auth_user.raw_user_meta_data ->> 'last_name', '')), 80)
from auth.users as auth_user
where auth_user.id = profile.id;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name, first_name, last_name)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(coalesce(new.email, ''), '@', 1)),
    left(trim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), 80),
    left(trim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), 80)
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create table public.member_identity_documents (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  document text not null check (char_length(trim(document)) between 1 and 32)
);

alter table public.member_identity_documents enable row level security;
revoke all on public.member_identity_documents from public, anon, authenticated;
grant select on public.member_identity_documents to authenticated;

create policy identity_documents_read_admin
  on public.member_identity_documents for select to authenticated
  using ((select public.is_admin()));

create function public.has_my_identity_document()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  return exists (
    select 1 from public.member_identity_documents where user_id = auth.uid()
  );
end;
$$;

create function public.set_my_identity_document(p_document text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_document text := trim(p_document);
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  if p_document is null then
    delete from public.member_identity_documents where user_id = v_user_id;
  else
    if char_length(v_document) not between 1 and 32 then
      raise exception 'invalid_identity_document' using errcode = '22023';
    end if;

    insert into public.member_identity_documents (user_id, document)
    values (v_user_id, v_document)
    on conflict (user_id) do update set document = excluded.document;
  end if;
end;
$$;

revoke all on function public.has_my_identity_document() from public, anon;
revoke all on function public.set_my_identity_document(text) from public, anon;
grant execute on function public.has_my_identity_document() to authenticated;
grant execute on function public.set_my_identity_document(text) to authenticated;
