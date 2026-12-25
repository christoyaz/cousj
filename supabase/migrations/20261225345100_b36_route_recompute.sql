-- B36 part 5a (design 03 §3.7 "Removing a stop", §4.3, DL-2, DL-3; 04 §3.3.4): the database side of trip-quote's
-- `recompute` mode. A stop removal (cancel_booking, remove_passenger) leaves the route 'stale' and bumps its version;
-- nothing yet turned it fresh. Here:
--  1. private.store_trip_quote(p_quote, p_mode, p_states): the body of svc.store_edit_quote (20261222130000), moved
--     as it was with the mode and the trip states it accepts as arguments, so an edit quote and a recompute quote
--     are checked by one function. svc.store_edit_quote is re-created to call it with ('edit', scheduled): the
--     same answers, proven again by 40-edit-quote.
--  2. svc.store_recompute_quote(p_quote): the same shape for mode `recompute` on a scheduled or boarding trip (a
--     trip under way keeps its stale route; its stops have started). The quote's requester is the trip's driver:
--     the service acts for the trip, not for a member.
--  3. svc.apply_route_recompute(p_trip_id, p_quote_id): spends a recompute quote on the trip under its lock, only
--     when it is the quote of that trip, the route version is unchanged (T-ST-6: a stale quote is dropped, not an
--     error), the quote has not expired, the trip is scheduled or boarding and the quote's stops are the live
--     ones. A pending pickup is never planned before its promise (DL-2) and never more than
--     route.shift_notify_threshold_s after it (DL-3: such a move needs the driver's own edit, which tells the
--     passenger and lets them cancel for free); either case leaves the trip untouched. It writes the route line,
--     distance, duration, planned arrival, each pending stop's time and legs, route_status (ready, or estimated for a
--     straight-line quote), the dataset version and route_version + 1; promised_at, edit_seq and the passengers'
--     free-cancel dates stay as they were. It answers {applied, route_version} or {applied: false, reason}.
-- Its version (ledger: 20261225345100, given 25 Dec by the landing watch) sorts after main's newest at that time.
-- replaces: svc.store_edit_quote 20261222130000

create function private.store_trip_quote(p_quote jsonb, p_mode text, p_states text[]) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c_keys constant text[] := array['mode', 'trip_id', 'route_version', 'requested_by', 'inputs_hash', 'stops',
    'route_line', 'distance_m', 'duration_s', 'detour_m', 'detour_s', 'campus_eta_at', 'breaks_promise', 'late_by_s',
    'provider', 'osrm_dataset_version', 'estimated'];
  c_stop_keys constant text[] := array['seq', 'kind', 'stop_id', 'point', 'label', 'eta_at', 'leg_distance_m',
    'leg_duration_s'];
  -- A full ISO-8601 instant with its offset: a date alone, or a time without one, would be read in the session
  -- time zone (03 §1.5).
  c_offset constant text :=
    '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)$';
  c_uuid constant text := '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$';
  v_key text;
  v_trip public.trips;
  v_stop jsonb;
  v_seq integer := 0;
  v_n integer;
  v_live text[];
  v_kind text;
  v_prev timestamptz;
  v_eta timestamptz;
  v_campus_eta timestamptz;
  v_point extensions.geography;
  v_line extensions.geometry;
  v_row private.route_quotes;
