create function public.get_admin_event_attendees(p_event_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'admin_required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.events where id = p_event_id) then
    raise exception 'event_not_found' using errcode = 'P0002';
  end if;

  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'first_name', profile.first_name,
          'last_name', profile.last_name,
          'display_name', profile.display_name,
          'document', identity_document.document
        )
        order by registration.registered_at, registration.id
      ),
      '[]'::jsonb
    )
    from public.event_registrations as registration
    join public.profiles as profile on profile.id = registration.user_id
    left join public.member_identity_documents as identity_document
      on identity_document.user_id = profile.id
    where registration.event_id = p_event_id
      and registration.status = 'registered'
  );
end;
$$;

revoke all on function public.get_admin_event_attendees(uuid) from public, anon;
grant execute on function public.get_admin_event_attendees(uuid) to authenticated;
