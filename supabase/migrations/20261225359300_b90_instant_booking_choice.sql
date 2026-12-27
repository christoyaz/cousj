-- B90 part 1 (extra X7; 02 §6.3.1, §6.3.3; docs/design/review-log.md X7-1): the driver's instant booking choice.
-- publish_trip takes it while features.instant_booking is on, a weekly trip keeps it for the dates made from it, and
-- set_instant_booking changes it later. Nothing books by it yet. trips' column is not granted (the trip reads will
-- answer it, a later part); trip_series is readable as a whole, so its column is read as its price choice is.
alter table public.trips add column instant_booking boolean not null default false;
alter table public.trip_series add column instant_booking boolean not null default false;
comment on column public.trips.instant_booking is 'X7: a passenger books without waiting for the driver (B90).';
comment on column public.trip_series.instant_booking is 'X7: the choice the dates made from this weekly trip take (B90).';

create function private.trips_take_series_instant() returns trigger
language plpgsql volatile set search_path = ''
as $$
begin
  select s.instant_booking into new.instant_booking from public.trip_series as s where s.id = new.series_id;
  return new;
end;
$$;
revoke all on function private.trips_take_series_instant() from public, anon, authenticated, service_role;
create trigger trips_take_series_instant before insert on public.trips
  for each row when (new.series_id is not null) execute function private.trips_take_series_instant();

