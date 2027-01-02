-- B58, review-log X1-9: a search row carries no driver id, so get_photo_path also takes the trip alone
-- (p_member_id null) and answers that trip's driver, by the same rules. Signature and grants unchanged.
-- replaces: public.get_photo_path 20261225363700

create or replace function public.get_photo_path(p_member_id uuid, p_trip_id uuid default null) returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_path text;
begin
  -- X1-9: a suspended caller reads not_found too, unlike the usual account_inactive.
  if not private.is_active_member(v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'member_id')::text, hint = 'errors.not_found';
  end if;
  perform private.assert_photos_on();
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_day') #>> '{}')::integer, interval '1 day');
  select p.avatar_path into v_path from public.profiles as p
  where p.id = coalesce(p_member_id, (select t.driver_id from public.trips as t where t.id = p_trip_id))
    and (private.in_ride_context(v_uid, p.id)
      or (private.trip_open_to(p_trip_id, v_uid)
        and exists (select 1 from public.trips as t where t.id = p_trip_id and t.driver_id = p.id)));
  return v_path;
end;
$$;
revoke all on function public.get_photo_path(uuid, uuid) from public, anon, service_role;
grant execute on function public.get_photo_path(uuid, uuid) to authenticated;
comment on function public.get_photo_path(uuid, uuid) is
  'B58, review-log X1-9: the name of a photo the caller may see, for get-media-url; anything else is null.';
