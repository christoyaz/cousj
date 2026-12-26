-- B76 (05 M23, M29, M32 and P1; 03 §3.14): ratings and reliability on the reads that show a member before the
-- card is opened. A search row's driver (a prospect's card is built from it, with no server call) and the other
-- member of a pending request gain what private.card_ratings gives: nothing while features.ratings is off, else
-- the counts and the grouped public average. A closed request shows the name alone. Each function is re-created
-- from its newest text (b31, b32 invite boxes, b30 search after cancel) with that one addition; grants and
-- comments are restated unchanged.
-- replaces: public.get_ride_request 20261128220000
-- replaces: public.list_ride_requests 20261224152000
-- replaces: public.search_trips 20261223400000

create or replace function public.get_ride_request(p_request_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.ride_requests;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.ride_requests as r where r.id = p_request_id;
  if not found or (v.passenger_id is distinct from v_uid and v.driver_id is distinct from v_uid)
    or private.is_blocked_between(v_uid, case when v.passenger_id = v_uid then v.driver_id else v.passenger_id end) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;
  return jsonb_build_object(
    'id', v.id, 'kind', v.kind, 'status', v.status, 'scope', v.scope,
    'created_at', v.created_at, 'expires_at', v.expires_at, 'decided_at', v.decided_at,
    'closed_reason', v.closed_reason, 'note', v.note,
    'pickup', jsonb_build_object('label', v.pickup_label,
      'point', case when v.pickup_point is not null then jsonb_build_object(
        'lat', extensions.st_y(v.pickup_point::extensions.geometry),
        'lng', extensions.st_x(v.pickup_point::extensions.geometry)) end),
    'other_member', case when v.status = 'pending' or v.decided_at > now() - interval '168 hours'
      then private.person(v_uid, case when v.passenger_id = v_uid then v.driver_id else v.passenger_id end)
        -- B76: counts and average while the request waits (null || anything stays null).
        || case when v.status = 'pending' then private.card_ratings(
          case when v.passenger_id = v_uid then v.driver_id else v.passenger_id end, now()) else '{}'::jsonb end end,
    'trip', private.request_trip(v.trip_id));
end;
$$;
revoke all on function public.get_ride_request(uuid) from public, anon, service_role;
grant execute on function public.get_ride_request(uuid) to authenticated;
comment on function public.get_ride_request(uuid) is
  'B31, 05 M29: a seat request, to its passenger or its driver; the other member as a name and the verified mark.';

create or replace function public.list_ride_requests(p_box text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
begin
  perform private.assert_active_member(v_uid);
  if p_box is null or p_box not in ('to_answer', 'sent', 'history') then
    perform private.invalid_input('box', 'one_of');
  end if;
  return coalesce((
    select jsonb_agg(x.v order by x.at desc, x.id)
    from (
      select r.id, coalesce(case when p_box = 'history' then r.decided_at end, r.created_at) as at,
        jsonb_build_object(
          'id', r.id, 'kind', r.kind, 'status', r.status,
          'role', case when r.driver_id = v_uid then 'driver' else 'passenger' end,
          'created_at', r.created_at, 'expires_at', r.expires_at, 'decided_at', r.decided_at,
          'closed_reason', r.closed_reason, 'note', r.note, 'pickup_label', r.pickup_label,
          'other_member', private.person(v_uid, case when r.driver_id = v_uid then r.passenger_id else r.driver_id end)
            || case when r.status = 'pending' then private.card_ratings(
              case when r.driver_id = v_uid then r.passenger_id else r.driver_id end, v_now) else '{}'::jsonb end,
          'trip', private.request_trip(r.trip_id)) as v
      from public.ride_requests as r
      where case p_box
          -- A request waits for the trip's driver, an invite for its passenger.
          when 'to_answer' then (case r.kind when 'invite' then r.passenger_id else r.driver_id end) = v_uid
            and r.status = 'pending' and r.expires_at > v_now
          when 'sent' then (case r.kind when 'invite' then r.driver_id else r.passenger_id end) = v_uid
            and r.status = 'pending' and r.expires_at > v_now
          else (r.driver_id = v_uid or r.passenger_id = v_uid) and r.status <> 'pending'
            and r.decided_at > v_now - interval '168 hours'
        end
        and not private.is_blocked_between(v_uid,
          case when r.driver_id = v_uid then r.passenger_id else r.driver_id end)
      order by coalesce(case when p_box = 'history' then r.decided_at end, r.created_at) desc, r.id
      limit 50
    ) as x), '[]');
end;
$$;
revoke all on function public.list_ride_requests(text) from public, anon, service_role;
grant execute on function public.list_ride_requests(text) to authenticated;
comment on function public.list_ride_requests(text) is
  'B31, B32, 05 M13: the caller''s Requests boxes, seat requests and invites: to answer, sent and history (7 days).';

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
          'verified', private.is_verified(m.driver_id)) || private.card_ratings(m.driver_id, v_now),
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
        t.seats_booked, t.home_label, l.line as route_line, k.cut_line, t.driver_id, -- A stale route's stored times include the removed stop, and base_duration_s is not rewritten by a pin edit:
        -- the time is the straight line's length, at the speed the detour estimate uses, and never more than the
        -- promised arrival allows (to a campus; from a campus there is no promise, and least() skips the null).
        case when t.route_status = 'stale' then least(round(extensions.st_length(l.line) * 1.4 / 8.33)::integer,
            extract(epoch from t.latest_arrival_at - t.departure_at)::integer)
          else t.route_duration_s end as route_duration_s,
        e.est_detour_s, e.dt_s, e.fraction
      from public.trips as t
      -- The line and the drive time search works from. A cancelled, blocked or removed seat leaves the route 'stale':
      -- the stored line and time still run through that rider's stop until the route is made again (03 §3.7), so the
      -- straight line between the trip's two ends stands in (04 §3.7, an estimate).
      cross join lateral (select
          case when t.route_status = 'stale' then extensions.st_makeline(
              (case when v_to then t.home_pin else v_campus.location end)::extensions.geometry,
              (case when v_to then v_campus.location else t.home_pin end)::extensions.geometry)::extensions.geography
            else t.route_line end as line) as l
      -- The discs: each circle stop_view shows in its area mode, 25 m wider (the margin covers the buffer's polygon
      -- and the polyline's rounding); null when the trip has none.
      cross join lateral (select extensions.st_union(extensions.st_buffer(
            extensions.st_setsrid(extensions.st_makepoint((a.x #>> '{centre,lng}')::double precision,
              (a.x #>> '{centre,lat}')::double precision), 4326)::extensions.geography,
            (a.x ->> 'radius_m')::double precision + 25)::extensions.geometry) as discs
          from jsonb_array_elements(private.stop_view(t.id, 'area')) as a (x)) as d
      -- The cut line: the route minus the discs, merged where it touches itself and kept in the route's direction.
      cross join lateral (select case when d.discs is null then l.line
          else extensions.st_linemerge(extensions.st_difference(l.line::extensions.geometry, d.discs), true)
            ::extensions.geography end as cut_line) as k
      -- Where along the whole line the cut line's point nearest the pin lies.
      cross join lateral (select extensions.st_linelocatepoint(l.line::extensions.geometry,
          extensions.st_closestpoint(k.cut_line::extensions.geometry, v_pin::extensions.geometry)) as f0) as f
      -- Every number of the row is measured on the cut line: the detour, and the fraction as the visible length
      -- before that point over the whole visible length, so no length hidden inside a circle shows (round 1).
      cross join lateral (select
          round(2 * extensions.st_distance(k.cut_line, v_pin) * 1.4 / 8.33)::integer as est_detour_s,
          extract(epoch from (case when v_to then t.latest_arrival_at else t.departure_at end) - v_needed) as dt_s,
          case when d.discs is null then f.f0
            else least(1, coalesce(extensions.st_length(extensions.st_difference(
                extensions.st_linesubstring(l.line::extensions.geometry, 0, f.f0), d.discs)::extensions.geography), 0)
              / nullif(extensions.st_length(k.cut_line), 0)) end as fraction
        ) as e
      -- E1 published and requestable; E2 the campus and the direction; E3 the time fit (the departure bound is
      -- redundant, so trips_search_idx serves it: a promise is 60 s to 3 h after its departure, the table's CHECK);
      -- E5 a free seat; E6 a route; E7 the corridor, on the whole line first (GiST) and then on the cut line; E8 not
      -- mine, not blocked either way, the driver active; and, fail closed, no live pickup or drop-off without a
      -- point (it has no circle, so the line through it could not be cut). A removed stop is in no line used here.
      where t.status = 'scheduled'
        and t.departure_at > v_now + make_interval(mins => v_expiry_min)
        and t.campus_id = v_campus.id and t.direction = v_direction
        and t.departure_at between v_needed - make_interval(secs => v_window_s + case when v_to then 10800 else 0 end)
          and v_needed + make_interval(secs => v_window_s)
        and abs(extract(epoch from (case when v_to then t.latest_arrival_at else t.departure_at end) - v_needed))
          <= v_window_s
        and t.seats_booked < t.seats_total
        and t.route_line is not null
        -- the whole-line prefilter (GiST) is skipped for a stale route, so the old line decides nothing
        and (t.route_status = 'stale' or extensions.st_dwithin(t.route_line, v_pin, v_radius_m))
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
          where rs.trip_id = t.id and rs.kind in ('pickup', 'dropoff') and rs.status <> 'removed' and rs.point is null)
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
  'B30, B33, 03 §4.4: the trips to or from one campus a passenger can ask to join, ranked, at most 20, no driver id; the pickups and drop-offs as visibility.stops_before_acceptance says; the line only outside every stop circle (doc item 19 (f)), and the straight line between the two ends while the route is stale; and series_weekdays, the weekdays of the trip''s own active series.';
