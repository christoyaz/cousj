-- B36 pin edit, part 1 (design 03 §3.8, §4.3; 04 §3.3.2 step 6, §3.3.3; 05 M30): the database side of an edit quote
-- that moves the driver's pin. Nothing could move a pin before: trip-quote's edit mode only quoted the stored stops, so
-- update_trip's pin patch had no quote to spend, and update_trip_core never wrote trips.base_distance_m and
-- base_duration_s, which the price distance, the detour baseline and peak_applied read (their triggers fire on
-- base_distance_m, base_duration_s and home_pin). Here:
--  1. private.store_trip_quote (the body of svc.store_edit_quote and svc.store_recompute_quote): an EDIT quote may put
--     the driver's end (the start to a campus, the last stop from it) anywhere, and then carries base_distance_m and
--     base_duration_s (both, whole numbers); a quote whose end did not move carries neither; every other stop stays
--     within 1 m of its own point, and a recompute quote moves none and takes no base keys. The stored quote keeps
--     the two numbers in private.route_quotes, which has the columns since the publish quote.
--  2. private.update_trip_core: a pin moved by more than a metre needs a quote with its base route (else
--     invalid_input p_route_quote_id quote_mismatch) and writes both numbers onto the trip with the pin and the
--     route; an edit of the departure or the promise alone leaves them as they were.
-- The seat price thread's triggers (trips_peak_applied, trips_lock_reprice) follow the two columns; a hold is never
-- raised (03 §3.8 step 6). No new function, no grant change. Its version is a draft until it lands.
-- replaces: private.store_trip_quote 20261225345100
-- replaces: private.update_trip_core 20261225352300

create or replace function private.store_trip_quote(p_quote jsonb, p_mode text, p_states text[]) returns jsonb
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
  -- 04 §3.3.3: an edit quote that moves the driver's end carries the base route of the new pin.
  c_base constant text[] := array['base_distance_m', 'base_duration_s'];
  v_moved boolean := false;
