-- B32 part 5a (design 04 §2.3 and §2.6, the second batch form of `refine`: one trip, up to ten pins; 03 §4.3, §4.4; 08
-- V-3, V-9; student decision 17 Dec 2026): the database side of the driver's pin refine in trip-quote.
--  1. public.begin_pin_refine(p_trip_id, p_passenger_request_ids): the driver's own call, made by the function with the
--     member's token (PostgREST checks the token): an active member; the trip exists and the caller drives it (else
--     not_found, as an unknown trip: a pin refine never reveals someone else's trip); scheduled (invalid_state); one to
--     ten distinct ids; then the quote limit publish, insert and invite quotes count too (limits.quotes_per_min).
--     It answers {requested_by, trip_id}.
--  2. svc.refine_pins_context(p_caller, p_trip_id, p_passenger_request_ids): the function's read with the service key,
--     for the caller (1) named: the campus, the settings, the holidays, the one trip with its live stops (the driver's
--     own, exact: it knows where its riders wait) and, for each asked id, the pin, but only if search_passenger_requests
--     would list it for that trip (the same filters, read again since this comes in a later transaction), and only as
--     the CENTRE OF ITS V-9 AREA (private.point_area). Any other id is left out in silence.
--  The point of the pin is the whole security design: a driver sees a pin as an area (S0-96, 08 V-9), and `refine` gives
--  numbers measured from the pin (the detour, the new campus time). Measured from the true point, a driver with several
--  trips on different lines could compare them and narrow the pin below its area (the residual of the student decision
--  of 17 Dec 2026, decisions log B32 part 2 and part 4B). Measured from the centre of the area, which is the same for
--  every true point of the cell (private.point_area depends on the point's cell only), no number depends on anything a
--  driver cannot already see, however many trips it asks about. The ranking is slightly less exact than with true
--  points: that is the cost of the rule, said in the note. Nothing of a pin but its id and that centre leaves this
--  function: no name, label, note, time, passenger or true point.
--  No stored leg, route total, planned time or promise goes with the trip: the chain is recomputed from the points, as
--  for the search's refine (B30 part 1a).

create function public.begin_pin_refine(p_trip_id uuid, p_passenger_request_ids uuid[]) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_trip public.trips;
begin
  -- 1. An active member (03 §1.2).
  perform private.assert_active_member(v_uid);
  -- 2. The trip's driver; anyone else and an unknown trip are the same not_found.
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if v_trip.id is null or v_trip.driver_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  -- 3. One to ten distinct ids (match.refine_top_n is the ceiling, 04 §2.3).
  if p_passenger_request_ids is null or cardinality(p_passenger_request_ids) not between 1 and 10 then
    perform private.invalid_input('passenger_request_ids', 'one_to_ten');
  end if;
  if exists (select 1 from unnest(p_passenger_request_ids) as u (x) where u.x is null) then
    perform private.invalid_input('passenger_request_ids', 'uuid');
  end if;
  if (select count(distinct u.x) from unnest(p_passenger_request_ids) as u (x))
      <> cardinality(p_passenger_request_ids) then
    perform private.invalid_input('passenger_request_ids', 'distinct');
  end if;
  -- 4. The limit (03 §4.3), the counter the other quotes use. Nothing after this raises.
  perform private.rl_hit('trip_quote', v_uid::text,
    (private.setting('limits.quotes_per_min') #>> '{}')::integer, interval '1 minute');
  return jsonb_build_object('requested_by', v_uid, 'trip_id', v_trip.id);
end;
$$;
revoke all on function public.begin_pin_refine(uuid, uuid[]) from public, anon;
grant execute on function public.begin_pin_refine(uuid, uuid[]) to authenticated;
comment on function public.begin_pin_refine(uuid, uuid[]) is
  'B32, 04 §2.6: the trip''s driver starts a pin refine for one to ten pins; returns the caller and the trip.';

create function svc.refine_pins_context(p_caller uuid, p_trip_id uuid, p_passenger_request_ids uuid[]) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_now constant timestamptz := now();
  v_trip public.trips;
  v_campus public.campuses;
  v_to boolean;
  v_window_s integer;
  v_radius_m integer;
  v_blocked uuid[];
  v_live boolean;
  v_date date;
begin
  perform private.assert_active_member(p_caller);
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if v_trip.id is null or v_trip.driver_id is distinct from p_caller then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('status', v_trip.status)::text, hint = 'errors.invalid_state';
  end if;
  if p_passenger_request_ids is null or cardinality(p_passenger_request_ids) > 10 then
    perform private.invalid_input('passenger_request_ids', 'one_to_ten');
  end if;
  select * into v_campus from public.campuses as c where c.id = v_trip.campus_id;
  v_to := v_trip.direction = 'to_campus';
  v_window_s := 60 * (private.setting('match.time_window_min') #>> '{}')::integer;
  v_radius_m := (private.setting('match.corridor_radius_m') #>> '{}')::integer;
  v_blocked := private.block_set(p_caller);
  v_date := (v_trip.departure_at at time zone 'Asia/Beirut')::date;
  -- A trip with a live stop that has no point cannot be chained: it is left out, and so are its pins (fails closed).
  v_live := v_trip.route_line is not null and not exists (
    select 1 from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed' and s.point is null);

  return jsonb_build_object(
    'campus', jsonb_build_object(
      'point', jsonb_build_array(extensions.st_x(v_campus.location::extensions.geometry),
        extensions.st_y(v_campus.location::extensions.geometry)),
      'label', v_campus.short_name),
    'settings', jsonb_build_object(
      'tod_factors', private.setting('eta.tod_factors'),
      'slice_s', private.setting('eta.long_leg_slice_s'),
      'dwell_s', private.setting('trip.pickup_dwell_s'),
      'max_snap_m', private.setting('route.max_snap_m'),
      'min_distance_m', private.setting('route.min_distance_m'),
      'simplify_tolerance_m', private.setting('route.simplify_tolerance_m'),
      'dataset_version', private.setting('route.osrm_dataset_version'),
      'max_detour_s', private.setting('match.max_detour_s'),
      'detour_bucket_s', private.setting('match.detour_bucket_s')),
    'holidays', coalesce((
      select jsonb_agg(to_char(d.local_date, 'YYYY-MM-DD') order by d.local_date)
      from (select distinct h.local_date from public.holidays as h
        where h.campus_id is null and h.kind in ('public', 'usj')
          and h.local_date between v_date - 1 and v_date + 2) as d
    ), '[]'::jsonb),
    'trips', case when not v_live then '[]'::jsonb else jsonb_build_array(jsonb_build_object(
      'trip_id', v_trip.id,
      'route_version', v_trip.route_version,
      'direction', v_trip.direction,
      'departure_at', v_trip.departure_at,
      'latest_arrival_at', v_trip.latest_arrival_at,
      -- never the stored route or legs: the chain is recomputed from the points
      'route_distance_m', null,
      'route_duration_s', null,
      'stops', (
        select coalesce(jsonb_agg(jsonb_build_object(
            'id', s.id, 'seq', s.seq, 'kind', s.kind,
            'point', jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
              extensions.st_y(s.point::extensions.geometry)),
            'label', s.kind::text, 'planned_eta_at', null, 'promised_at', null,
            'leg_distance_m', null, 'leg_duration_s', null) order by s.seq), '[]'::jsonb)
        from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed'))) end,
    'pins', case when not v_live or v_trip.departure_at
        - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer) <= v_now
      then '[]'::jsonb else coalesce((
      -- The pins search_passenger_requests would list for this trip (its filters, in its words), among the ids asked, in
      -- the order asked; each as the centre of its V-9 area, never its point.
      select jsonb_agg(jsonb_build_object(
          'passenger_request_id', m.id,
          'point', jsonb_build_array((m.area #>> '{centre,lng}')::numeric, (m.area #>> '{centre,lat}')::numeric))
        order by m.pos)
      from (
        select p.id, min(i.pos) as pos, private.point_area(p.pin) as area
        from public.passenger_requests as p
        join unnest(p_passenger_request_ids) with ordinality as i (id, pos) on i.id = p.id
        cross join lateral (select extract(epoch from p.needed_at
            - (case when v_to then v_trip.latest_arrival_at else v_trip.departure_at end)) as dt_s) as e
        where p.status = 'open' and p.expires_at > v_now
          and p.campus_id = v_trip.campus_id and p.direction = v_trip.direction
          and p.local_date = v_trip.occurrence_date
          and abs(e.dt_s) <= v_window_s
          and extensions.st_dwithin(v_trip.route_line, p.pin, v_radius_m)
          and p.passenger_id <> p_caller
          and not (p.passenger_id = any (v_blocked))
          and private.is_active_member(p.passenger_id)
          and exists (select 1 from public.profile_private as pp
                      where pp.user_id = p.passenger_id and pp.accept_invites)
          and not exists (select 1 from public.ride_requests as r
                          where r.trip_id = v_trip.id and r.passenger_id = p.passenger_id
                            and r.status in ('pending', 'accepted')
                            and not (r.kind = 'invite' and r.status = 'pending' and r.passenger_request_id = p.id
                                     and r.driver_id = p_caller))
          and not exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
                          where b.passenger_id = p.passenger_id and b.status in ('confirmed', 'boarded')
                            and (b.trip_id = v_trip.id
                              or (t.direction = v_trip.direction
                                  and (t.departure_at at time zone 'Asia/Beirut')::date = v_date)
                              or tstzrange(t.departure_at, t.window_end_at)
                                && tstzrange(v_trip.departure_at, v_trip.window_end_at)))
        group by p.id, p.pin
      ) as m), '[]'::jsonb) end);
end;
$$;
revoke all on function svc.refine_pins_context(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function svc.refine_pins_context(uuid, uuid, uuid[]) to service_role;
comment on function svc.refine_pins_context(uuid, uuid, uuid[]) is
  'B32, 04 §2.6: trip-quote''s pin-refine read: the driver''s trip with its live stops and, for each asked pin the driver''s search lists, the centre of its V-9 area.';