-- X7-1. One of a trip or a weekly trip, the caller's own. A weekly trip's change holds for the dates made after it, as
-- its other changes do (update_trip_series).
create function public.set_instant_booking(p_instant boolean, p_trip_id uuid default null,
  p_series_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_trip public.trips;
  v_series public.trip_series;
begin
  -- Turning it off is the driver withdrawing consent: an active member of their own row may always do it, whatever
  -- the flag, the attestation or the day's edits.
  if p_instant is false then
    perform private.assert_active_member(v_uid);
  else
    perform private.assert_driver(v_uid);
  end if;
  if p_instant is null then
    perform private.invalid_input('instant_booking', 'required');
  end if;
  if p_instant and not private.feature('instant_booking') then
    perform private.invalid_input('instant_booking', 'not_available');
  end if;
  if (p_trip_id is null) = (p_series_id is null) then
    perform private.invalid_input('trip_id', 'one_of');
  end if;
  if p_series_id is not null then
    v_series := private.lock_own_series(p_series_id, v_uid, array['active', 'paused']::public.series_status[]);
    -- After the lock, as update_trip_series takes them: the other order would let the two calls deadlock.
    if p_instant then
      perform private.rl_hit('update_trip', p_series_id::text,
        (private.setting('limits.trip_edits_per_day') #>> '{}')::integer, interval '1 day');
    end if;
    if v_series.instant_booking <> p_instant then
      update public.trip_series as s set instant_booking = p_instant where s.id = p_series_id;
      perform private.audit(v_uid, 'trip.edit', 'trip_series', p_series_id::text,
        jsonb_build_object('changed', 'instant_booking'));
    end if;
  else
    -- The caller's own row only: another member's trip is never locked.
    select * into v_trip from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid for update;
    if not found then
      perform private.not_found('trip_id');
    end if;
    if p_instant then
      perform private.rl_hit('update_trip', p_trip_id::text,
        (private.setting('limits.trip_edits_per_day') #>> '{}')::integer, interval '1 day');
    end if;
    if v_trip.status <> 'scheduled' then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_trip.status, 'allowed', array['scheduled'])::text,
        hint = 'errors.invalid_state';
    end if;
    if v_trip.instant_booking <> p_instant then
      update public.trips as t set instant_booking = p_instant, updated_at = now() where t.id = p_trip_id;
      perform private.audit(v_uid, 'trip.edit', 'trip', p_trip_id::text,
        jsonb_build_object('changed', 'instant_booking'));
    end if;
  end if;
  return jsonb_build_object('instant_booking', p_instant);
end;
$$;
revoke all on function public.set_instant_booking(boolean, uuid, uuid) from public, anon, service_role;
grant execute on function public.set_instant_booking(boolean, uuid, uuid) to authenticated;
comment on function public.set_instant_booking(boolean, uuid, uuid) is
  'B90, X7-1: the driver turns instant booking on or off for one trip, or for the dates a weekly trip still makes.';

-- replaces: public.publish_trip 20261225350600
create or replace function public.publish_trip(
  p_direction text,
  p_campus_id uuid,
  p_pin_lat double precision,
  p_pin_lng double precision,
  p_pin_label text default null,
  p_departure_at timestamptz default null,
  p_latest_arrival_at timestamptz default null,
  p_repeat jsonb default null,
  p_seats smallint default null,
  p_notes text default null,
  p_price_mode text default null,
  p_price_cap_minor bigint default null,
  p_vehicle_id uuid default null,
  p_instant_booking boolean default null,
  p_route_quote_id uuid default null,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_campus public.campuses;
  v_direction public.trip_direction;
  v_pin extensions.geography;
  v_quote private.route_quotes;
  v_area jsonb;
  v_km double precision;
  v_label text;
  v_notes text;
  v_lead integer;
  v_latest timestamptz;
  v_span_s integer;
  v_drive_s integer;
  v_lat double precision;
  v_lng double precision;
  v_start time;
  v_end time;
  v_local timestamp;
  v_latest_local timestamp;
  v_leg_s integer;
  v_planned timestamptz;
  v_window_end timestamptz;
  v_conflict public.trips;
  v_trip_id uuid;
  v_home_label text;
  v_to constant boolean := p_direction = 'to_campus';
  v_rep record;
  v_series_id uuid;
  v_made uuid[];
  v_first timestamptz;
  v_mode public.price_mode;
begin
  perform private.assert_driver(v_uid);
  -- 1. Idempotency: a replay returns the stored response. The instants are hashed as epoch seconds, so a retry
  -- from a session in another time zone is the same call (round 2).
  v_response := private.idem_begin(v_uid, 'publish_trip', p_client_request_id, jsonb_build_object(
    'direction', p_direction, 'campus_id', p_campus_id, 'pin_lat', p_pin_lat, 'pin_lng', p_pin_lng,
    'pin_label', p_pin_label, 'departure_at', extract(epoch from p_departure_at),
    'latest_arrival_at', extract(epoch from p_latest_arrival_at),
    'repeat', p_repeat, 'seats', p_seats, 'notes', p_notes, 'price_mode', p_price_mode,
    'price_cap_minor', p_price_cap_minor, 'vehicle_id', p_vehicle_id, 'instant_booking', p_instant_booking,
    'route_quote_id', p_route_quote_id));
  if v_response is not null then
    return v_response;
  end if;

  -- 2. An active campus (a closed or missing one is not_found, 03 DL-18) and a direction; the pin's numbers.
  select * into v_campus from public.campuses as c where c.id = p_campus_id and c.active;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'campus_id')::text, hint = 'errors.not_found';
  end if;
  if p_direction is null or p_direction not in ('to_campus', 'from_campus') then
    perform private.invalid_input('direction', 'one_of');
  end if;
  v_direction := p_direction::public.trip_direction;
  if p_pin_lat is null or p_pin_lng is null or not (p_pin_lat between -90 and 90)
    or not (p_pin_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  -- 02 §1.2, 04 §1.1: rounded to 5 decimals (about 1 m) before the point is built.
  v_lat := round(p_pin_lat::numeric, 5)::double precision;
  v_lng := round(p_pin_lng::numeric, 5)::double precision;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography;

  -- 3. The caller's unexpired publish quote for this pin, campus and direction (B15).
  v_quote := private.check_publish_quote(v_uid, p_route_quote_id, v_campus.id, v_direction, v_pin, v_now);

  -- 4. Inside Lebanon's box (04 E11) and trip.pin_distance_km from the campus's point.
  if not (v_lng between 35.10 and 36.63 and v_lat between 33.05 and 34.70) then
    raise exception using errcode = 'PT400', message = 'pin_out_of_area',
      detail = json_build_object('field', 'pin', 'rule', 'outside_lebanon')::text, hint = 'errors.pin_out_of_area';
  end if;
  v_area := private.setting('trip.pin_distance_km');
  v_km := extensions.st_distance(v_pin, v_campus.location) / 1000;
  if v_km is null or v_km < (v_area ->> 'min')::double precision or v_km > (v_area ->> 'max')::double precision then
    raise exception using errcode = 'PT400', message = 'pin_out_of_area',
      detail = json_build_object('field', 'pin',
        'rule', case when v_km > (v_area ->> 'max')::double precision then 'too_far' else 'too_close' end)::text,
      hint = 'errors.pin_out_of_area';
  end if;

  -- 5. Seats 1–4, with a car or without one (X1-6); the label (≤ 80) and the note (≤ 300), normalised (08 §15.2).
  if p_seats is null or p_seats not between 1 and 4 then
    perform private.invalid_input('seats', 'seats_1_to_4');
  end if;
  v_label := private.clean_text(p_pin_label);
  if char_length(v_label) > 80 then
    perform private.invalid_input('pin_label', 'max_length');
  end if;
  v_notes := private.clean_text(p_notes, true);
  if char_length(v_notes) > 300 then
    perform private.invalid_input('notes', 'max_length');
  end if;

  -- A weekly repeat (B29 P3b; 03 §4.2 steps 6 to 11, SE-1): its own path to the end, so the one-off steps below
  -- stay as B33 made them. It takes no one-off time (step 6); the repeat's checks are private.check_repeat's (step
  -- 7, which names the field); the quote is for the repeat's departure time of day (step 3's amendment); no
  -- publish-time overlap check (step 8: private.materialise_series checks each date, overlaps with the driver's
  -- seats included); then steps 9 to 11 as below. The trip_series row takes the quote's base route and the dates
  -- inside the horizon are made now (SE-1); one audit row and one rate-limit hit for the series.
  if p_repeat is not null then
    if p_departure_at is not null then
      perform private.invalid_input('departure_at', 'not_with_repeat');
    end if;
    if p_latest_arrival_at is not null then
      perform private.invalid_input('latest_arrival_at', 'not_with_repeat');
    end if;
    -- check_repeat reads a missing drive as 60 s, so a quote without one is refused here (fail closed).
    if v_quote.duration_s is null then
      perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
    end if;
    select * into v_rep from private.check_repeat(p_repeat, v_to, v_quote.duration_s, v_now);
    -- The one-off quote-departure check, for a series: the quote's first stop leaves at the repeat's local time
    -- (to the second), since the drive depends on the time of day (04 §3.4). A missing time fails closed.
    if coalesce(abs(extract(epoch from
      ((v_quote.stops -> 0 ->> 'eta_at')::timestamptz at time zone 'Asia/Beirut')::time - v_rep.o_departure_time)) >= 1,
      true) then
      perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
    end if;
    -- The driver's lock before the counter row (the series job takes it too, so the order is the one-off path's).
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
    perform private.rl_hit('publish_trip', v_uid::text, (private.setting('limits.trips_per_day') #>> '{}')::integer,
      interval '1 day');
    perform private.assert_own_car(v_uid, p_vehicle_id);
    v_mode := private.publish_price_mode(p_price_mode, p_price_cap_minor, p_vehicle_id);
    if coalesce(p_instant_booking, false) and not private.feature('instant_booking') then
      perform private.invalid_input('instant_booking', 'not_available');
    end if;
    if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
      raise exception using errcode = 'PT409', message = 'live_consent_required',
        detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
    end if;
    v_home_label := coalesce(v_label, v_quote.stops -> (case when v_to then 0 else -1 end) ->> 'label');
    -- A table fault no step foresaw: its message would hold the row (the pin's EWKB), so only the field and the
    -- rule go out.
    begin
      insert into public.trip_series (driver_id, campus_id, direction, home_pin, home_label, weekdays,
        local_departure_time, local_latest_arrival_time, seats_total, notes, starts_on, ends_on, skip_holidays,
        route_line, route_distance_m, route_duration_s, vehicle_id, price_mode, price_cap_minor, instant_booking)
      values (v_uid, v_campus.id, v_direction, v_pin, v_home_label, v_rep.o_weekdays, v_rep.o_departure_time,
        v_rep.o_latest_arrival_time, p_seats, v_notes, v_rep.o_starts_on, v_rep.o_ends_on, v_rep.o_skip_holidays,
        case when not v_quote.estimated and v_quote.provider <> 'fallback' then v_quote.route_line end,
        v_quote.distance_m, v_quote.duration_s, p_vehicle_id, v_mode, p_price_cap_minor,
        coalesce(p_instant_booking, false))
      returning id into v_series_id;
      v_made := private.materialise_series(v_series_id, v_now);
      -- A cap is not above the suggestion of any date made: a rush-hour date suggests more, and each seat still takes
      -- the lower of the two. With no date made yet, the quoted road at rush hour is what it is compared with.
      perform private.assert_price_cap((select t.id from public.trips as t
        cross join lateral private.seat_price(t.id, 1, v_now) as q
        where t.id = any (v_made) order by q.amount_minor desc, t.id limit 1));
      if cardinality(v_made) = 0 and p_price_cap_minor > (select q.amount_minor
        from (select 1) as one
        left join public.vehicles as v on v.id = p_vehicle_id
        left join public.vehicle_models as m on m.id = v.vehicle_model_id
        cross join lateral private.seat_price_for(v_quote.base_distance_m, m.l_per_100km, m.kwh_per_100km,
          m.is_category_default, true, 'auto', null, 1, v_now) as q) then
        perform private.invalid_input('price_cap_minor', 'price_increase');
      end if;
    exception when check_violation or not_null_violation then
      perform private.invalid_input('trip_series', 'check');
    end;
    select min(t.departure_at) into v_first from public.trips as t where t.id = any (v_made);
    perform private.audit(v_uid, 'trip.publish', 'trip_series', v_series_id::text,
      jsonb_build_object('campus_id', v_campus.id, 'direction', v_direction), null);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('series_id', v_series_id,
      'trip_ids', to_jsonb(v_made), 'first_departure_at', v_first));
  end if;

  -- 6. The one-off times (DL-6, DL-16): the lead and the horizon, the Beirut window, the promise.
  if p_departure_at is null then
    perform private.invalid_input('departure_at', 'required');
  end if;
  v_lead := (private.setting('trip.publish_min_lead') #>> '{}')::integer;
  v_latest := private.publish_horizon_end(v_now);
  if p_departure_at < v_now + make_interval(mins => v_lead) then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'departure_at', 'rule', 'min_lead', 'minutes', v_lead,
        'earliest', v_now + make_interval(mins => v_lead))::text,
      hint = 'errors.horizon_exceeded';
  end if;
  if p_departure_at > v_latest then
    raise exception using errcode = 'PT400', message = 'horizon_exceeded',
      detail = json_build_object('field', 'departure_at', 'rule', 'horizon',
        'days', (private.setting('trip.publish_horizon') #>> '{}')::integer, 'latest', v_latest)::text,
      hint = 'errors.horizon_exceeded';
  end if;
  v_start := (private.setting('trip.local_time_window') ->> 'start')::time;
  v_end := (private.setting('trip.local_time_window') ->> 'end')::time;
  v_local := p_departure_at at time zone 'Asia/Beirut';
  if v_local::time < v_start or date_trunc('minute', v_local)::time > v_end then
    perform private.invalid_input('departure_at', 'local_time_window');
  end if;
  if v_to then
    if p_latest_arrival_at is null then
      perform private.invalid_input('latest_arrival_at', 'required');
    end if;
    -- The table's bounds hold whatever the quote or the setting says (B28 round 1): the promise is at least a
    -- minute after departure and at most 3 h, so no raw check_violation ever reaches the client.
    v_drive_s := greatest(v_quote.duration_s, 60);
    if p_latest_arrival_at < p_departure_at + make_interval(secs => v_drive_s) then
      raise exception using errcode = 'PT400', message = 'promise_impossible',
        detail = json_build_object('field', 'latest_arrival_at', 'minutes', ceil(v_drive_s / 60.0)::integer,
          'earliest', p_departure_at + make_interval(secs => v_drive_s))::text,
        hint = 'errors.promise_impossible';
    end if;
    v_span_s := least((private.setting('trip.max_promise_span') #>> '{}')::integer * 3600, 10800);
    if p_latest_arrival_at > p_departure_at + make_interval(secs => v_span_s) then
      perform private.invalid_input('latest_arrival_at', 'max_promise_span');
    end if;
    v_latest_local := p_latest_arrival_at at time zone 'Asia/Beirut';
    if v_latest_local::date <> v_local::date or date_trunc('minute', v_latest_local)::time > v_end then
      perform private.invalid_input('latest_arrival_at', 'local_time_window');
    end if;
  elsif p_latest_arrival_at is not null then
    perform private.invalid_input('latest_arrival_at', 'from_campus_has_no_promise');
  end if;

  -- 6b. The quote is for this departure (B28 quote-departure check): its first stop leaves at p_departure_at, to the
  -- second, since a quote made for another departure has another drive (04 §3.4). A missing time fails closed.
  if coalesce(abs(extract(epoch from p_departure_at - (v_quote.stops -> 0 ->> 'eta_at')::timestamptz)) >= 1, true) then
    perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
  end if;

  -- 8. The driver's own overlap, at any campus (DL-18): a live trip of the caller whose drive (departure to
  -- planned arrival) meets [departure − 30 min, planned arrival + 30 min]. The planned arrival is the quote's
  -- drive shifted to the departure. The other trip's stored window_end_at already holds its own 30 min, so
  -- comparing with it would count the margin twice, and only when the later trip is published second (review
  -- of Wed 9 Dec 2026); the exclusion below stays the backstop. The caller's own bookings follow below (B33).
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  v_leg_s := greatest(0, extract(epoch from (v_quote.stops -> -1 ->> 'eta_at')::timestamptz
    - (v_quote.stops -> 0 ->> 'eta_at')::timestamptz))::integer;
  v_planned := p_departure_at + make_interval(secs => v_leg_s);
  v_window_end := coalesce(p_latest_arrival_at, v_planned) + interval '30 minutes';
  select * into v_conflict from public.trips as t
  where t.driver_id = v_uid and t.status in ('scheduled', 'boarding', 'in_progress')
    and tstzrange(t.departure_at, coalesce(t.planned_arrival_at, t.window_end_at))
      && tstzrange(p_departure_at - interval '30 minutes', v_planned + interval '30 minutes')
  order by t.departure_at, t.id
  limit 1;
  if found then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('trip_id', v_conflict.id, 'departure_at', v_conflict.departure_at)::text,
      hint = 'errors.booking_conflict';
  end if;
  -- The caller's own live seats count too (DL-18, person level): a confirmed or boarded booking whose trip's drive
  -- meets the same range. The exclusion on trips cannot see a trip that another member drives.
  select t.* into v_conflict from public.bookings as b join public.trips as t on t.id = b.trip_id
  where b.passenger_id = v_uid and b.status in ('confirmed', 'boarded')
    and t.status in ('scheduled', 'boarding', 'in_progress')
    and tstzrange(t.departure_at, coalesce(t.planned_arrival_at, t.window_end_at))
      && tstzrange(p_departure_at - interval '30 minutes', v_planned + interval '30 minutes')
  order by t.departure_at, t.id
  limit 1;
  if found then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('trip_id', v_conflict.id, 'departure_at', v_conflict.departure_at)::text,
      hint = 'errors.booking_conflict';
  end if;

  -- 9. At most limits.trips_per_day publishes a Beirut day, every campus together (a series counts once, B29).
  perform private.rl_hit('publish_trip', v_uid::text, (private.setting('limits.trips_per_day') #>> '{}')::integer,
    interval '1 day');

  -- 10. X1: the caller's own car once the extra is on. X3: the price choice. X7: instant booking once its extra is
  -- on.
  perform private.assert_own_car(v_uid, p_vehicle_id);
  v_mode := private.publish_price_mode(p_price_mode, p_price_cap_minor, p_vehicle_id);
  if coalesce(p_instant_booking, false) and not private.feature('instant_booking') then
    perform private.invalid_input('instant_booking', 'not_available');
  end if;

  -- 11. The current live-location consent, in either direction (S0-58; the student, Sat 28 Nov 2026).
  if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
    raise exception using errcode = 'PT409', message = 'live_consent_required',
      detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
  end if;

  -- The trip (route_version 1) and its two stops, the campus end at the campus's point (03 TR-1, §3.7). The
  -- label is the driver's, else the quote's for the driver's end (a place or locality, 04 §3.3).
  v_home_label := coalesce(v_label, v_quote.stops -> (case when v_to then 0 else -1 end) ->> 'label');
  begin
    insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
      latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s,
      base_distance_m, base_duration_s, route_version, route_status, osrm_dataset_version, notes, vehicle_id,
      price_mode, price_cap_minor, instant_booking)
    values (v_local::date, v_uid, v_campus.id, v_direction, v_pin, v_home_label, p_departure_at,
      p_latest_arrival_at, v_planned, v_window_end, p_seats, v_quote.route_line, v_quote.distance_m,
      v_quote.duration_s, v_quote.base_distance_m, v_quote.base_duration_s, 1,
      (case when v_quote.estimated or v_quote.provider = 'fallback' then 'estimated' else 'ready' end)::public.route_status,
      v_quote.osrm_dataset_version, v_notes, p_vehicle_id, v_mode, p_price_cap_minor, coalesce(p_instant_booking, false))
    returning id into v_trip_id;
  exception when exclusion_violation then
    -- 03 §1.3: the overlap exclusion (02 §6.3.3) never reaches the client.
    select * into v_conflict from public.trips as t
    where t.driver_id = v_uid and t.status in ('scheduled', 'boarding', 'in_progress')
      and tstzrange(t.departure_at, t.window_end_at) && tstzrange(p_departure_at, v_window_end)
    order by t.departure_at, t.id
    limit 1;
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('trip_id', v_conflict.id, 'departure_at', v_conflict.departure_at)::text,
      hint = 'errors.booking_conflict';
  when check_violation then
    -- B28 round 1: a table CHECK the steps above did not foresee; its message would hold the row (the pin's
    -- EWKB), so only the field and the rule go out.
    perform private.invalid_input('trip', 'check');
  end;
  perform private.assert_price_cap(v_trip_id);
  insert into public.trip_stops (trip_id, seq, kind, owner_id, point, label, planned_eta_at, leg_distance_m, leg_duration_s)
  select v_trip_id, s.seq, s.kind::public.stop_kind, s.owner_id, s.point, s.label, s.eta, s.leg_m, s.leg_s
  from (values
    (0, 'origin', case when v_to then v_uid end, case when v_to then v_pin else v_campus.location end,
      case when v_to then v_home_label else v_campus.short_name end, p_departure_at, null::integer, null::integer),
    (1, 'destination', case when v_to then null else v_uid end, case when v_to then v_campus.location else v_pin end,
      case when v_to then v_campus.short_name else v_home_label end, v_planned, v_quote.distance_m, v_quote.duration_s)
  ) as s (seq, kind, owner_id, point, label, eta, leg_m, leg_s);
  perform private.audit(v_uid, 'trip.publish', 'trip', v_trip_id::text,
    jsonb_build_object('campus_id', v_campus.id, 'direction', v_direction), null);
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('series_id', null,
    'trip_ids', jsonb_build_array(v_trip_id), 'first_departure_at', p_departure_at));
end;
$$;
revoke all on function public.publish_trip(text, uuid, double precision, double precision, text, timestamptz, timestamptz,
  jsonb, smallint, text, text, bigint, uuid, boolean, uuid, uuid) from public, anon, service_role;
grant execute on function public.publish_trip(text, uuid, double precision, double precision, text, timestamptz,
  timestamptz, jsonb, smallint, text, text, bigint, uuid, boolean, uuid, uuid) to authenticated;
comment on function public.publish_trip(text, uuid, double precision, double precision, text, timestamptz, timestamptz,
  jsonb, smallint, text, text, bigint, uuid, boolean, uuid, uuid) is
  'B28, B29, 03 §4.2: publishes the caller''s one-off trip, or weekly series, to or from one campus from its publish quote.';