begin
  if p_quote is null or jsonb_typeof(p_quote) <> 'object' then
    perform private.invalid_input('quote', 'object');
  end if;
  select k into v_key from jsonb_object_keys(p_quote) as k where k <> all (c_keys) order by k limit 1;
  if v_key is not null then
    perform private.invalid_input(v_key, 'unknown_key');
  end if;
  if jsonb_typeof(p_quote -> 'mode') is distinct from 'string' or p_quote ->> 'mode' <> p_mode then
    perform private.invalid_input('mode', p_mode);
  end if;
  if jsonb_typeof(p_quote -> 'inputs_hash') is distinct from 'string' or (p_quote ->> 'inputs_hash') !~ '^[0-9a-f]{64}$' then
    perform private.invalid_input('inputs_hash', 'sha256_hex');
  end if;
  if jsonb_typeof(p_quote -> 'requested_by') is distinct from 'string' or (p_quote ->> 'requested_by') !~* c_uuid then
    perform private.invalid_input('requested_by', 'uuid');
  end if;
  -- The distances and durations: whole, non-negative and below 10^9 (late_by_s only when sent).
  foreach v_key in array array['distance_m', 'duration_s', 'detour_m', 'detour_s', 'late_by_s'] loop
    if (v_key = 'late_by_s' and coalesce(jsonb_typeof(p_quote -> v_key), 'null') = 'null')
      or (jsonb_typeof(p_quote -> v_key) = 'number' and (p_quote ->> v_key) ~ '^[0-9]{1,9}$') then
      continue;
    end if;
    perform private.invalid_input(v_key, 'non_negative_integer');
  end loop;
  if coalesce(p_quote ->> 'provider', '') not in ('osrm', 'fallback') or jsonb_typeof(p_quote -> 'provider') <> 'string' then
    perform private.invalid_input('provider', 'osrm_or_fallback');
  end if;
  foreach v_key in array array['breaks_promise', 'estimated'] loop
    if coalesce(jsonb_typeof(p_quote -> v_key), 'null') not in ('null', 'boolean') then
      perform private.invalid_input(v_key, 'boolean');
    end if;
  end loop;
  if coalesce(jsonb_typeof(p_quote -> 'osrm_dataset_version'), 'null') <> 'null'
    and (jsonb_typeof(p_quote -> 'osrm_dataset_version') <> 'string'
      or (p_quote ->> 'osrm_dataset_version') !~ '^[A-Za-z0-9._:-]{1,64}$') then
    perform private.invalid_input('osrm_dataset_version', 'text_64');
  end if;
  begin
    if coalesce(jsonb_typeof(p_quote -> 'campus_eta_at'), 'null') <> 'null'
      and (jsonb_typeof(p_quote -> 'campus_eta_at') <> 'string' or (p_quote ->> 'campus_eta_at') !~ c_offset) then
      perform private.invalid_input('campus_eta_at', 'timestamp');
    end if;
    v_campus_eta := (p_quote ->> 'campus_eta_at')::timestamptz;
  exception when others then
    perform private.invalid_input('campus_eta_at', 'timestamp');
  end;

  -- The trip, at its current route version (a stale quote is never stored), open (p_states), and the quote's own driver's.
  if jsonb_typeof(p_quote -> 'trip_id') is distinct from 'string' or (p_quote ->> 'trip_id') !~* c_uuid then
    perform private.invalid_input('trip_id', 'uuid');
  end if;
  -- 03 §1.8: the trip's lock (level 3); FOR SHARE holds the route version until the quote is stored.
  select * into v_trip from public.trips as t where t.id = (p_quote ->> 'trip_id')::uuid for share;
  if not found then
    perform private.invalid_input('trip_id', 'unknown');
  end if;
  if jsonb_typeof(p_quote -> 'route_version') is distinct from 'number' or (p_quote ->> 'route_version') !~ '^[0-9]{1,9}$' then
    perform private.invalid_input('route_version', 'non_negative_integer');
  end if;
  if (p_quote ->> 'route_version')::integer <> v_trip.route_version then
    perform private.invalid_input('route_version', 'stale');
  end if;
  if v_trip.status::text <> all (p_states) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', p_states)::text,
      hint = 'errors.invalid_state';
  end if;
  if (p_quote ->> 'requested_by')::uuid is distinct from v_trip.driver_id then
    perform private.invalid_input('requested_by', 'trip_driver');
  end if;

  -- The stops: the trip's live ones, each by its id, in their order (03 §3.8 step 3: an edit never reorders), the
  -- ends first and last, the passengers' stops of the trip's one kind between them, each within 1 m of its own
  -- point (fail closed), times never going back, every leg given.
  if jsonb_typeof(p_quote -> 'stops') is distinct from 'array' then
    perform private.invalid_input('stops', 'origin_then_destination');
  end if;
  v_n := jsonb_array_length(p_quote -> 'stops');
  if v_n not between 2 and 6 then
    perform private.invalid_input('stops', 'origin_then_destination');
  end if;
  v_kind := case when v_trip.direction = 'to_campus' then 'pickup' else 'dropoff' end;
  v_live := array(select ts.id::text from public.trip_stops as ts
    where ts.trip_id = v_trip.id and ts.status <> 'removed' order by ts.seq);
  if array(select lower(s.x ->> 'stop_id') from jsonb_array_elements(p_quote -> 'stops') as s (x))
    is distinct from v_live then
    perform private.invalid_input('stops', 'existing_stops');
  end if;
  for v_stop in select s from jsonb_array_elements(p_quote -> 'stops') as s loop
    if jsonb_typeof(v_stop) <> 'object' or v_stop -> 'seq' is distinct from to_jsonb(v_seq)
      or exists (select 1 from jsonb_object_keys(v_stop) as k where k <> all (c_stop_keys)) then
      perform private.invalid_input('stops', 'keys');
    end if;
    if v_stop ->> 'kind' is distinct from (case when v_seq = 0 then 'origin' when v_seq = v_n - 1 then 'destination'
        else v_kind end) then
      perform private.invalid_input('stops', 'kind');
    end if;
    if (case when jsonb_typeof(v_stop -> 'point') is distinct from 'array' then true
      when jsonb_array_length(v_stop -> 'point') <> 2 then true
      when jsonb_typeof(v_stop -> 'point' -> 0) <> 'number' or jsonb_typeof(v_stop -> 'point' -> 1) <> 'number' then true
      else abs((v_stop -> 'point' ->> 0)::numeric) > 180 or abs((v_stop -> 'point' ->> 1)::numeric) > 90 end) then
      perform private.invalid_input('stops', 'lng_lat');
    end if;
    v_point := extensions.st_setsrid(extensions.st_makepoint((v_stop -> 'point' ->> 0)::float8,
      (v_stop -> 'point' ->> 1)::float8), 4326)::extensions.geography;
    if coalesce((select extensions.st_distance(v_point, ts.point) from public.trip_stops as ts
        where ts.id = (v_stop ->> 'stop_id')::uuid), 'Infinity') > 1 then
      perform private.invalid_input('stops', 'stop_point');
    end if;
    if jsonb_typeof(v_stop -> 'label') is distinct from 'string' or v_stop ->> 'label' = ''
      or not private.is_clean_text(v_stop ->> 'label', 120) then
      perform private.invalid_input('stops', 'label');
    end if;
    begin
      if jsonb_typeof(v_stop -> 'eta_at') is distinct from 'string' or (v_stop ->> 'eta_at') !~ c_offset then
        perform private.invalid_input('stops', 'eta_at');
      end if;
      v_eta := (v_stop ->> 'eta_at')::timestamptz;
      if v_prev is not null and v_eta < v_prev then
        perform private.invalid_input('stops', 'eta_at');
      end if;
      v_prev := v_eta;
    exception when others then
      perform private.invalid_input('stops', 'eta_at');
    end;
    foreach v_key in array array['leg_distance_m', 'leg_duration_s'] loop
      if (v_seq = 0 and coalesce(jsonb_typeof(v_stop -> v_key), 'null') <> 'null')
        or (v_seq > 0 and (jsonb_typeof(v_stop -> v_key) is distinct from 'number' or (v_stop ->> v_key) !~ '^[0-9]{1,9}$')) then
        perform private.invalid_input('stops', 'leg');
      end if;
    end loop;
    v_seq := v_seq + 1;
  end loop;

  -- The campus time is the destination's arrival to a campus and none from one: update_trip's late-risk check reads
  -- it, so a quote cannot contradict its own last stop.
  if v_campus_eta is distinct from (case when v_trip.direction = 'to_campus' then v_eta end) then
    perform private.invalid_input('campus_eta_at', 'last_stop');
  end if;

  -- The route line: a GeoJSON LineString of 2 to 10,000 points, with only `type` and `coordinates`, each position
  -- two JSON numbers (PostGIS would read null, true or a text as a number and honour a crs member).
  begin
    if (case when jsonb_typeof(p_quote -> 'route_line') is distinct from 'object' then false
      when (select array_agg(k order by k) from jsonb_object_keys(p_quote -> 'route_line') as k)
        is distinct from array['coordinates', 'type'] then false
      when p_quote #>> '{route_line,type}' is distinct from 'LineString' then false
      when jsonb_typeof(p_quote #> '{route_line,coordinates}') is distinct from 'array' then false
      when jsonb_path_exists(p_quote #> '{route_line,coordinates}',
        'strict $[*] ? (@.type() != "array" || @.size() != 2)') then false
      else not jsonb_path_exists(p_quote #> '{route_line,coordinates}', 'strict $[*][*] ? (@.type() != "number")')
      end) then
      v_line := extensions.st_setsrid(extensions.st_geomfromgeojson((p_quote -> 'route_line')::text), 4326);
    end if;
  exception when others then
    v_line := null;
  end;
  if v_line is null or extensions.st_npoints(v_line) not between 2 and 10000 or extensions.st_ndims(v_line) <> 2
    or abs(extensions.st_xmin(v_line)) > 180 or abs(extensions.st_xmax(v_line)) > 180
    or abs(extensions.st_ymin(v_line)) > 90 or abs(extensions.st_ymax(v_line)) > 90 then
    perform private.invalid_input('route_line', 'linestring');
  end if;

  insert into private.route_quotes (trip_id, route_version, mode, requested_by, inputs_hash, stops, route_line,
    distance_m, duration_s, detour_m, detour_s, campus_eta_at, breaks_promise, late_by_s, shifts, provider,
    osrm_dataset_version, estimated, expires_at)
  values (v_trip.id, v_trip.route_version, p_mode, (p_quote ->> 'requested_by')::uuid, p_quote ->> 'inputs_hash',
    p_quote -> 'stops', v_line::extensions.geography, (p_quote ->> 'distance_m')::integer,
    (p_quote ->> 'duration_s')::integer, (p_quote ->> 'detour_m')::integer, (p_quote ->> 'detour_s')::integer,
    v_campus_eta, coalesce((p_quote ->> 'breaks_promise')::boolean, false), (p_quote ->> 'late_by_s')::integer,
    '[]'::jsonb, p_quote ->> 'provider', p_quote ->> 'osrm_dataset_version',
    coalesce((p_quote ->> 'estimated')::boolean, false),
    now() + make_interval(mins => (private.setting('route.quote_ttl') #>> '{}')::integer))
  returning * into v_row;
  return jsonb_build_object('quote_id', v_row.id, 'expires_at', v_row.expires_at);
end;
$$;
revoke all on function private.store_trip_quote(jsonb, text, text[]) from public, anon, authenticated, service_role;
comment on function private.store_trip_quote(jsonb, text, text[]) is
  'B36, 03 §4.3: validates and stores an immutable edit or recompute route quote of the trip''s live stops; returns its id and expiry.';

-- svc.store_edit_quote keeps its signature and its answers: it is the helper with the edit mode on a scheduled trip.
create or replace function svc.store_edit_quote(p_quote jsonb) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select private.store_trip_quote(p_quote, 'edit', array['scheduled']) $$;
revoke all on function svc.store_edit_quote(jsonb) from public, anon, authenticated;
grant execute on function svc.store_edit_quote(jsonb) to service_role;
comment on function svc.store_edit_quote(jsonb) is
  'B36, 03 §4.3: validates and stores an immutable edit route quote computed by trip-quote; returns its id and expiry.';

create function svc.store_recompute_quote(p_quote jsonb) returns jsonb
language sql volatile security definer set search_path = ''
as $$ select private.store_trip_quote(p_quote, 'recompute', array['scheduled', 'boarding']) $$;
revoke all on function svc.store_recompute_quote(jsonb) from public, anon, authenticated;
grant execute on function svc.store_recompute_quote(jsonb) to service_role;
comment on function svc.store_recompute_quote(jsonb) is
  'B36, 03 §4.3: validates and stores an immutable recompute route quote of a scheduled or boarding trip; returns its id and expiry.';

create function svc.apply_route_recompute(p_trip_id uuid, p_quote_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_quote private.route_quotes;
  v_threshold constant integer := (private.setting('route.shift_notify_threshold_s') #>> '{}')::integer;
  v_arrival timestamptz;
  v_window_end timestamptz;
  v_grows boolean;
  v_stop jsonb;
begin
  -- 03 §1.8: the trip's lock (level 3), then its stops (level 7), each set in id order.
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if not found then
    perform private.not_found('trip_id');
  end if;
  select * into v_quote from private.route_quotes as q
  where q.id = p_quote_id and q.trip_id = p_trip_id and q.mode = 'recompute';
  if not found then
    perform private.not_found('quote_id');
  end if;
  if v_trip.status not in ('scheduled', 'boarding') then
    return jsonb_build_object('applied', false, 'reason', 'trip_not_open');
  end if;
  if v_quote.route_version <> v_trip.route_version then
    return jsonb_build_object('applied', false, 'reason', 'stale');
  end if;
  if v_quote.expires_at <= now() then
    return jsonb_build_object('applied', false, 'reason', 'expired');
  end if;
  -- An estimate does not replace an estimate: the route stays as it was until a real answer comes, and the open
  -- insert and edit quotes of the driver are not voided for nothing (04 §3.7).
  if (v_quote.estimated or v_quote.provider = 'fallback') and v_trip.route_status = 'estimated' then
    return jsonb_build_object('applied', false, 'reason', 'estimate_over_estimate');
  end if;
  -- The origin is the departure: a quote that starts anywhere else is not one for this trip (as check_edit_quote
  -- asks of an edit, here to within a second as publish allows; a missing time refuses too), and its stops would break the trip's own time checks.
  if coalesce(abs(extract(epoch from (v_quote.stops -> 0 ->> 'eta_at')::timestamptz - v_trip.departure_at)) >= 1, true) then
    return jsonb_build_object('applied', false, 'reason', 'origin');
  end if;
  v_arrival := (v_quote.stops -> -1 ->> 'eta_at')::timestamptz;
  -- 02: the overlap window ends 30 minutes after the promise, or after the planned arrival when there is none.
  v_window_end := coalesce(v_trip.latest_arrival_at, v_arrival) + interval '30 minutes';
  -- DL-18: a window that grows (a trip from a campus) must not reach into another trip of the driver, driven or
  -- held as a seat. 03 §1.8: the driver's lock (level 4) after the trip's (3) and before the stops' (7).
  v_grows := v_trip.latest_arrival_at is null and v_window_end > v_trip.window_end_at;
  if v_grows then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_trip.driver_id));
  end if;
  perform 1 from public.trip_stops as ts where ts.trip_id = p_trip_id order by ts.id for update;
  if array(select (s.x ->> 'stop_id')::uuid from jsonb_array_elements(v_quote.stops) as s (x))
    is distinct from array(select ts.id from public.trip_stops as ts
      where ts.trip_id = p_trip_id and ts.status <> 'removed' order by ts.seq) then
    return jsonb_build_object('applied', false, 'reason', 'stops');
  end if;
  -- DL-2: a pending pickup is never planned before its promise. DL-3: nor past it by more than the threshold.
  if exists (select 1 from public.trip_stops as ts
      join jsonb_array_elements(v_quote.stops) as q (x) on (q.x ->> 'stop_id')::uuid = ts.id
      where ts.status = 'pending' and ts.promised_at is not null and (q.x ->> 'eta_at')::timestamptz < ts.promised_at) then
    return jsonb_build_object('applied', false, 'reason', 'pickup_earlier');
  end if;
  if exists (select 1 from public.trip_stops as ts
      join jsonb_array_elements(v_quote.stops) as q (x) on (q.x ->> 'stop_id')::uuid = ts.id
      where ts.status = 'pending' and ts.promised_at is not null
        and (q.x ->> 'eta_at')::timestamptz > ts.promised_at + make_interval(secs => v_threshold)) then
    return jsonb_build_object('applied', false, 'reason', 'promise_later');
  end if;

  if v_grows and private.user_has_overlap(v_trip.driver_id, v_trip.departure_at, v_window_end, p_trip_id) then
    return jsonb_build_object('applied', false, 'reason', 'overlap');
  end if;
  begin
    update public.trips as t
    set route_line = v_quote.route_line, route_distance_m = v_quote.distance_m, route_duration_s = v_quote.duration_s,
      planned_arrival_at = v_arrival,
      window_end_at = case when t.latest_arrival_at is null then v_window_end else t.window_end_at end,
      route_status = case when v_quote.estimated or v_quote.provider = 'fallback' then 'estimated'::public.route_status
        else 'ready'::public.route_status end,
      osrm_dataset_version = v_quote.osrm_dataset_version, route_version = t.route_version + 1, updated_at = now()
    where t.id = p_trip_id
    returning * into v_trip;
    for v_stop in select q.x from jsonb_array_elements(v_quote.stops) as q (x) loop
      update public.trip_stops as ts
      set planned_eta_at = (v_stop ->> 'eta_at')::timestamptz,
        leg_distance_m = (v_stop ->> 'leg_distance_m')::integer, leg_duration_s = (v_stop ->> 'leg_duration_s')::integer
      where ts.id = (v_stop ->> 'stop_id')::uuid and ts.trip_id = p_trip_id and ts.status = 'pending';
    end loop;
  exception
    when exclusion_violation then
      -- The window of a trip from a campus moved into another of the driver's trips: left as it was, for the driver.
      return jsonb_build_object('applied', false, 'reason', 'overlap');
  end;
  perform private.broadcast('trip:' || p_trip_id::text, 'trip.updated',
    jsonb_build_object('trip_id', p_trip_id, 'edit_seq', v_trip.edit_seq, 'route_version', v_trip.route_version));
  return jsonb_build_object('applied', true, 'route_version', v_trip.route_version);
end;
$$;
revoke all on function svc.apply_route_recompute(uuid, uuid) from public, anon, authenticated;
grant execute on function svc.apply_route_recompute(uuid, uuid) to service_role;
comment on function svc.apply_route_recompute(uuid, uuid) is
  'B36, 03 §3.7, DL-2: applies a recompute quote to its trip when the route version is unchanged; a pickup never moves before its promise.';
