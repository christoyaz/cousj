-- B58, review-log X1-9: the photo of a search row's driver. A search row carries no driver id (the student's
-- Q3 3a), and a photo's name begins with its owner's id, so no member call answers a name from a trip alone:
-- get-media-url asks begin_trip_photo with the member's token, then reads the name itself and sends the picture.

create function public.begin_trip_photo(p_trip_id uuid) returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
begin
  -- As get_photo_path: a suspended caller reads not_found too, and one allowance for both reads.
  if not private.is_active_member(v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  perform private.assert_photos_on();
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_day') #>> '{}')::integer, interval '1 day');
  return v_uid;
end;
$$;
revoke all on function public.begin_trip_photo(uuid) from public, anon, service_role;
grant execute on function public.begin_trip_photo(uuid) to authenticated;
comment on function public.begin_trip_photo(uuid) is
  'B58: get-media-url''s first call for a trip''s driver: may the caller ask now; answers the caller''s own id.';

create function svc.get_trip_photo_path(p_uid uuid, p_trip_id uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select p.avatar_path
  from public.trips as t join public.profiles as p on p.id = t.driver_id
  where t.id = p_trip_id
    and private.is_active_member(p_uid)
    and private.feature('photos')
    and (private.in_ride_context(p_uid, t.driver_id) or private.trip_open_to(t.id, p_uid))
$$;
revoke all on function svc.get_trip_photo_path(uuid, uuid) from public, anon, authenticated;
grant execute on function svc.get_trip_photo_path(uuid, uuid) to service_role;
comment on function svc.get_trip_photo_path(uuid, uuid) is
  'B58, review-log X1-9: the name of the photo of a trip''s driver, if p_uid may see it; server only.';
