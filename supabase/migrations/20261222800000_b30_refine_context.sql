-- B30 part 1a (design 04 §2.3, 03 §4.4): the database side of trip-quote's `refine` mode, the search's refined ranking.
--  svc.refine_context(p_caller, p_campus_id, p_direction, p_pin_lat, p_pin_lng, p_trip_ids): the function's read with
--  the service key, made after public.begin_trip_quote(p_mode => 'pin') has checked the member's token, the campus,
--  the direction, the pin and the limit with the member's own call (`requested_by` is p_caller). It answers the
--  campus end, the settings and the holidays once, then, for each of at most ten trips, the live stops in order with
--  their stored legs and promises: only what the best-insertion computation needs.
--  A trip is in the answer only if the caller's own search_trips could show it (04 E1, E2, E5, E6, E7, E8, E9 and the
--  no-removed-stop rule; the time window and the 20-row cap are not repeated: the ids come from a search at another
--  time too). Any other id is left out without a word, so the call cannot be used to probe a trip the member cannot
--  see. The corridor is tested on the cut line as well, as search does, but that does NOT hide a stop: a pin inside a
--  circle can still pass a wide corridor, and this read hands the service the exact stops. What a member may read of
--  the result is the caller's duty: trip-quote's refine mode returns only a bucketed detour (04 §2.5, 08 V-9).
--  No label of a stop leaves the database (its label is its kind, a placeholder the shared reader needs); the points
--  and stop ids do, to the service only, and never go further.
-- Its version sorts after every migration on main or queued (ledger: ops/migration-versions.md).

create function svc.refine_context(
  p_caller uuid,
  p_campus_id uuid,
  p_direction text,
  p_pin_lat double precision,
  p_pin_lng double precision,
  p_trip_ids uuid[]
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_now constant timestamptz := now();
  v_campus public.campuses;
  v_pin extensions.geography;
  v_to boolean;
  v_radius_m integer;
  v_expiry_min integer;
  v_blocked uuid[];
  v_ids uuid[];
  v_first date;
  v_last date;
begin
  -- 1. An active member (the member call checked it; the read comes in a later transaction).
  perform private.assert_active_member(p_caller);
  -- 2. An active campus and a direction: a closed or missing campus is not_found (DL-18).
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  if p_direction is null or p_direction not in ('to_campus', 'from_campus') then
    perform private.invalid_input('direction', 'one_of');
  end if;
  v_to := p_direction = 'to_campus';
  -- 3. The pin, rounded to 5 decimals as search_trips rounds it.
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(round(p_pin_lng::numeric, 5)::double precision,
    round(p_pin_lat::numeric, 5)::double precision), 4326)::extensions.geography;
  -- 4. At most ten ids (match.refine_top_n's ceiling; 04 §2.3); a repeated id counts each time.
  if p_trip_ids is null or cardinality(p_trip_ids) > 10 then
    perform private.invalid_input('trip_ids', 'max_10');
  end if;
  v_radius_m := (private.setting('match.corridor_radius_m') #>> '{}')::integer;
  v_expiry_min := (private.setting('request.expiry_before_departure') #>> '{}')::integer;
  v_blocked := private.block_set(p_caller);

  -- 5. The trips the caller's search could show, in the order asked.
  select coalesce(array_agg(m.id order by m.pos), '{}'),
    min((m.departure_at at time zone 'Asia/Beirut')::date), max((m.departure_at at time zone 'Asia/Beirut')::date)
  into v_ids, v_first, v_last
  from (
    select t.id, t.departure_at, min(i.pos) as pos
    from public.trips as t
    join unnest(p_trip_ids) with ordinality as i (id, pos) on i.id = t.id
    cross join lateral (select extensions.st_union(extensions.st_buffer(
          extensions.st_setsrid(extensions.st_makepoint((a.x #>> '{centre,lng}')::double precision,
            (a.x #>> '{centre,lat}')::double precision), 4326)::extensions.geography,
          (a.x ->> 'radius_m')::double precision + 25)::extensions.geometry) as discs
        from jsonb_array_elements(private.stop_view(t.id, 'area')) as a (x)) as d
    cross join lateral (select case when d.discs is null then t.route_line
        else extensions.st_linemerge(extensions.st_difference(t.route_line::extensions.geometry, d.discs), true)
          ::extensions.geography end as cut_line) as k
    where t.status = 'scheduled'
      and t.departure_at > v_now + make_interval(mins => v_expiry_min)
      and t.campus_id = v_campus.id and t.direction = p_direction::public.trip_direction
      and t.seats_booked < t.seats_total
      and t.route_line is not null
      and extensions.st_dwithin(t.route_line, v_pin, v_radius_m)
      and not extensions.st_isempty(k.cut_line::extensions.geometry)
      and extensions.st_dwithin(k.cut_line, v_pin, v_radius_m)
      and t.driver_id <> p_caller
      and not (t.driver_id = any (v_blocked))
      and private.is_active_member(t.driver_id)
      and not exists (select 1 from public.ride_requests as rr
        where rr.trip_id = t.id and rr.passenger_id = p_caller
          and (rr.status = 'accepted' or (rr.status = 'pending' and rr.expires_at > v_now)))
      and not exists (select 1 from public.trip_stops as rs
        where rs.trip_id = t.id and rs.kind in ('pickup', 'dropoff') and (rs.status = 'removed' or rs.point is null))
    group by t.id, t.departure_at
  ) as m;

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
          and h.local_date between v_first - 1 and v_last + 2) as d
    ), '[]'::jsonb),
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object(
        'trip_id', t.id,
        'route_version', t.route_version,
        'direction', t.direction,
        'departure_at', t.departure_at,
        'latest_arrival_at', t.latest_arrival_at,
        'route_distance_m', t.route_distance_m,
        'route_duration_s', t.route_duration_s,
        'stops', (
          select coalesce(jsonb_agg(jsonb_build_object(
              'id', s.id, 'seq', s.seq, 'kind', s.kind,
              'point', jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
                extensions.st_y(s.point::extensions.geometry)),
              'label', s.kind::text, 'planned_eta_at', s.planned_eta_at, 'promised_at', s.promised_at,
              'leg_distance_m', s.leg_distance_m, 'leg_duration_s', s.leg_duration_s) order by s.seq), '[]'::jsonb)
          from public.trip_stops as s where s.trip_id = t.id and s.status <> 'removed')
      ) order by array_position(v_ids, t.id))
      from public.trips as t where t.id = any (v_ids)), '[]'::jsonb));
end;
$$;
revoke all on function svc.refine_context(uuid, uuid, text, double precision, double precision, uuid[])
  from public, anon, authenticated;
grant execute on function svc.refine_context(uuid, uuid, text, double precision, double precision, uuid[])
  to service_role;
comment on function svc.refine_context(uuid, uuid, text, double precision, double precision, uuid[]) is
  'B30, 04 §2.3: trip-quote''s refine read: the campus, settings and holidays, and the stops and legs of the visible trips among at most ten.';
