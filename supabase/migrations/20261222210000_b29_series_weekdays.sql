-- B29 follow-up, DS-03 (design 02 §7.1, 05 M35 person card, demo script DS-03): "Drives this trip every Monday". The
-- person card has the line but no data behind it. A trip page (the booked passenger's and the requester's) and each
-- search row now carry `series_weekdays`: the ISO weekdays (1 = Monday) of the series the trip belongs to, as a sorted
-- array, and only while that series is active and the trip is not detached from it; else null (a one-off trip, an
-- edited-on-its-own one, a paused or ended series, and a trip that is completed, cancelled or lapsed, so a past rider never
-- keeps a live view of the driver's routine). It is the one series fact sent: no series id, time, pin, status or
-- count, and nothing about the driver's other trips or series. It reaches exactly the members who could already read
-- the trip page or the row (every other filter of both functions is untouched), so it is no new reader of the series
-- table, which stays closed to them (02 §5.3). The driver's page is unchanged: they know their own series. The helper
-- is private and revoked from every client role, as private.is_verified is. get_trip is as 20261222080000 wrote it and
-- search_trips as 20261216210000 wrote it, each plus that one key. Expand only: two functions re-created, one added.

create function private.series_weekdays(p_trip_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select (select jsonb_agg(w.d order by w.d) from unnest(s.weekdays) as w (d))
  from public.trips as t join public.trip_series as s on s.id = t.series_id
  where t.id = p_trip_id and not t.detached and s.status = 'active'
    and t.status in ('scheduled', 'boarding', 'in_progress', 'arrived')
$$;
revoke all on function private.series_weekdays(uuid) from public, anon, authenticated, service_role;
comment on function private.series_weekdays(uuid) is
  'B29, DS-03: the sorted ISO weekdays of the trip''s own active, undetached series, else null; the only series fact a passenger page or search row carries.';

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
          -- 03 §4.7 get_pickup_code's three states, seen from the driver's side (DL-19): open (the driver may still type
          -- the code), used (it boarded the seat) or locked (five wrong codes, or the driver boarded the seat
          -- without it); null on a seat that is not live. The code itself is never here.
          'code_state', case when y.status not in ('confirmed', 'boarded') then null
            when y.pickup_code_at is not null then 'used'
            when y.wrong_tries >= 5 or y.without_code then 'locked'
            else 'open' end,
          'here_opens_at', y.pickup_at - interval '15 minutes',
          'absent_opens_at', y.pickup_at
            + pg_catalog.make_interval(mins => (private.setting('noshow.absent_after_pickup') #>> '{}')::integer))
          order by y.seq nulls last, y.confirmed_at, y.id)
        from (select b.*, s.seq, private.pickup_at(b.id) as pickup_at,
                coalesce(c.wrong_tries, 0) as wrong_tries, private.boarded_without_code(b) as without_code
              from public.bookings as b left join public.trip_stops as s on s.id = b.pickup_stop_id
                left join private.pickup_codes as c on c.booking_id = b.id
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
      -- The weekly line of the person card: the weekdays of this trip's own active series, nothing else of it.
      'series_weekdays', private.series_weekdays(v.id),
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
    'series_weekdays', private.series_weekdays(v.id),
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
  'B28, B31, B33, B38, B38a, B29, 02 §7.1: the trip page of a member linked to the trip, the driver (with the trip day''s seats, each with its rider''s name), a booked passenger (every stop with names, 08 V-4; the trip day''s marks), both with driver_started_at, or a pending requester (no estimated pickup once the line changed, no driver_started_at); not_found otherwise.';


create or replace function public.search_trips(
  p_direction text,
  p_campus_id uuid,
  p_pin_lat double precision,
  p_pin_lng double precision,
  p_local_date date,
  p_local_time time,
  p_limit integer default 20
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_campus public.campuses;
  v_direction public.trip_direction;
  v_to boolean;
  v_lat double precision;
  v_lng double precision;
  v_pin extensions.geography;
  v_start time;
  v_end time;
  v_needed timestamptz;
  v_latest timestamptz;
  v_limit integer;
  v_window_s integer;
  v_expiry_min integer;
  v_radius_m integer;
  v_blocked uuid[];
  v_stops_mode text;
begin
  -- 1. An active member (03 §1.2).
  perform private.assert_active_member(v_uid);
  -- 2. An active campus: a closed or missing one is not_found (03 DL-18, §4.4).
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  -- 3. A direction.
  if p_direction is null or p_direction not in ('to_campus', 'from_campus') then
    perform private.invalid_input('direction', 'one_of');
  end if;
  v_direction := p_direction::public.trip_direction;
  v_to := v_direction = 'to_campus';
  -- 4. The pin's numbers, rounded to 5 decimals (about 1 m) before the point is built (02 §1.2, 04 §1.1).
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  v_lat := round(p_pin_lat::numeric, 5)::double precision;
  v_lng := round(p_pin_lng::numeric, 5)::double precision;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography;
  -- 5. E11: inside Lebanon and 1–100 km from the chosen campus's own point.
  perform private.check_pin_area(v_pin, v_campus.location);
  -- 6. The day and the time, the time inside the local window (DL-6).
  if p_local_date is null then
    perform private.invalid_input('local_date', 'required');
  end if;
  if p_local_time is null then
    perform private.invalid_input('local_time', 'required');
  end if;
  v_start := (private.setting('trip.local_time_window') ->> 'start')::time;
  v_end := (private.setting('trip.local_time_window') ->> 'end')::time;
  if p_local_time < v_start or date_trunc('minute', p_local_time::interval)::time > v_end then
    perform private.invalid_input('local_time', 'local_time_window');
  end if;
  -- 7. E4 on the day first (round 2), so a date outside the timestamp range is never built into an instant: a
  -- day before yesterday is past, a day after the horizon's own Beirut day plus one past the horizon.
  v_latest := private.publish_horizon_end(v_now);
  if p_local_date < (v_now at time zone 'Asia/Beirut')::date - 1 then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'local_date', 'rule', 'past')::text, hint = 'errors.horizon_exceeded';
  end if;
  if p_local_date > (v_latest at time zone 'Asia/Beirut')::date + 1 then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'local_date', 'rule', 'horizon',
        'days', (private.setting('trip.publish_horizon') #>> '{}')::integer, 'latest', v_latest)::text,
      hint = 'errors.horizon_exceeded';
  end if;
  -- The needed instant: the Beirut wall clock, never the session's zone (03 §1.5).
  v_needed := (p_local_date + p_local_time) at time zone 'Asia/Beirut';
  -- 8. E4 on the instant: inside [now, the publish horizon].
  if v_needed < v_now then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'local_date', 'rule', 'past')::text, hint = 'errors.horizon_exceeded';
  end if;
  if v_needed > v_latest then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'local_date', 'rule', 'horizon',
        'days', (private.setting('trip.publish_horizon') #>> '{}')::integer, 'latest', v_latest)::text,
      hint = 'errors.horizon_exceeded';
  end if;
  -- 9. The V-1 cap: 1 to 20 rows, 20 by default, and never above match.max_results.
  v_limit := coalesce(p_limit, 20);
  if v_limit not between 1 and 20 then
    perform private.invalid_input('limit', '1_to_20');
  end if;
  v_limit := least(v_limit, (private.setting('match.max_results') #>> '{}')::integer);
  -- 10. The two limits of 08 §14.2. Nothing after this raises.
  perform private.rl_hit('search_trips', v_uid::text,
    (private.setting('limits.search_per_10min') #>> '{}')::integer, interval '10 minutes');
  perform private.rl_hit('search_trips', v_uid::text,
    (private.setting('limits.search_per_day') #>> '{}')::integer, interval '1 day');

  v_window_s := 60 * (private.setting('match.time_window_min') #>> '{}')::integer;
  v_expiry_min := (private.setting('request.expiry_before_departure') #>> '{}')::integer;
  v_radius_m := (private.setting('match.corridor_radius_m') #>> '{}')::integer;
  v_blocked := private.block_set(v_uid);
  v_stops_mode := private.setting('visibility.stops_before_acceptance') #>> '{}';
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'trip_id', m.id,
        'route_version', m.route_version,
        'direction', m.direction,
        'campus_id', m.campus_id,
        'departure_at', m.departure_at,
        'latest_arrival_at', m.latest_arrival_at,
        'seats_left', m.seats_total - m.seats_booked,
        'home_label', m.home_label,
        -- The weekly line of the person card: the weekdays of this trip's own active series, else null.
        'series_weekdays', private.series_weekdays(m.id),
        -- The line outside every stop circle (doc item 19 (f)): its parts, in order, each an encoded polyline.
        'route_parts', (select jsonb_agg(extensions.st_asencodedpolyline(g.geom, 5)
            order by extensions.st_linelocatepoint(m.route_line::extensions.geometry, extensions.st_startpoint(g.geom)), g.path)
          from extensions.st_dump(m.cut_line::extensions.geometry) as g),
        'driver', jsonb_build_object('first_name', d.first_name, 'last_name', d.last_name,
          'verified', private.is_verified(m.driver_id)),
        'est_detour_s', m.est_detour_s,
        'time_delta_s', m.dt_s::integer,
        'route_fraction', round(m.fraction::numeric, 4),
        'est_pickup_eta_at', case when v_to and m.route_duration_s is not null
          then m.departure_at + make_interval(secs => round(m.fraction * m.route_duration_s)) end,
        -- The start exact (S0-100) and the campus's public point; between them the pickups or drop-offs in the
        -- visibility mode (08 V-9); never an owner or a stop's times.
        'stops', coalesce((
            select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
              'point', case when s.point is not null then jsonb_build_object(
                'lat', extensions.st_y(s.point::extensions.geometry),
                'lng', extensions.st_x(s.point::extensions.geometry)) end))
            from public.trip_stops as s
            where s.trip_id = m.id and s.kind = 'origin' and s.status <> 'removed'), '[]')
          || private.stop_view(m.id, v_stops_mode)
          || coalesce((
            select jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
              'point', case when s.point is not null then jsonb_build_object(
                'lat', extensions.st_y(s.point::extensions.geometry),
                'lng', extensions.st_x(s.point::extensions.geometry)) end))
            from public.trip_stops as s
            where s.trip_id = m.id and s.kind = 'destination' and s.status <> 'removed'), '[]')
      ) order by m.est_detour_s, abs(m.dt_s), m.departure_at, m.id)
    from (
      select t.id, t.route_version, t.direction, t.campus_id, t.departure_at, t.latest_arrival_at, t.seats_total,
        t.seats_booked, t.home_label, t.route_line, k.cut_line, t.driver_id, t.route_duration_s, e.est_detour_s, e.dt_s, e.fraction
      from public.trips as t
      -- The discs: each circle stop_view shows in its area mode, 25 m wider (the margin covers the buffer's polygon
      -- and the polyline's rounding); null when the trip has none.
      cross join lateral (select extensions.st_union(extensions.st_buffer(
            extensions.st_setsrid(extensions.st_makepoint((a.x #>> '{centre,lng}')::double precision,
              (a.x #>> '{centre,lat}')::double precision), 4326)::extensions.geography,
            (a.x ->> 'radius_m')::double precision + 25)::extensions.geometry) as discs
          from jsonb_array_elements(private.stop_view(t.id, 'area')) as a (x)) as d
      -- The cut line: the route minus the discs, merged where it touches itself and kept in the route's direction.
      cross join lateral (select case when d.discs is null then t.route_line
          else extensions.st_linemerge(extensions.st_difference(t.route_line::extensions.geometry, d.discs), true)
            ::extensions.geography end as cut_line) as k
      -- Where along the whole line the cut line's point nearest the pin lies.
      cross join lateral (select extensions.st_linelocatepoint(t.route_line::extensions.geometry,
          extensions.st_closestpoint(k.cut_line::extensions.geometry, v_pin::extensions.geometry)) as f0) as f
      -- Every number of the row is measured on the cut line: the detour, and the fraction as the visible length
      -- before that point over the whole visible length, so no length hidden inside a circle shows (round 1).
      cross join lateral (select
          round(2 * extensions.st_distance(k.cut_line, v_pin) * 1.4 / 8.33)::integer as est_detour_s,
          extract(epoch from (case when v_to then t.latest_arrival_at else t.departure_at end) - v_needed) as dt_s,
          case when d.discs is null then f.f0
            else least(1, coalesce(extensions.st_length(extensions.st_difference(
                extensions.st_linesubstring(t.route_line::extensions.geometry, 0, f.f0), d.discs)::extensions.geography), 0)
              / nullif(extensions.st_length(k.cut_line), 0)) end as fraction
        ) as e
      -- E1 published and requestable; E2 the campus and the direction; E3 the time fit (the departure bound is
      -- redundant, so trips_search_idx serves it: a promise is 60 s to 3 h after its departure, the table's CHECK);
      -- E5 a free seat; E6 a route; E7 the corridor, on the whole line first (GiST) and then on the cut line; E8 not
      -- mine, not blocked either way, the driver active; and, fail closed, no removed or pointless pickup or drop-off
      -- (it has no circle, so the line through it could not be cut; nothing removes a stop yet).
      where t.status = 'scheduled'
        and t.departure_at > v_now + make_interval(mins => v_expiry_min)
        and t.campus_id = v_campus.id and t.direction = v_direction
        and t.departure_at between v_needed - make_interval(secs => v_window_s + case when v_to then 10800 else 0 end)
          and v_needed + make_interval(secs => v_window_s)
        and abs(extract(epoch from (case when v_to then t.latest_arrival_at else t.departure_at end) - v_needed))
          <= v_window_s
        and t.seats_booked < t.seats_total
        and t.route_line is not null
        and extensions.st_dwithin(t.route_line, v_pin, v_radius_m)
        and not extensions.st_isempty(k.cut_line::extensions.geometry)
        and extensions.st_dwithin(k.cut_line, v_pin, v_radius_m)
        and t.driver_id <> v_uid
        and not (t.driver_id = any (v_blocked))
        and private.is_active_member(t.driver_id)
        -- 04 E9 (B31 part 1b): no pending or accepted ride_requests row links the caller and this trip; a pending
        -- one past its expiry, not yet closed by the tick, no longer does (issue #202).
        and not exists (select 1 from public.ride_requests as rr
          where rr.trip_id = t.id and rr.passenger_id = v_uid
            and (rr.status = 'accepted' or (rr.status = 'pending' and rr.expires_at > v_now)))
        and not exists (select 1 from public.trip_stops as rs
          where rs.trip_id = t.id and rs.kind in ('pickup', 'dropoff') and (rs.status = 'removed' or rs.point is null))
      order by e.est_detour_s, abs(e.dt_s), t.departure_at, t.id
      limit v_limit) as m
    join public.profiles as d on d.id = m.driver_id), '[]');
end;
$$;
revoke all on function public.search_trips(text, uuid, double precision, double precision, date, time, integer)
  from public, anon, service_role;
grant execute on function public.search_trips(text, uuid, double precision, double precision, date, time, integer)
  to authenticated;
comment on function public.search_trips(text, uuid, double precision, double precision, date, time, integer) is
  'B30, B33, 03 §4.4: the trips to or from one campus a passenger can ask to join, ranked, at most 20, no driver id; the pickups and drop-offs as visibility.stops_before_acceptance says; the line only outside every stop circle (doc item 19 (f)); and series_weekdays, the weekdays of the trip''s own active series.';