begin
  if p_quote is null or jsonb_typeof(p_quote) <> 'object' then
    perform private.invalid_input('quote', 'object');
  end if;
  select k into v_key from jsonb_object_keys(p_quote) as k
  where k <> all (c_keys) and not (p_mode = 'edit' and k = any (c_base)) order by k limit 1;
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
      -- Only an edit quote may move one stop, the driver's end (the start to a campus, the last stop from it): the
      -- new pin, checked again by check_edit_quote against update_trip's own pin and by its area rules.
      if p_mode = 'edit' and v_seq = (case when v_trip.direction = 'to_campus' then 0 else v_n - 1 end) then
        v_moved := true;
      else
        perform private.invalid_input('stops', 'stop_point');
      end if;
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

  -- The base route (04 §3.3.3): given, whole and non-negative, with a moved end, and never without one.
  foreach v_key in array c_base loop
    if v_moved then
      if coalesce(jsonb_typeof(p_quote -> v_key), 'null') = 'null' then
        perform private.invalid_input(v_key, 'required');
      elsif jsonb_typeof(p_quote -> v_key) <> 'number' or (p_quote ->> v_key) !~ '^[0-9]{1,9}$' then
        perform private.invalid_input(v_key, 'non_negative_integer');
      end if;
    elsif coalesce(jsonb_typeof(p_quote -> v_key), 'null') <> 'null' then
      perform private.invalid_input(v_key, 'unexpected');
    end if;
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
    base_distance_m, base_duration_s, osrm_dataset_version, estimated, expires_at)
  values (v_trip.id, v_trip.route_version, p_mode, (p_quote ->> 'requested_by')::uuid, p_quote ->> 'inputs_hash',
    p_quote -> 'stops', v_line::extensions.geography, (p_quote ->> 'distance_m')::integer,
    (p_quote ->> 'duration_s')::integer, (p_quote ->> 'detour_m')::integer, (p_quote ->> 'detour_s')::integer,
    v_campus_eta, coalesce((p_quote ->> 'breaks_promise')::boolean, false), (p_quote ->> 'late_by_s')::integer,
    '[]'::jsonb, p_quote ->> 'provider', (p_quote ->> 'base_distance_m')::integer,
    (p_quote ->> 'base_duration_s')::integer, p_quote ->> 'osrm_dataset_version',
    coalesce((p_quote ->> 'estimated')::boolean, false),
    now() + make_interval(mins => (private.setting('route.quote_ttl') #>> '{}')::integer))
  returning * into v_row;
  return jsonb_build_object('quote_id', v_row.id, 'expires_at', v_row.expires_at);
end;
$$;
revoke all on function private.store_trip_quote(jsonb, text, text[]) from public, anon, authenticated, service_role;
comment on function private.store_trip_quote(jsonb, text, text[]) is
  'B36, 03 §4.3: validates and stores an immutable edit or recompute route quote of the trip''s live stops (an edit quote may move the driver''s end, with the base route of the new pin, 04 §3.3.3); returns its id and expiry.';

create or replace function private.update_trip_core(p_trip_id uuid, p_driver uuid, p_patch jsonb, p_quote_id uuid,
  p_ack_late_risk boolean, p_operation text, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_quote private.route_quotes;
  v_key text;
  v_fields jsonb := '{}'::jsonb;
  v_seats numeric;
  v_car uuid;
  v_price_mode public.price_mode;
  v_price_cap bigint;
  v_notes text;
  v_seq integer;
  v_changed text;
  v_told uuid[] := '{}'::uuid[];
  v_uid uuid;
  v_ctx jsonb;
  v_quoted boolean;
  v_to boolean;
  v_dep timestamptz;
  v_latest timestamptz;
  v_lat double precision;
  v_lng double precision;
  v_pin extensions.geography;
  v_pin_far boolean := false;
  v_label text;
  v_area jsonb;
  v_km double precision;
  v_lead integer;
  v_start time;
  v_end time;
  v_local timestamp;
  v_latest_local timestamp;
  v_span_s integer;
  v_drive_s integer;
  v_arrival timestamptz;
  v_campus_eta timestamptz;
  v_window_end timestamptz;
  v_moved_m integer;
  v_threshold integer;
  v_shifted jsonb := '[]'::jsonb;
  v_stop jsonb;
  v_constraint text;
  v record;
begin
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then
    perform private.invalid_input('patch', 'object');
  end if;
  for v_key in select k from jsonb_object_keys(p_patch) as k order by k loop
    if v_key not in ('departure_at', 'latest_arrival_at', 'pin', 'seats_total', 'notes', 'price_mode',
      'price_cap_minor', 'vehicle_id', 'instant_booking') then
      perform private.invalid_input('patch', 'unknown_key');
    end if;
  end loop;
  -- X7 brings its key, behind its flag; X3's are read below.
  for v_key in select k from jsonb_object_keys(p_patch) as k order by k loop
    if v_key = 'instant_booking' then
      perform private.invalid_input(v_key, 'not_available');
    end if;
  end loop;
  v_quoted := p_patch ?| array['departure_at', 'latest_arrival_at', 'pin'];

  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if not found or v_trip.driver_id is distinct from p_driver then
    perform private.not_found('trip_id');
  end if;
  v_to := v_trip.direction = 'to_campus';

  -- X1 (03 §3.8): the car, or none, while the trip is scheduled.
  if p_patch ? 'vehicle_id' then
    if not private.feature('vehicles') then
      perform private.invalid_input('vehicle_id', 'not_available');
    end if;
    if jsonb_typeof(p_patch -> 'vehicle_id') <> 'null' then
      if jsonb_typeof(p_patch -> 'vehicle_id') <> 'string'
        or not pg_catalog.pg_input_is_valid(p_patch ->> 'vehicle_id', 'uuid') then
        perform private.invalid_input('vehicle_id', 'not_found');
      end if;
      v_car := (p_patch ->> 'vehicle_id')::uuid;
    end if;
    if v_trip.status <> 'scheduled' then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('field', 'vehicle_id', 'state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    -- 03 §1.8 level 4, after the trip: delete_vehicle holds it too, so the car cannot be removed meanwhile.
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', p_driver));
    perform private.assert_own_car(p_driver, v_car);
    if v_car is distinct from v_trip.vehicle_id then
      v_fields := v_fields || jsonb_build_object('vehicle_id', jsonb_build_array(v_trip.vehicle_id, v_car));
    end if;
  end if;

  -- X3 (03 §3.8): the price choice, lower only, while the trip is scheduled or boarding.
  if p_patch ?| array['price_mode', 'price_cap_minor'] then
    select o.o_mode, o.o_cap into v_price_mode, v_price_cap
    from private.patch_price(p_patch, v_trip.price_mode, v_trip.price_cap_minor) as o;
    if v_trip.status not in ('scheduled', 'boarding') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('field', 'price_mode', 'state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    if v_price_mode is distinct from v_trip.price_mode then
      v_fields := v_fields || jsonb_build_object('price_mode', jsonb_build_array(v_trip.price_mode, v_price_mode));
    end if;
    if v_price_cap is distinct from v_trip.price_cap_minor then
      v_fields := v_fields || jsonb_build_object('price_cap_minor',
        jsonb_build_array(v_trip.price_cap_minor, v_price_cap));
    end if;
  end if;

  if p_patch ? 'seats_total' then
    if jsonb_typeof(p_patch -> 'seats_total') <> 'number' then
      perform private.invalid_input('seats_total', 'seats_1_to_4');
    end if;
    v_seats := (p_patch ->> 'seats_total')::numeric;
    if v_seats <> trunc(v_seats) or v_seats not between 1 and 4 then
      perform private.invalid_input('seats_total', 'seats_1_to_4');
    end if;
    if v_trip.status = 'scheduled' then
      if v_seats < v_trip.seats_booked then
        perform private.invalid_input('seats_total', 'seats_below_booked');
      end if;
    elsif v_trip.status <> 'boarding' or v_seats < v_trip.seats_total then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('field', 'seats_total', 'state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    if v_seats <> v_trip.seats_total then
      v_fields := v_fields || jsonb_build_object('seats_total', jsonb_build_array(v_trip.seats_total, v_seats::integer));
    end if;
  end if;
  if p_patch ? 'notes' then
    if jsonb_typeof(p_patch -> 'notes') not in ('string', 'null') then
      perform private.invalid_input('notes', 'text');
    end if;
    if v_trip.status not in ('scheduled', 'boarding') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('field', 'notes', 'state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    v_notes := nullif(private.clean_text(p_patch ->> 'notes', true), '');
    if char_length(v_notes) > 300 then
      perform private.invalid_input('notes', 'max_length');
    end if;
    if v_notes is distinct from v_trip.notes then
      v_fields := v_fields || jsonb_build_object('notes', jsonb_build_array(v_trip.notes, v_notes));
    end if;
  end if;

  -- The quote-carrying fields (03 §3.8's table): scheduled only, the values as publish_trip checks them, before the
  -- quote is read; then the quote; then the promise, which needs the quote's drive.
  if v_quoted then
    if v_trip.status <> 'scheduled' then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('field', (select k from jsonb_object_keys(p_patch) as k
          where k in ('departure_at', 'latest_arrival_at', 'pin') order by k limit 1), 'state', v_trip.status)::text,
        hint = 'errors.invalid_state';
    end if;
    v_dep := v_trip.departure_at;
    v_latest := v_trip.latest_arrival_at;
    v_pin := v_trip.home_pin;
    v_label := v_trip.home_label;
    if p_patch ? 'departure_at' then
      v_dep := private.patch_instant(p_patch -> 'departure_at', 'departure_at');
    end if;
    if p_patch ? 'latest_arrival_at' then
      if not v_to then
        if jsonb_typeof(p_patch -> 'latest_arrival_at') is distinct from 'null' then
          perform private.invalid_input('latest_arrival_at', 'from_campus_has_no_promise');
        end if;
      elsif jsonb_typeof(p_patch -> 'latest_arrival_at') = 'null' then
        perform private.invalid_input('latest_arrival_at', 'required');
      else
        v_latest := private.patch_instant(p_patch -> 'latest_arrival_at', 'latest_arrival_at');
      end if;
    end if;
    if p_patch ? 'pin' then
      if jsonb_typeof(p_patch -> 'pin') is distinct from 'object'
        or jsonb_typeof(p_patch -> 'pin' -> 'lat') is distinct from 'number'
        or jsonb_typeof(p_patch -> 'pin' -> 'lng') is distinct from 'number'
        or not ((p_patch -> 'pin' ->> 'lat')::double precision between -90 and 90)
        or not ((p_patch -> 'pin' ->> 'lng')::double precision between -180 and 180) then
        perform private.invalid_input('pin', 'lat_lng');
      end if;
      if jsonb_typeof(p_patch -> 'pin' -> 'label') not in ('string', 'null') then
        perform private.invalid_input('pin_label', 'text');
      end if;
      -- 02 §1.2, 04 §1.1: rounded to 5 decimals (about 1 m) before the point is built.
      v_lat := round((p_patch -> 'pin' ->> 'lat')::numeric, 5)::double precision;
      v_lng := round((p_patch -> 'pin' ->> 'lng')::numeric, 5)::double precision;
      v_pin := extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography;
      if p_patch -> 'pin' ? 'label' then
        v_label := nullif(private.clean_text(p_patch -> 'pin' ->> 'label'), '');
        if char_length(v_label) > 80 then
          perform private.invalid_input('pin_label', 'max_length');
        end if;
      end if;
      -- 04 E11: inside Lebanon's box, and trip.pin_distance_km from the campus's point.
      if not (v_lng between 35.10 and 36.63 and v_lat between 33.05 and 34.70) then
        raise exception using errcode = 'PT400', message = 'pin_out_of_area',
          detail = json_build_object('field', 'pin', 'rule', 'outside_lebanon')::text, hint = 'errors.pin_out_of_area';
      end if;
      v_area := private.setting('trip.pin_distance_km');
      select extensions.st_distance(v_pin, c.location) / 1000 into v_km from public.campuses as c
      where c.id = v_trip.campus_id;
      if v_km is null or v_km < (v_area ->> 'min')::double precision or v_km > (v_area ->> 'max')::double precision then
        raise exception using errcode = 'PT400', message = 'pin_out_of_area',
          detail = json_build_object('field', 'pin',
            'rule', case when v_km > (v_area ->> 'max')::double precision then 'too_far' else 'too_close' end)::text,
          hint = 'errors.pin_out_of_area';
      end if;
    end if;

    -- 03 §3.8's table: a new departure meets the lead (trip.min_lead, not the publish lead), the horizon and the
    -- Beirut window as publish_trip's; a new departure or promise, the promise's span and window. A pin alone leaves
    -- the times as they were checked (review round 1).
    v_end := (private.setting('trip.local_time_window') ->> 'end')::time;
    v_local := v_dep at time zone 'Asia/Beirut';
    if p_patch ? 'departure_at' then
      v_lead := (private.setting('trip.min_lead') #>> '{}')::integer;
      if v_dep < p_now + make_interval(mins => v_lead) then
        raise exception using errcode = 'PT400', message = 'horizon_exceeded',
          detail = json_build_object('field', 'departure_at', 'rule', 'min_lead', 'minutes', v_lead,
            'earliest', p_now + make_interval(mins => v_lead))::text,
          hint = 'errors.horizon_exceeded';
      end if;
      if v_dep > private.publish_horizon_end(p_now) then
        raise exception using errcode = 'PT400', message = 'horizon_exceeded',
          detail = json_build_object('field', 'departure_at', 'rule', 'horizon',
            'days', (private.setting('trip.publish_horizon') #>> '{}')::integer,
            'latest', private.publish_horizon_end(p_now))::text,
          hint = 'errors.horizon_exceeded';
      end if;
      v_start := (private.setting('trip.local_time_window') ->> 'start')::time;
      if v_local::time < v_start or date_trunc('minute', v_local)::time > v_end then
        perform private.invalid_input('departure_at', 'local_time_window');
      end if;
    end if;
    if v_to and p_patch ?| array['departure_at', 'latest_arrival_at'] then
      v_span_s := least((private.setting('trip.max_promise_span') #>> '{}')::integer * 3600, 10800);
      if v_latest > v_dep + make_interval(secs => v_span_s) then
        perform private.invalid_input('latest_arrival_at', 'max_promise_span');
      end if;
      v_latest_local := v_latest at time zone 'Asia/Beirut';
      if v_latest_local::date <> v_local::date or date_trunc('minute', v_latest_local)::time > v_end then
        perform private.invalid_input('latest_arrival_at', 'local_time_window');
      end if;
    end if;

    -- 03 §3.7: the quote. One is needed (required) and only with these fields (unexpected, below).
    if p_quote_id is null then
      perform private.invalid_input('route_quote_id', 'required');
    end if;
    v_quote := private.check_edit_quote(p_quote_id, v_trip, p_driver, v_dep, v_pin, p_now);
    -- 04 §3.3.3: a pin moved by more than a metre (the store's own tolerance) brings the base route of the new pin,
    -- or the quote is not for this edit.
    v_pin_far := extensions.st_distance(v_pin, v_trip.home_pin) > 1;
    if v_pin_far and (v_quote.base_distance_m is null or v_quote.base_duration_s is null) then
      perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
    end if;
    v_arrival := (v_quote.stops -> -1 ->> 'eta_at')::timestamptz;
    if v_to then
      -- publish_trip's floor: the promise at least the quote's drive after the departure.
      v_drive_s := greatest(v_quote.duration_s, 60);
      if v_latest < v_dep + make_interval(secs => v_drive_s) then
        raise exception using errcode = 'PT400', message = 'promise_impossible',
          detail = json_build_object('field', 'latest_arrival_at', 'minutes', ceil(v_drive_s / 60.0)::integer,
            'earliest', v_dep + make_interval(secs => v_drive_s))::text,
          hint = 'errors.promise_impossible';
      end if;
      -- §3.8 step 5, judged here against the patched promise (the quote's own flag was against the old one); a
      -- missing campus time is the last stop's, so the check fails closed.
      v_campus_eta := coalesce(v_quote.campus_eta_at, v_arrival);
      if (v_campus_eta is null or v_campus_eta > v_latest) and not coalesce(p_ack_late_risk, false) then
        raise exception using errcode = 'PT409', message = 'late_risk_not_acknowledged',
          detail = json_build_object('campus_eta_at', v_campus_eta, 'latest_arrival_at', v_latest,
            'late_by_s', greatest(0, extract(epoch from v_campus_eta - v_latest))::integer)::text,
          hint = 'errors.late_risk_not_acknowledged';
      end if;
    end if;

    -- DL-18: the driver's own other plans (another trip it drives, a seat it holds) meet the new window, under the
    -- driver's lock (03 §1.8 level 4, after the trip), as publish_trip and accept_ride_request take it.
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', p_driver));
    v_window_end := coalesce(v_latest, v_arrival, v_dep + interval '2 hours') + interval '30 minutes';
    if private.user_has_overlap(p_driver, v_dep, v_window_end, p_trip_id) then
      raise exception using errcode = 'PT409', message = 'booking_conflict',
        detail = json_build_object('field', 'departure_at')::text, hint = 'errors.booking_conflict';
    end if;

    if v_dep is distinct from v_trip.departure_at then
      v_fields := v_fields || jsonb_build_object('departure_at', jsonb_build_array(v_trip.departure_at, v_dep));
    end if;
    if v_latest is distinct from v_trip.latest_arrival_at then
      v_fields := v_fields || jsonb_build_object('latest_arrival_at', jsonb_build_array(v_trip.latest_arrival_at, v_latest));
    end if;
    if v_label is distinct from v_trip.home_label then
      v_fields := v_fields || jsonb_build_object('home_label', jsonb_build_array(v_trip.home_label, v_label));
    end if;
    -- 02 §6.3.5: a moved pin is a distance in metres, to the nearest 10, never a point.
    if not extensions.st_equals(v_pin::extensions.geometry, v_trip.home_pin::extensions.geometry) then
      v_moved_m := (round(extensions.st_distance(v_pin, v_trip.home_pin) / 10) * 10)::integer;
      v_fields := v_fields || jsonb_build_object('home_pin_moved_m', v_moved_m);
    end if;
  elsif p_quote_id is not null then
    perform private.invalid_input('route_quote_id', 'unexpected');
  end if;
  if v_fields = '{}'::jsonb then
    perform private.invalid_input('patch', 'no_change');
  end if;

  -- §3.8 step 1: edit_seq; a quoted edit takes the quote's route and the next route version.
  v_seq := v_trip.edit_seq + 1;
  select string_agg(k, ',' order by k) into v_changed from jsonb_object_keys(v_fields) as k;
  begin
    update public.trips as t
    set seats_total = case when v_fields ? 'seats_total' then v_seats::smallint else t.seats_total end,
      notes = case when v_fields ? 'notes' then v_notes else t.notes end,
      vehicle_id = case when v_fields ? 'vehicle_id' then v_car else t.vehicle_id end,
      price_mode = case when v_fields ? 'price_mode' then v_price_mode else t.price_mode end,
      price_cap_minor = case when v_fields ?| array['price_mode', 'price_cap_minor'] then v_price_cap
        else t.price_cap_minor end,
      departure_at = case when v_quoted then v_dep else t.departure_at end,
      occurrence_date = case when v_quoted then (v_dep at time zone 'Asia/Beirut')::date else t.occurrence_date end,
      latest_arrival_at = case when v_quoted then v_latest else t.latest_arrival_at end,
      home_pin = case when v_quoted then v_pin else t.home_pin end,
      home_label = case when v_quoted then v_label else t.home_label end,
      route_line = case when v_quoted then v_quote.route_line else t.route_line end,
      base_distance_m = case when v_quoted and v_pin_far then v_quote.base_distance_m else t.base_distance_m end,
      base_duration_s = case when v_quoted and v_pin_far then v_quote.base_duration_s else t.base_duration_s end,
      route_distance_m = case when v_quoted then v_quote.distance_m else t.route_distance_m end,
      route_duration_s = case when v_quoted then v_quote.duration_s else t.route_duration_s end,
      planned_arrival_at = case when v_quoted then v_arrival else t.planned_arrival_at end,
      window_end_at = case when v_quoted then v_window_end else t.window_end_at end,
      route_status = case when not v_quoted then t.route_status
        when v_quote.estimated or v_quote.provider = 'fallback' then 'estimated'::public.route_status
        else 'ready'::public.route_status end,
      osrm_dataset_version = case when v_quoted then v_quote.osrm_dataset_version else t.osrm_dataset_version end,
      route_version = t.route_version + case when v_quoted then 1 else 0 end,
      edit_seq = v_seq, updated_at = p_now
    where t.id = p_trip_id
    returning * into v_trip;
  exception
    when exclusion_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'trips_no_overlap' then
        raise exception using errcode = 'PT409', message = 'booking_conflict',
          detail = json_build_object('field', 'departure_at')::text, hint = 'errors.booking_conflict';
      end if;
      raise;
    when check_violation then
      -- A CHECK the checks above did not foresee: its message would hold the row, so only the field goes out.
      perform private.invalid_input('patch', 'check');
  end;

  -- 04 §7.9: a newly lowered price is not above the suggestion for one rider, read from the edited trip.
  if v_fields ? 'price_cap_minor' and v_price_cap is not null then
    perform private.assert_price_cap(p_trip_id);
  end if;

  -- §3.8 steps 2 and 3, in 03 §1.8's order: the pending requests (5), the live seats (6), then the stops (7), each
  -- set locked in id order. A pending request's expiry follows the new departure (DL-11); one it puts in the past
  -- expires now and its passenger is told so, not of the edit. Each other member is told once: the fields' names,
  -- never their values. The seats keep their window copies (03 §3.8, as accept_ride_request notes).
  v_ctx := jsonb_build_object('trip_id', p_trip_id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'edit_seq', v_seq, 'changed', v_changed);
  for v in
    select r.id, r.passenger_id, r.created_at from public.ride_requests as r
    where r.trip_id = p_trip_id and r.status = 'pending' and r.expires_at > p_now
    order by r.id for update
  loop
    if v_quoted then
      update public.ride_requests as r set expires_at = least(
          v_trip.departure_at - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer),
          v.created_at + make_interval(hours => (private.setting('request.ttl') #>> '{}')::integer))
      where r.id = v.id;
      if exists (select 1 from public.ride_requests as r where r.id = v.id and r.expires_at <= p_now) then
        perform private.expire_request(v.id, p_now);
        continue;
      end if;
    end if;
    if v.passenger_id is not null and not v.passenger_id = any (v_told) then
      v_told := v_told || v.passenger_id;
    end if;
  end loop;
  perform 1 from public.bookings as b
  where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded')
  order by b.id for update;
  for v_uid in
    update public.bookings as b set free_cancel_until = v_trip.departure_at, updated_at = p_now
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') -- X6-DB adds awaiting_funds
    returning b.passenger_id
  loop
    if v_uid is not null and not v_uid = any (v_told) then
      v_told := v_told || v_uid;
    end if;
  end loop;
  -- §3.8 step 4 (03 §1.8 level 7): the pickups (drop-offs from the campus) of live seats that the quote moves past
  -- route.shift_notify_threshold_s, either way, recorded by booking (DL-3); then every live stop takes the quote's
  -- time and legs, every pickup is promised again at its new time, and the driver's end takes the pin and its label.
  -- The stops keep their order (the quote names them in it), so no seq moves.
  if v_quoted then
    v_threshold := (private.setting('route.shift_notify_threshold_s') #>> '{}')::integer;
    select coalesce(jsonb_agg(jsonb_build_object('booking_id', ts.booking_id, 'shift_s', d.shift_s) order by ts.seq),
        '[]'::jsonb)
      into v_shifted
    from public.trip_stops as ts
    join jsonb_array_elements(v_quote.stops) as q (x) on (q.x ->> 'stop_id')::uuid = ts.id
    join public.bookings as b on b.id = ts.booking_id and b.status in ('confirmed', 'boarded')
    cross join lateral (select extract(epoch from (q.x ->> 'eta_at')::timestamptz - ts.planned_eta_at)::integer
      as shift_s) as d
    where ts.trip_id = p_trip_id and ts.kind in ('pickup', 'dropoff') and abs(d.shift_s) > v_threshold;
    for v_stop in select q.x from jsonb_array_elements(v_quote.stops) as q (x) loop
      update public.trip_stops as ts
      set planned_eta_at = (v_stop ->> 'eta_at')::timestamptz,
        leg_distance_m = (v_stop ->> 'leg_distance_m')::integer, leg_duration_s = (v_stop ->> 'leg_duration_s')::integer,
        promised_at = case when ts.kind = 'pickup' then (v_stop ->> 'eta_at')::timestamptz else ts.promised_at end,
        point = case when ts.kind = (case when v_to then 'origin' else 'destination' end)::public.stop_kind
          then v_pin else ts.point end,
        label = case when ts.kind = (case when v_to then 'origin' else 'destination' end)::public.stop_kind
          then coalesce(v_label, ts.label) else ts.label end
      where ts.id = (v_stop ->> 'stop_id')::uuid and ts.trip_id = p_trip_id;
    end loop;
  end if;
  -- §3.8 step 1, the record: the wall clock, not p_now (a seat confirmed while this edit waited for the trip's lock
  -- is older than the change, so its passenger reads it; part 3a review round 2).
  insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops, created_at)
  values (p_trip_id, v_seq, p_driver, 'member', v_fields, v_shifted, clock_timestamp());
  perform private.audit(p_driver, 'trip.edit', 'trip', p_trip_id::text,
    jsonb_build_object('edit_seq', v_seq, 'changed', v_changed));

  foreach v_uid in array v_told loop
    perform private.emit('trip.edited', v_uid, v_ctx,
      'trip.edited:' || coalesce(p_operation, p_trip_id::text || ':' || v_seq::text) || ':' || v_uid::text);
  end loop;

  perform private.broadcast('trip:' || p_trip_id::text, 'trip.updated',
    jsonb_build_object('trip_id', p_trip_id, 'edit_seq', v_seq, 'route_version', v_trip.route_version));
  return jsonb_build_object('trip_id', p_trip_id, 'edit_seq', v_seq, 'notified', cardinality(v_told));
end;
$$;
revoke all on function private.update_trip_core(uuid, uuid, jsonb, uuid, boolean, text, timestamptz)
  from public, anon, authenticated, service_role;
