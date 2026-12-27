-- B90 part 2a (extra X7; review-log X7-1; 03 §4.3): the passenger's quote for booking an instant trip in one call.
-- begin_book_quote checks the caller and the trip with the member's token, svc.book_quote_context reads the trip and
-- the pickup, and svc.store_route_quote takes an insert quote that names no request, for an instant trip only. No
-- accept of a driver can use such a quote (private.check_insert_quote wants the request and the driver). Nothing books
-- with it yet.
create function public.begin_book_quote(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_trip public.trips;
begin
  perform private.assert_active_member(v_uid);
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if found and v_trip.driver_id = v_uid then
    perform private.invalid_input('trip_id', 'own_trip');
  end if;
  if not private.feature('instant_booking') then
    perform private.invalid_input('instant_booking', 'not_available');
  end if;
  -- A blocked caller, a missing or a closed trip and an inactive driver all read alike (03 §1.3).
  if v_trip.id is null or v_trip.status <> 'scheduled' or v_trip.driver_id is null
    or not private.is_active_member(v_trip.driver_id)
    or private.is_blocked_between(v_uid, v_trip.driver_id) then
    perform private.not_found('trip_id');
  end if;
  if not v_trip.instant_booking then
    perform private.invalid_input('trip_id', 'not_available');
  end if;
  if v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'trip_full',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.trip_full';
  end if;
  if v_trip.departure_at - make_interval(mins =>
      (private.setting('request.expiry_before_departure') #>> '{}')::integer) <= now() then
    raise exception using errcode = 'PT409', message = 'too_late', hint = 'errors.too_late';
  end if;
  perform private.rl_hit('trip_quote', v_uid::text,
    (private.setting('limits.quotes_per_min') #>> '{}')::integer, interval '1 minute');
  return jsonb_build_object('requested_by', v_uid, 'trip_id', v_trip.id);
end;
$$;
revoke all on function public.begin_book_quote(uuid) from public, anon, service_role;
grant execute on function public.begin_book_quote(uuid) to authenticated;
comment on function public.begin_book_quote(uuid) is
  'B90, X7-1: a passenger starts the quote for booking an instant trip; returns the caller''s id and the trip.';

create function svc.book_quote_context(p_trip_id uuid, p_pin_lat double precision, p_pin_lng double precision,
  p_pin_label text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_label text := private.clean_text(p_pin_label);
  v_lat double precision;
  v_lng double precision;
begin
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  if v_label is null then
    perform private.invalid_input('pickup_label', 'required');
  end if;
  if char_length(v_label) > 80 then
    perform private.invalid_input('pickup_label', 'max_length');
  end if;
  v_lat := round(p_pin_lat::numeric, 5)::double precision;
  v_lng := round(p_pin_lng::numeric, 5)::double precision;
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if v_trip.id is null or v_trip.status <> 'scheduled' or not v_trip.instant_booking then
    perform private.not_found('trip_id');
  end if;
  if v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'trip_full',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.trip_full';
  end if;
  if not (v_lng between 35.10 and 36.63 and v_lat between 33.05 and 34.70) then
    raise exception using errcode = 'PT400', message = 'pin_out_of_area',
      detail = json_build_object('field', 'pin', 'rule', 'outside_lebanon')::text, hint = 'errors.pin_out_of_area';
  end if;
  return (svc.quote_context(v_trip.campus_id, v_lat, v_lng, v_trip.departure_at) - 'home_label') || jsonb_build_object(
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
      from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed'),
    'request', jsonb_build_object('id', null, 'point', jsonb_build_array(v_lng, v_lat), 'label', v_label));
end;
$$;
revoke all on function svc.book_quote_context(uuid, double precision, double precision, text)
  from public, anon, authenticated;
grant execute on function svc.book_quote_context(uuid, double precision, double precision, text) to service_role;
comment on function svc.book_quote_context(uuid, double precision, double precision, text) is
  'B90, X7-1: trip-quote''s booking read: the instant trip, its live stops and legs, and the passenger''s pickup.';

-- replaces: svc.store_route_quote 20261221230000
create or replace function svc.store_route_quote(p_quote jsonb) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c_keys constant text[] := array['mode', 'trip_id', 'route_version', 'subject_request_id', 'requested_by', 'inputs_hash',
    'stops', 'route_line', 'distance_m', 'duration_s', 'detour_m', 'detour_s', 'campus_eta_at', 'breaks_promise',
    'late_by_s', 'shifts', 'provider', 'base_distance_m', 'base_duration_s', 'direct_distance_m', 'osrm_dataset_version',
    'estimated', 'subject_passenger_request_id'];
  c_stop_keys constant text[] := array['seq', 'kind', 'point', 'label', 'eta_at', 'promised_at'];
  c_insert_stop_keys constant text[] := array['seq', 'kind', 'stop_id', 'point', 'label', 'eta_at', 'promised_at',
    'leg_distance_m', 'leg_duration_s'];
  -- A full ISO-8601 instant with its offset: a date alone, or a time without one, would be read in the session
  -- time zone (03 §1.5; review round 1).
  c_offset constant text :=
    '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}(:?[0-9]{2})?)$';
  c_uuid constant text := '^[0-9a-f]{8}-([0-9a-f]{4}-){3}[0-9a-f]{12}$';
  v_point extensions.geography;
  v_insert boolean;
  v_key text;
  v_stop jsonb;
  v_seq integer := 0;
  v_n integer;
  v_line extensions.geometry;
  v_campus_eta timestamptz;
  v_trip public.trips;
  v_request public.ride_requests;
  v_pin public.passenger_requests;
  v_invite boolean;
  v_book boolean := false;
  v_subject extensions.geography;
  v_kind text;
  v_new jsonb;
  v_ids text[];
  v_live text[];
  v_row private.route_quotes;
begin
  if p_quote is null or jsonb_typeof(p_quote) <> 'object' then
    perform private.invalid_input('quote', 'object');
  end if;
  select k into v_key from jsonb_object_keys(p_quote) as k where k <> all (c_keys) order by k limit 1;
  if v_key is not null then
    perform private.invalid_input(v_key, 'unknown_key');
  end if;
  if coalesce(p_quote ->> 'mode', '') not in ('publish', 'insert', 'invite') or jsonb_typeof(p_quote -> 'mode') <> 'string' then
    perform private.invalid_input('mode', 'publish_insert_or_invite');
  end if;
  v_invite := p_quote ->> 'mode' = 'invite';
  v_insert := p_quote ->> 'mode' in ('insert', 'invite');
  if coalesce(p_quote ->> 'inputs_hash', '') !~ '^[0-9a-f]{64}$' or jsonb_typeof(p_quote -> 'inputs_hash') <> 'string' then
    perform private.invalid_input('inputs_hash', 'sha256_hex');
  end if;
  if coalesce(p_quote ->> 'requested_by', '') !~* c_uuid then
    perform private.invalid_input('requested_by', 'uuid');
  end if;
  -- The distances and durations: whole, non-negative and below 10^9; base_* are required for publish (04
  -- §3.3.2 step 6), late_by_s and direct_distance_m only when sent, and base_* for insert only when sent.
  foreach v_key in array array['distance_m', 'duration_s', 'detour_m', 'detour_s', 'base_distance_m', 'base_duration_s',
    'late_by_s', 'direct_distance_m'] loop
    if ((v_key in ('late_by_s', 'direct_distance_m') or (v_insert and v_key like 'base_%'))
        and coalesce(jsonb_typeof(p_quote -> v_key), 'null') = 'null')
      or (jsonb_typeof(p_quote -> v_key) = 'number' and (p_quote ->> v_key) ~ '^[0-9]{1,9}$') then
      continue;
    end if;
    perform private.invalid_input(v_key, 'non_negative_integer');
  end loop;
  if coalesce(p_quote ->> 'provider', '') not in ('osrm', 'fallback') then
    perform private.invalid_input('provider', 'osrm_or_fallback');
  end if;
  foreach v_key in array array['breaks_promise', 'estimated'] loop
    if coalesce(jsonb_typeof(p_quote -> v_key), 'null') not in ('null', 'boolean') then
      perform private.invalid_input(v_key, 'boolean');
    end if;
  end loop;
  -- B15 review round 1: a JSON string only (a number or a boolean is refused), as 20261128140000 checks it.
  if coalesce(jsonb_typeof(p_quote -> 'osrm_dataset_version'), 'null') <> 'null'
    and (jsonb_typeof(p_quote -> 'osrm_dataset_version') <> 'string'
      or (p_quote ->> 'osrm_dataset_version') !~ '^[A-Za-z0-9._:-]{1,64}$') then
    perform private.invalid_input('osrm_dataset_version', 'text_64');
  end if;
  if not v_insert then
    foreach v_key in array array['trip_id', 'route_version'] loop
      if coalesce(jsonb_typeof(p_quote -> v_key), 'null') <> 'null' then
        perform private.invalid_input(v_key, 'publish_has_no_trip');
      end if;
    end loop;
    if coalesce(jsonb_typeof(p_quote -> 'subject_request_id'), 'null') <> 'null' then
      perform private.invalid_input('subject_request_id', 'publish_has_no_request');
    end if;
    if coalesce(jsonb_typeof(p_quote -> 'subject_passenger_request_id'), 'null') <> 'null' then
      perform private.invalid_input('subject_passenger_request_id', 'only_an_invite_names_a_pin');
    end if;
    if coalesce(p_quote -> 'shifts', '[]') <> '[]' then
      perform private.invalid_input('shifts', 'publish_has_no_shifts');
    end if;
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

  if not v_insert then
    -- 04 §3.3.1: a publish quote is [driver pin, campus] or [campus, driver pin]: origin, then destination.
    if (case when jsonb_typeof(p_quote -> 'stops') = 'array' then jsonb_array_length(p_quote -> 'stops') <> 2 else true end)
      or p_quote #>> '{stops,0,kind}' is distinct from 'origin' or p_quote #>> '{stops,1,kind}' is distinct from 'destination' then
      perform private.invalid_input('stops', 'origin_then_destination');
    end if;
    for v_stop in select s from jsonb_array_elements(p_quote -> 'stops') as s loop
      if jsonb_typeof(v_stop) <> 'object' or exists (select 1 from jsonb_object_keys(v_stop) as k where k <> all (c_stop_keys))
        or v_stop -> 'seq' is distinct from to_jsonb(v_seq) or coalesce(jsonb_typeof(v_stop -> 'promised_at'), 'null') <> 'null' then
        perform private.invalid_input('stops', 'origin_then_destination');
      end if;
      if (case when jsonb_typeof(v_stop -> 'point') is distinct from 'array' then true
        when jsonb_array_length(v_stop -> 'point') <> 2 then true
        when jsonb_typeof(v_stop -> 'point' -> 0) <> 'number' or jsonb_typeof(v_stop -> 'point' -> 1) <> 'number' then true
        else abs((v_stop -> 'point' ->> 0)::numeric) > 180 or abs((v_stop -> 'point' ->> 1)::numeric) > 90 end) then
        perform private.invalid_input('stops', 'lng_lat');
      end if;
      if jsonb_typeof(v_stop -> 'label') is distinct from 'string' or v_stop ->> 'label' = ''
        or not private.is_clean_text(v_stop ->> 'label', 120) then
        perform private.invalid_input('stops', 'label');
      end if;
      begin
        -- An instant with its offset, so nothing depends on the session time zone (03 §1.5).
        if jsonb_typeof(v_stop -> 'eta_at') is distinct from 'string' or (v_stop ->> 'eta_at') !~ c_offset then
          perform private.invalid_input('stops', 'eta_at');
        end if;
        perform (v_stop ->> 'eta_at')::timestamptz;
      exception when others then
        perform private.invalid_input('stops', 'eta_at');
      end;
      v_seq := v_seq + 1;
    end loop;
  else
    -- The trip, at its current route version (a stale quote is never stored), and a pending request on it.
    if coalesce(jsonb_typeof(p_quote -> 'trip_id'), 'null') = 'null' then
      perform private.invalid_input('trip_id', 'required');
    end if;
    if jsonb_typeof(p_quote -> 'trip_id') <> 'string' or (p_quote ->> 'trip_id') !~* c_uuid then
      perform private.invalid_input('trip_id', 'uuid');
    end if;
    -- 03 §1.8: the trip's lock (level 3) before the request's (level 5); the insert's FK check takes the trip's key
    -- share anyway, so taking it first keeps the order of accept, decline and withdraw (2a round 1). FOR SHARE also
    -- holds the route version until the quote is stored.
    select * into v_trip from public.trips as t where t.id = (p_quote ->> 'trip_id')::uuid for share;
    if not found then
      perform private.invalid_input('trip_id', 'unknown');
    end if;
    if coalesce(jsonb_typeof(p_quote -> 'route_version'), 'null') = 'null' then
      perform private.invalid_input('route_version', 'required');
    end if;
    if jsonb_typeof(p_quote -> 'route_version') <> 'number' or (p_quote ->> 'route_version') !~ '^[0-9]{1,9}$' then
      perform private.invalid_input('route_version', 'non_negative_integer');
    end if;
    if (p_quote ->> 'route_version')::integer <> v_trip.route_version then
      perform private.invalid_input('route_version', 'stale');
    end if;
    -- An insert quote names a pending request, an invite quote an open pin (03 §3.7, 02 §6.4.2); neither names the other.
    if coalesce(jsonb_typeof(p_quote -> 'subject_passenger_request_id'), 'null') <> 'null' and not v_invite then
      perform private.invalid_input('subject_passenger_request_id', 'only_an_invite_names_a_pin');
    end if;
    if v_invite then
      if coalesce(jsonb_typeof(p_quote -> 'subject_request_id'), 'null') <> 'null' then
        perform private.invalid_input('subject_request_id', 'invite_has_no_request');
      end if;
      if coalesce(jsonb_typeof(p_quote -> 'subject_passenger_request_id'), 'null') = 'null' then
        perform private.invalid_input('subject_passenger_request_id', 'required');
      end if;
      -- 03 §1.8: the trip's lock (level 3) above, the pin's (a share lock the pin's removal waits on) now.
      if jsonb_typeof(p_quote -> 'subject_passenger_request_id') = 'string'
        and (p_quote ->> 'subject_passenger_request_id') ~* c_uuid then
        select * into v_pin from public.passenger_requests as p
        where p.id = (p_quote ->> 'subject_passenger_request_id')::uuid and p.status = 'open'
          and p.campus_id = v_trip.campus_id and p.direction = v_trip.direction
        for share;
      end if;
      if v_pin.id is null then
        perform private.invalid_input('subject_passenger_request_id', 'open_pin_on_trip');
      end if;
      v_subject := v_pin.pin;
    else
      if coalesce(jsonb_typeof(p_quote -> 'subject_request_id'), 'null') = 'null' then
        -- B90: a passenger's booking quote names no request yet; only an instant trip takes one, never the driver's.
        if (private.feature('instant_booking') and v_trip.instant_booking and v_trip.status = 'scheduled'
          and not v_trip.is_full
          and lower(p_quote ->> 'requested_by') <> v_trip.driver_id::text) is not true then
          perform private.invalid_input('subject_request_id', 'required');
        end if;
        v_book := true;
      end if;
      if jsonb_typeof(p_quote -> 'subject_request_id') = 'string' and (p_quote ->> 'subject_request_id') ~* c_uuid then
        select * into v_request from public.ride_requests as r
        where r.id = (p_quote ->> 'subject_request_id')::uuid and r.trip_id = v_trip.id and r.kind = 'request'
          and r.status = 'pending'
        for update;
      end if;
      if v_request.id is null and not v_book then
        perform private.invalid_input('subject_request_id', 'pending_request_on_trip');
      end if;
      v_subject := v_request.pickup_point;
    end if;
    -- 02 §6.3.4: to the campus the passengers' stops are pickups, from it drop-offs.
    v_kind := case when v_trip.direction = 'to_campus' then 'pickup' else 'dropoff' end;
    -- The stops: 3 to 6 (seq 0-5), the trip's origin first and its destination last, seq in order.
    v_n := case when jsonb_typeof(p_quote -> 'stops') = 'array' then jsonb_array_length(p_quote -> 'stops') else 0 end;
    if v_n not between 3 and 6 or p_quote #>> '{stops,0,kind}' is distinct from 'origin'
      or p_quote -> 'stops' -> (v_n - 1) ->> 'kind' is distinct from 'destination' then
      perform private.invalid_input('stops', 'origin_then_destination');
    end if;
    for v_stop in select s from jsonb_array_elements(p_quote -> 'stops') as s loop
      if jsonb_typeof(v_stop) <> 'object' or v_stop -> 'seq' is distinct from to_jsonb(v_seq) then
        perform private.invalid_input('stops', 'origin_then_destination');
      end if;
      if exists (select 1 from jsonb_object_keys(v_stop) as k where k <> all (c_insert_stop_keys)) then
        perform private.invalid_input('stops', 'keys');
      end if;
      if coalesce(jsonb_typeof(v_stop -> 'stop_id'), 'null') <> 'null'
        and (jsonb_typeof(v_stop -> 'stop_id') <> 'string' or (v_stop ->> 'stop_id') !~ c_uuid) then
        perform private.invalid_input('stops', 'stop_id');
      end if;
      if (case when jsonb_typeof(v_stop -> 'point') is distinct from 'array' then true
        when jsonb_array_length(v_stop -> 'point') <> 2 then true
        when jsonb_typeof(v_stop -> 'point' -> 0) <> 'number' or jsonb_typeof(v_stop -> 'point' -> 1) <> 'number' then true
        else abs((v_stop -> 'point' ->> 0)::numeric) > 180 or abs((v_stop -> 'point' ->> 1)::numeric) > 90 end) then
        perform private.invalid_input('stops', 'lng_lat');
      end if;
      if jsonb_typeof(v_stop -> 'label') is distinct from 'string' or v_stop ->> 'label' = ''
        or not private.is_clean_text(v_stop ->> 'label', 120) then
        perform private.invalid_input('stops', 'label');
      end if;
      begin
        if jsonb_typeof(v_stop -> 'eta_at') is distinct from 'string' or (v_stop ->> 'eta_at') !~ c_offset then
          perform private.invalid_input('stops', 'eta_at');
        end if;
        perform (v_stop ->> 'eta_at')::timestamptz;
      exception when others then
        perform private.invalid_input('stops', 'eta_at');
      end;
      -- 02 §6.3.4: a promise is a pickup's, an existing one's only (the new stop's is set at acceptance).
      begin
        if coalesce(jsonb_typeof(v_stop -> 'promised_at'), 'null') <> 'null' then
          if v_stop ->> 'kind' <> 'pickup' or coalesce(jsonb_typeof(v_stop -> 'stop_id'), 'null') = 'null'
            or jsonb_typeof(v_stop -> 'promised_at') <> 'string' or (v_stop ->> 'promised_at') !~ c_offset then
            perform private.invalid_input('stops', 'promised_at');
          end if;
          perform (v_stop ->> 'promised_at')::timestamptz;
        end if;
      exception when others then
        perform private.invalid_input('stops', 'promised_at');
      end;
      foreach v_key in array array['leg_distance_m', 'leg_duration_s'] loop
        if (v_seq = 0 and coalesce(jsonb_typeof(v_stop -> v_key), 'null') <> 'null')
          or (v_seq > 0 and (jsonb_typeof(v_stop -> v_key) is distinct from 'number' or (v_stop ->> v_key) !~ '^[0-9]{1,9}$')) then
          perform private.invalid_input('stops', 'leg');
        end if;
      end loop;
      v_seq := v_seq + 1;
    end loop;
    if (select count(*) from jsonb_array_elements(p_quote -> 'stops') as s
        where coalesce(jsonb_typeof(s -> 'stop_id'), 'null') = 'null') <> 1 then
      perform private.invalid_input('stops', 'one_new_stop');
    end if;
    if exists (select 1 from jsonb_array_elements(p_quote -> 'stops') with ordinality as s (x, o)
        where s.o between 2 and v_n - 1 and s.x ->> 'kind' is distinct from v_kind) then
      perform private.invalid_input('stops', 'passenger_kind');
    end if;
    select s.x into v_new from jsonb_array_elements(p_quote -> 'stops') as s (x)
    where coalesce(jsonb_typeof(s.x -> 'stop_id'), 'null') = 'null';
    -- The same rules as check_insert_quote and check_invite_quote (2a round 1), so a quote accept would refuse never
    -- reaches the request: the new stop is the passenger's kind, never an end, and within 1 m of the request's or the
    -- pin's point (fail closed on a null or empty point, B15 round 2).
    if v_new ->> 'kind' is distinct from v_kind then
      perform private.invalid_input('stops', 'passenger_kind');
    end if;
    v_point := extensions.st_setsrid(extensions.st_makepoint((v_new -> 'point' ->> 0)::float8,
      (v_new -> 'point' ->> 1)::float8), 4326)::extensions.geography;
    -- A booking quote's point is checked against the request's when the seat is booked.
    if not v_book and (v_subject is null or extensions.st_isempty(v_subject::extensions.geometry)
      or coalesce(extensions.st_distance(v_point, v_subject), 'Infinity') > 1) then
      perform private.invalid_input('stops', 'new_stop_point');
    end if;
    -- The existing stops are the trip's live ones, in their order (03 §3.7 step 1: an insertion keeps it).
    v_ids := array(select s.x ->> 'stop_id' from jsonb_array_elements(p_quote -> 'stops') with ordinality as s (x, o)
      where s.x ->> 'stop_id' is not null order by s.o);
    v_live := array(select ts.id::text from public.trip_stops as ts
      where ts.trip_id = v_trip.id and ts.status <> 'removed' order by ts.seq);
    if v_ids is distinct from v_live then
      perform private.invalid_input('stops', 'existing_stops');
    end if;
    -- The shifts: [{stop_id, shift_s}], an existing stop each, whole seconds within a day either way.
    if jsonb_typeof(coalesce(p_quote -> 'shifts', '[]')) <> 'array' then
      perform private.invalid_input('shifts', 'shape');
    end if;
    for v_stop in select s from jsonb_array_elements(coalesce(p_quote -> 'shifts', '[]')) as s loop
      if jsonb_typeof(v_stop) <> 'object'
        or (select array_agg(k order by k) from jsonb_object_keys(v_stop) as k) is distinct from array['shift_s', 'stop_id']
        or jsonb_typeof(v_stop -> 'shift_s') <> 'number' or (v_stop ->> 'shift_s') !~ '^-?[0-9]{1,5}$'
        or abs((v_stop ->> 'shift_s')::integer) > 86400 then
        perform private.invalid_input('shifts', 'shape');
      end if;
      if jsonb_typeof(v_stop -> 'stop_id') <> 'string' or not ((v_stop ->> 'stop_id') = any (v_live)) then
        perform private.invalid_input('shifts', 'stop_id');
      end if;
    end loop;
  end if;

  -- The route line: a GeoJSON LineString (OSRM's geometries=geojson, 04 §3.3.2 step 4) of 2 to 10,000 points,
  -- with only `type` and `coordinates`, each position two JSON numbers. PostGIS would read null, true or a text
  -- as a number and honour a crs member, so these are refused before it reads the line.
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

  insert into private.route_quotes (trip_id, route_version, mode, subject_request_id, subject_passenger_request_id,
    requested_by, inputs_hash, stops,
    route_line, distance_m, duration_s, detour_m, detour_s, campus_eta_at, breaks_promise, late_by_s, shifts, provider,
    base_distance_m, base_duration_s, direct_distance_m, osrm_dataset_version, estimated, expires_at)
  values (v_trip.id, case when v_insert then v_trip.route_version end, p_quote ->> 'mode', v_request.id, v_pin.id,
    (p_quote ->> 'requested_by')::uuid, p_quote ->> 'inputs_hash', p_quote -> 'stops',
    v_line::extensions.geography, (p_quote ->> 'distance_m')::integer, (p_quote ->> 'duration_s')::integer,
    (p_quote ->> 'detour_m')::integer, (p_quote ->> 'detour_s')::integer, v_campus_eta,
    coalesce((p_quote ->> 'breaks_promise')::boolean, false), (p_quote ->> 'late_by_s')::integer,
    coalesce(p_quote -> 'shifts', '[]'), p_quote ->> 'provider',
    (p_quote ->> 'base_distance_m')::integer, (p_quote ->> 'base_duration_s')::integer,
    (p_quote ->> 'direct_distance_m')::integer, p_quote ->> 'osrm_dataset_version',
    coalesce((p_quote ->> 'estimated')::boolean, false),
    now() + make_interval(mins => (private.setting('route.quote_ttl') #>> '{}')::integer))
  returning * into v_row;
  -- 02 §6.4.3: the request shows its latest quote to the driver. An invite quote links to nothing yet: create_invite
  -- stores its id on the invite it makes.
  if v_request.id is not null then
    update public.ride_requests as r set latest_quote_id = v_row.id, detour_m = v_row.detour_m, detour_s = v_row.detour_s,
      pickup_eta_at = (v_new ->> 'eta_at')::timestamptz, campus_eta_at = v_row.campus_eta_at,
      breaks_promise = v_row.breaks_promise
    where r.id = v_request.id;
  end if;
  return jsonb_build_object('quote_id', v_row.id, 'expires_at', v_row.expires_at);
end;
$$;

revoke all on function svc.store_route_quote(jsonb) from public, anon, authenticated;
grant execute on function svc.store_route_quote(jsonb) to service_role;
comment on function svc.store_route_quote(jsonb) is
  'B15, B33, B32, B90, 03 §4.3: validates and stores an immutable publish, insert or invite route quote computed by trip-quote; returns its id and expiry.';
