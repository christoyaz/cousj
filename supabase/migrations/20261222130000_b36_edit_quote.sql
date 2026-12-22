-- B36 part 3c (design 03 §3.7, §3.8, §4.3; 02 §6.3.5; 04 §3.3): the database side of the trip-quote Edge Function's
-- `edit` mode, the driver's quote for moving a scheduled trip's departure (05 M30). update_trip already takes the
-- quote (20261216005000: private.check_edit_quote); nothing stored one yet.
--  1. public.begin_edit_quote(p_trip_id): the member's own call, made by the function with the member's token, so
--     PostgREST checks the token and the caller is auth.uid(): an active member (account_inactive), the trip's
--     driver (anyone else gets not_found, as the insert quote's), the trip scheduled (invalid_state), then the
--     30-a-minute limit that publish and insert quotes count too. It answers only {requested_by, trip_id}.
--  2. svc.edit_quote_context(p_trip_id, p_departure_at): the function's read with the service key, after (1): the
--     trip, its live stops in order with their legs, and svc.quote_context's campus end, settings and holidays
--     around the NEW departure. The same trip rules as (1), since the read comes in a later transaction; the campus
--     is read here (an inactive one is not_found), after (1) has spent the limit.
--  3. svc.store_edit_quote(p_quote): validates and stores an immutable `edit` quote. svc.store_route_quote is not
--     widened for it: an edit quote has no request, no pin and no new stop, so it has its own, smaller shape (the
--     trip's live stops, each by its id, in order); check_edit_quote still decides at commit (L11). It does not
--     move the trip's route version.
-- Its version sorts after every migration on main or queued (ledger: 20261222130000).

create function public.begin_edit_quote(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_trip public.trips;
begin
  -- 1. An active member (03 §1.2).
  perform private.assert_active_member(v_uid);
  -- 2. The trip's driver: anyone else, and a missing trip, get not_found (03 §1.3).
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if v_trip.id is null or v_trip.driver_id is distinct from v_uid then
    perform private.not_found('trip_id');
  end if;
  -- 3. Only a scheduled trip has a departure to move (03 §3.8's table).
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  -- 4. The limit (03 §4.3), the counter publish quotes use. Nothing after this raises.
  perform private.rl_hit('trip_quote', v_uid::text,
    (private.setting('limits.quotes_per_min') #>> '{}')::integer, interval '1 minute');
  return jsonb_build_object('requested_by', v_uid, 'trip_id', v_trip.id);
end;
$$;
revoke all on function public.begin_edit_quote(uuid) from public, anon;
grant execute on function public.begin_edit_quote(uuid) to authenticated;
comment on function public.begin_edit_quote(uuid) is
  'B36, 03 §4.3: the trip''s driver starts an edit quote for a scheduled trip; returns the caller''s id and the trip.';

create function svc.edit_quote_context(p_trip_id uuid, p_departure_at timestamptz) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_ctx jsonb;
begin
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  -- The campus end, the settings and the holidays around the NEW departure (an empty one is quote_context's
  -- invalid_input); the driver's pin is the trip's own.
  v_ctx := svc.quote_context(v_trip.campus_id, extensions.st_y(v_trip.home_pin::extensions.geometry),
    extensions.st_x(v_trip.home_pin::extensions.geometry), p_departure_at) - 'home_label';
  return v_ctx || jsonb_build_object(
    'trip_id', v_trip.id,
    'route_version', v_trip.route_version,
    'direction', v_trip.direction,
    'departure_at', v_trip.departure_at,
    'latest_arrival_at', v_trip.latest_arrival_at,
    'route_distance_m', v_trip.route_distance_m,
    'route_duration_s', v_trip.route_duration_s,
    'stops', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'seq', s.seq, 'kind', s.kind,
          'point', jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
            extensions.st_y(s.point::extensions.geometry)),
          'label', s.label, 'planned_eta_at', s.planned_eta_at, 'promised_at', s.promised_at,
          'leg_distance_m', s.leg_distance_m, 'leg_duration_s', s.leg_duration_s) order by s.seq), '[]'::jsonb)
      from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed'));
end;
$$;
revoke all on function svc.edit_quote_context(uuid, timestamptz) from public, anon, authenticated;
grant execute on function svc.edit_quote_context(uuid, timestamptz) to service_role;
comment on function svc.edit_quote_context(uuid, timestamptz) is
  'B36, 03 §4.3: trip-quote''s edit read: the trip, its live stops and legs, the context around the new departure.';

create function svc.store_edit_quote(p_quote jsonb) returns jsonb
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
  if jsonb_typeof(p_quote -> 'mode') is distinct from 'string' or p_quote ->> 'mode' <> 'edit' then
    perform private.invalid_input('mode', 'edit');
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

  -- The trip, at its current route version (a stale quote is never stored), scheduled, and the quote's own driver's.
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
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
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
  values (v_trip.id, v_trip.route_version, 'edit', (p_quote ->> 'requested_by')::uuid, p_quote ->> 'inputs_hash',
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
revoke all on function svc.store_edit_quote(jsonb) from public, anon, authenticated;
grant execute on function svc.store_edit_quote(jsonb) to service_role;
comment on function svc.store_edit_quote(jsonb) is
  'B36, 03 §4.3: validates and stores an immutable edit route quote computed by trip-quote; returns its id and expiry.';
