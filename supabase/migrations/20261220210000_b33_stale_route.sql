-- B33 follow-up to part 1b (design 02 §7.1, §6.3.4; 03 §3.7 "Removing a stop"; 08 V-4, V-9, DM-7; Opus round 2 of
-- #536, a medium older than that change). A cancelled seat's pickup is removed and the route left 'stale' until the
-- recompute (private.release_booking), so the stored line still runs through that rider's exact pickup and the legs of
-- the stops after it still start from it. get_trip's passenger route test and private.rls_trip_stops_shown both
-- ignored removed stops, so a passenger who may not see that rider (a block either way, a suspended, banned or
-- deleting rider: private.person) was still given the old line, and the table's legs. Both now count a removed
-- stop while the route is stale, and on a trip that is no longer running: release_booking marks the route stale only
-- while the trip runs, and an interrupted trip (report_arrival) is cancelled before its seats are released, so its
-- route stays 'ready' with the old line (found by both Opus rounds). A rider the passenger may see, and a recomputed
-- route on a running trip, change nothing. get_trip is
-- as 20261220090000 wrote it with that one condition; the helper is #536's with the same one. Expand only: two
-- functions re-created, their grants as before; no table, column or policy changes.

create or replace function public.get_trip(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_campus public.campuses;
  v_driver public.profiles;
  v_request public.ride_requests;
  v_booking public.bookings;
  v_pickup public.trip_stops;
  v_found boolean;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  -- 02 §5.3 rls_trip_passenger: a seat of the caller's on the trip in any status but a cancelled one (no
  -- awaiting_funds before X6). bookings_live_key allows one confirmed or boarded seat per trip; the newest wins.
  if v_found and v.driver_id is distinct from v_uid then
    select * into v_booking from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc limit 1;
  end if;
  -- A booked passenger: unless a block separates them from the driver, either way (DM-7, as the requester's). A
  -- requester's request must still be ahead of its expiry, as in the boxes and the count (round 1).
  if not v_found
    or (v.driver_id is distinct from v_uid
      and (v_booking.id is null or private.is_blocked_between(v_uid, v.driver_id))
      and (not private.rls_trip_linked(p_trip_id) or not private.rls_trip_requester(p_trip_id)
        or private.is_blocked_between(v_uid, v.driver_id)
        or not exists (select 1 from public.ride_requests as r where r.trip_id = p_trip_id and r.passenger_id = v_uid
                       and r.status = 'pending' and r.expires_at > now()))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  select * into v_campus from public.campuses as c where c.id = v.campus_id;
  select * into v_driver from public.profiles as p where p.id = v.driver_id;

  if v.driver_id = v_uid then
    return jsonb_build_object(
      'relation', 'driver',
      'id', v.id,
      'status', v.status,
      'is_full', v.is_full,
      'direction', v.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
      'departure_at', v.departure_at,
      'latest_arrival_at', v.latest_arrival_at,
      'planned_arrival_at', v.planned_arrival_at,
      'seats_total', v.seats_total,
      'seats_left', v.seats_total - v.seats_booked,
      'edit_seq', v.edit_seq,
      'route_version', v.route_version,
      'route_status', v.route_status,
      'notes', v.notes,
      'route', extensions.st_asencodedpolyline(v.route_line::extensions.geometry, 5),
      'driver', jsonb_build_object('id', v_driver.id, 'first_name', v_driver.first_name,
        'last_name', v_driver.last_name, 'verified', private.is_verified(v_driver.id)),
      'stops', coalesce((
        select jsonb_agg(jsonb_build_object(
          'seq', s.seq, 'kind', s.kind, 'label', s.label,
          'point', case when s.point is not null then jsonb_build_object(
            'lat', extensions.st_y(s.point::extensions.geometry), 'lng', extensions.st_x(s.point::extensions.geometry)) end,
          'eta_at', s.planned_eta_at, 'promised_at', s.promised_at, 'status', s.status) order by s.seq)
        from public.trip_stops as s where s.trip_id = v.id and s.status <> 'removed'), '[]'),
      'co_riders', '[]'::jsonb,
      -- 05 M26: the driver's count of pending requests (the To answer list holds them; its own invites are not there).
      'pending_requests_count', (select count(*) from public.ride_requests as r
        where r.trip_id = v.id and r.kind = 'request' and r.status = 'pending' and r.expires_at > now()),
      -- 03 §4.7, 05 M36: the trip's clock marks and, per seat, what the driver's buttons need.
      'boarding_at', v.boarding_at,
      'started_at', v.started_at,
      'arrived_at', v.arrived_at,
      -- S0-58, 03 TR-3: the driver's own Start trip tap, null until it (never the clock's started_at).
      'driver_started_at', v.driver_started_at,
      'seats', coalesce((
        select jsonb_agg(jsonb_build_object(
          'booking_id', y.id, 'status', y.status, 'pickup_seq', y.seq,
          -- 02 §7.1 person fields (full name, `verified`), null across a block or for a barred rider.
          'rider', private.person(v_uid, y.passenger_id),
          'at_pickup_at', y.at_pickup_at, 'boarded_at', y.boarded_at,
          'here_opens_at', y.pickup_at - interval '15 minutes',
          'absent_opens_at', y.pickup_at
            + pg_catalog.make_interval(mins => (private.setting('noshow.absent_after_pickup') #>> '{}')::integer))
          order by y.seq nulls last, y.confirmed_at, y.id)
        from (select b.*, s.seq, private.pickup_at(b.id) as pickup_at
              from public.bookings as b left join public.trip_stops as s on s.id = b.pickup_stop_id
              where b.trip_id = v.id
                and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')) as y), '[]'));
  end if;

  -- The booked passenger (02 §7.1; 05 M26; 08 V-4): after acceptance every live stop at its exact point with its
  -- rider's full name and mark, so the route line through them shows nothing more and is given whole; the
  -- co-riders; the caller's own seat with its pickup's planned and promised times (the pickup range, 03 §3.7).
  -- Another rider is shown only where private.person shows one (DM-7: not across a block, nor suspended, banned
  -- or deleting); such a rider's stop is left out too, and the route with it (it runs through that stop). The conversation and
  -- the live session come with B35 and B38a; driver_started_at is here (the line above).
  if v_booking.id is not null then
    select * into v_pickup from public.trip_stops as s where s.id = v_booking.pickup_stop_id;
    return jsonb_build_object(
      'relation', 'passenger',
      'id', v.id,
      'status', v.status,
      'is_full', v.is_full,
      'direction', v.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
      'departure_at', v.departure_at,
      'latest_arrival_at', v.latest_arrival_at,
      'seats_left', v.seats_total - v.seats_booked,
      'edit_seq', v.edit_seq,
      'route_version', v.route_version,
      'notes', v.notes,
      'boarding_at', v.boarding_at,
      'started_at', v.started_at,
      'arrived_at', v.arrived_at,
      'driver_started_at', v.driver_started_at,
      'route', case when not exists (
          select 1 from public.trip_stops as h
          where h.trip_id = v.id and h.kind in ('pickup', 'dropoff')
            and (h.status <> 'removed' or v.route_status = 'stale'
                 or v.status not in ('scheduled', 'boarding', 'in_progress'))
            and private.person(v_uid, h.owner_id) is null)
        then extensions.st_asencodedpolyline(v.route_line::extensions.geometry, 5) end,
      'driver', private.person(v_uid, v.driver_id),
      'stops', coalesce((
        select jsonb_agg(jsonb_build_object(
          'seq', x.seq, 'kind', x.kind, 'label', x.label,
          'point', case when x.point is not null then jsonb_build_object(
            'lat', extensions.st_y(x.point::extensions.geometry), 'lng', extensions.st_x(x.point::extensions.geometry)) end,
          'eta_at', x.planned_eta_at, 'promised_at', x.promised_at, 'status', x.status, 'rider', x.rider) order by x.seq)
        from (select s.*, case when s.kind in ('pickup', 'dropoff') then private.person(v_uid, s.owner_id) end as rider
              from public.trip_stops as s where s.trip_id = v.id and s.status <> 'removed') as x
        where x.kind in ('origin', 'destination') or x.rider is not null), '[]'),
      'co_riders', coalesce((
        select jsonb_agg(y.rider order by y.seq nulls last, y.rider ->> 'id')
        from (select private.person(v_uid, b.passenger_id) as rider, s.seq
              from public.bookings as b left join public.trip_stops as s on s.id = b.pickup_stop_id
              where b.trip_id = v.id and b.passenger_id is distinct from v_uid
                and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')) as y
        where y.rider is not null), '[]'),
      -- changed: a driver's edit the passenger has not acknowledged yet, as list_my_trips counts it (B36).
      'my_booking', jsonb_build_object(
        'id', v_booking.id, 'status', v_booking.status, 'pickup_label', v_booking.pickup_label,
        'planned_eta_at', v_pickup.planned_eta_at, 'promised_at', v_pickup.promised_at,
        'changed', v_booking.status = 'confirmed' and v_booking.edit_seq_seen < v.edit_seq,
        -- 03 §4.7: the caller's own seat only; « Driver didn't come » opens at the pickup + 15 min (BK-8).
        'at_pickup_at', v_booking.at_pickup_at, 'boarded_at', v_booking.boarded_at,
        'driver_report_opens_at', private.pickup_at(v_booking.id)
          + pg_catalog.make_interval(mins => (private.setting('noshow.driver_report_after_pickup') #>> '{}')::integer)));
  end if;

  -- The requester: its own pending request; the trip's two ends, origin then destination, kind, label and point
  -- only; the estimated pickup, the departure plus the route's share up to the pickup (as search_trips computes it),
  -- only while the line is the one its driver published (above).
  select * into v_request from public.ride_requests as r
  where r.trip_id = v.id and r.passenger_id = v_uid and r.status = 'pending' and r.expires_at > now()
  order by r.created_at desc limit 1;
  return jsonb_build_object(
    'relation', 'requester',
    'id', v.id,
    'status', v.status,
    'is_full', v.is_full,
    'direction', v.direction,
    'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
    'departure_at', v.departure_at,
    'latest_arrival_at', v.latest_arrival_at,
    'seats_left', v.seats_total - v.seats_booked,
    'edit_seq', v.edit_seq,
    'route_version', v.route_version,
    'notes', v.notes,
    -- The route runs through the other riders' exact pickups (08 V-4, V-9): none for a requester. Interim, fail
    -- closed; waits for the student (doc item 19 (f); B33 part 2b review round 1).
    'route', null,
    -- The driver as every member read shows another member: null when suspended, banned or deleting (round 1).
    'driver', private.person(v_uid, v.driver_id),
    'ends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', s.kind, 'label', s.label,
        'point', case when s.point is not null then jsonb_build_object(
          'lat', extensions.st_y(s.point::extensions.geometry), 'lng', extensions.st_x(s.point::extensions.geometry)) end)
        order by case s.kind when 'origin' then 0 else 1 end)
      from public.trip_stops as s
      where s.trip_id = v.id and s.kind in ('origin', 'destination') and s.status <> 'removed'), '[]'),
    -- The other riders' pickups and drop-offs as search_trips shows them (BUILD-STEPS B30 S0-95, B31; 08 V-9).
    'stops', private.stop_view(v.id, private.setting('visibility.stops_before_acceptance') #>> '{}'),
    'my_request', jsonb_build_object(
      'id', v_request.id, 'status', v_request.status, 'pickup_label', v_request.pickup_label,
      'pickup', case when v_request.pickup_point is not null then jsonb_build_object(
        'lat', extensions.st_y(v_request.pickup_point::extensions.geometry),
        'lng', extensions.st_x(v_request.pickup_point::extensions.geometry)) end,
      'note', v_request.note, 'expires_at', v_request.expires_at),
    'est_pickup_eta_at', case
      when v.direction = 'to_campus' and v.route_line is not null and v.route_duration_s is not null
        and v_request.pickup_point is not null
        -- Interim, fail closed (doc item 19 (f)): none once a rider's stop has changed the line, since the share
        -- would be measured on a line through that rider's exact pickup.
        and v.route_version = 1
        and not exists (select 1 from public.trip_stops as rs
          where rs.trip_id = v.id and rs.kind in ('pickup', 'dropoff'))
      then v.departure_at + make_interval(secs => round(extensions.st_linelocatepoint(v.route_line::extensions.geometry,
        v_request.pickup_point::extensions.geometry) * v.route_duration_s)) end);
end;
$$;
revoke all on function public.get_trip(uuid) from public, anon, service_role;
grant execute on function public.get_trip(uuid) to authenticated;
comment on function public.get_trip(uuid) is
  'B28, B31, B33, B38, B38a, 02 §7.1: the trip page of a member linked to the trip, the driver (with the trip day''s seats, each with its rider''s name), a booked passenger (every stop with names, 08 V-4; the trip day''s marks), both with driver_started_at, or a pending requester (no estimated pickup once the line changed, no driver_started_at); not_found otherwise.';

create or replace function private.rls_trip_stops_shown(p_trip uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.trip_stops as s
                     join public.bookings as b on b.id = s.booking_id
                     where s.trip_id = p_trip
                       and (s.status <> 'removed'
                            or exists (select 1 from public.trips as t where t.id = p_trip
                                       and (t.route_status = 'stale'
                                            or t.status not in ('scheduled', 'boarding', 'in_progress'))))
                       and b.passenger_id is distinct from (select auth.uid())
                       and private.person((select auth.uid()), b.passenger_id) is null)
$$;
revoke all on function private.rls_trip_stops_shown(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_stops_shown(uuid) to authenticated;
