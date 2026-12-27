-- B58, review-log X1-9 (08 §6.4, §6.9): who may read a member's photo. Forward-only.

-- The part of search_trips' visibility that does not depend on what was searched for: could this caller find this
-- trip at all? Search is not a ride context on the server (08 §6.4), so the driver's photo on a search row needs it.
create function private.trip_open_to(p_trip_id uuid, p_viewer uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.trips as t join public.campuses as c on c.id = t.campus_id and c.active
    where t.id = p_trip_id
      and t.status = 'scheduled'
      and t.departure_at > now()
        + make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer)
      -- the time search matches on lies within the window of a time inside the publish horizon
      and (case t.direction when 'to_campus' then t.latest_arrival_at else t.departure_at end)
        <= private.publish_horizon_end(now())
          + make_interval(mins => (private.setting('match.time_window_min') #>> '{}')::integer)
      and t.seats_booked < t.seats_total
      and t.route_line is not null
      and t.driver_id <> p_viewer
      and not private.is_blocked_between(p_viewer, t.driver_id)
      and private.is_active_member(t.driver_id)
      and not exists (select 1 from public.trip_stops as s
        where s.trip_id = t.id and s.kind in ('pickup', 'dropoff') and s.status <> 'removed' and s.point is null)
      -- search's E9: a trip the caller has already asked for is not offered again
      and not exists (select 1 from public.ride_requests as rr
        where rr.trip_id = t.id and rr.passenger_id = p_viewer
          and (rr.status = 'accepted' or (rr.status = 'pending' and rr.expires_at > now())))
      -- search shows no trip whose whole line lies inside its stop circles (the same discs as search_trips)
      and coalesce((
        select not extensions.st_isempty(extensions.st_difference(
          (case when t.route_status = 'stale' then extensions.st_makeline(
              (case when t.direction = 'to_campus' then t.home_pin else c.location end)::extensions.geometry,
              (case when t.direction = 'to_campus' then c.location else t.home_pin end)::extensions.geometry)
            else t.route_line::extensions.geometry end),
          extensions.st_union(extensions.st_buffer(
            extensions.st_setsrid(extensions.st_makepoint((a.x #>> '{centre,lng}')::double precision,
              (a.x #>> '{centre,lat}')::double precision), 4326)::extensions.geography,
            (a.x ->> 'radius_m')::double precision + 25)::extensions.geometry)))
        from jsonb_array_elements(private.stop_view(t.id, 'area')) as a (x)
        having count(*) > 0), true))
$$;
revoke all on function private.trip_open_to(uuid, uuid) from public, anon, authenticated, service_role;

-- The object name get-media-url signs, or null for every "no" (get-media-url answers not_found): raising would roll
-- the count back, and a refused look-up counts too. Volatile: it counts against a limit (AZ-12, the search limits on
-- a counter of its own).
create function public.get_photo_path(p_member_id uuid, p_trip_id uuid default null) returns text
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
  perform private.assert_vehicles_on();
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('media_url', v_uid::text,
    (private.setting('limits.search_per_day') #>> '{}')::integer, interval '1 day');
  select p.avatar_path into v_path from public.profiles as p
  where p.id = p_member_id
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
