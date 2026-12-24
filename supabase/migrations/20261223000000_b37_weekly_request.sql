-- B37 part 2 (design 03 §3.6 SB-1, SB-4, §3.18, §4.5 step 5, §1.8; 02 §6.4.4): the passenger's weekly seat, request and accept.
-- create_ride_request takes scope weekly on an occurrence of an active series (not detached), and refuses a weekday on which the
-- caller already holds a standing seat of that series (booking_conflict). accept_ride_request makes the standing booking beside
-- the first seat (private.create_series_booking: the weekday of the occurrence's Beirut date, the request's pickup, the
-- accepted quote's pickup offset), links the seat to it, and takes the series lock first, FOR NO KEY UPDATE (03 §1.8; a driver's
-- cancel of the trip holds the trip and needs only KEY SHARE on its series). private.deletion_effects ends the standing
-- seats of a deleted passenger and those on a deleted driver's series, telling the other side (a push), before the seats (a live row
-- needs its passenger: the profile's delete fails on that check otherwise; review finding, B37 part 1). Not here, parts 3 and 4:
-- the other already-materialised occurrences of the weekday, the renewal in the materialiser, the weekly scope of cancel and
-- remove, end_series_booking, get_series_booking, and the hooks of pause, resume, end, skip, suspension, block and ban.
-- Each function is main's newest text (create_ride_request 20261221140000, accept_ride_request 20261221100000, deletion_effects
-- 20261222650000, written when this was drafted) with the changes marked B37.

-- The weekday a weekly request asked for (ISO 1..7, the Beirut date of the occurrence when it was made), so an accept after the
-- driver moved the occurrence to another day cannot turn it into a standing seat on a day the passenger never asked for
-- (round 2). Null for every other request. A derived day number, no new kind of data about a person.
alter table public.ride_requests add column weekly_weekday smallint
  constraint ride_requests_weekly_weekday_check check (weekly_weekday is null or (weekly_weekday between 1 and 7 and scope = 'weekly'));
-- The table's select grant is per column (02 §6.4.3): the two members of the request read the weekday like the scope.
grant select (weekly_weekday) on public.ride_requests to authenticated;

-- SB-1: the standing seat that goes with a weekly request's first booking. The caller holds the series (FOR NO KEY UPDATE),
-- the trip and the member locks. The weekday is the occurrence's Beirut date's; the pickup is the request's; the offset is the
-- booking's (the accepted quote's). A series that is no longer active, a trip that left it, or a weekday outside the series'
-- own is refused (PT409 invalid_state), never an occurrence-only seat; a standing seat of the passenger on that weekday already is
-- the live key's 23505, which the caller maps to booking_conflict.
create function private.create_series_booking(p_booking uuid, p_request uuid) returns uuid
language plpgsql volatile set search_path = ''
as $$
declare
  v_b public.bookings;
  v_t public.trips;
  v_s public.trip_series;
  v_r public.ride_requests;
  v_weekday smallint;
  v_id uuid;
begin
  select * into v_b from public.bookings as b where b.id = p_booking;
  select * into v_t from public.trips as t where t.id = v_b.trip_id;
  select * into v_r from public.ride_requests as r where r.id = p_request;
  select * into v_s from public.trip_series as s where s.id = v_t.series_id;
  v_weekday := extract(isodow from v_t.departure_at at time zone 'Asia/Beirut')::smallint;
  if v_t.series_id is null or v_t.detached or v_s.id is null or v_s.status <> 'active' or not (v_weekday = any (v_s.weekdays))
     or v_r.weekly_weekday is distinct from v_weekday then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'series', 'state', coalesce(v_s.status::text, 'none'), 'allowed', array['active'])::text,
      hint = 'errors.invalid_state';
  end if;
  insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_point, pickup_label, pickup_offset_s,
    created_from_request_id)
  values (v_s.id, v_b.passenger_id, v_s.driver_id, v_weekday, v_r.pickup_point::extensions.geography, v_b.pickup_label,
    v_b.pickup_offset_s, p_request)
  returning id into v_id;
  update public.bookings as b set series_booking_id = v_id where b.id = p_booking;
  return v_id;
end;
$$;
revoke all on function private.create_series_booking(uuid, uuid) from public, anon, authenticated, service_role;
comment on function private.create_series_booking(uuid, uuid) is
  'B37, 03 SB-1: the standing weekly seat made by the accept of a weekly request; the series, trip and member locks are the caller''s.';

-- 03 §4.5 (step 5): create_ride_request.
create or replace function public.create_ride_request(
  p_trip_id uuid,
  p_pickup_lat double precision,
  p_pickup_lng double precision,
  p_pickup_label text,
  p_note text default null,
  p_scope text default 'occurrence',
  p_passenger_request_id uuid default null,
  p_expected_price_minor bigint default null,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_lat double precision;
  v_lng double precision;
  v_pin extensions.geography;
  v_label text;
  v_note text;
  v_trip public.trips;
  v_campus public.campuses;
  v_area jsonb;
  v_km double precision;
  v_expires timestamptz;
  v_conflict public.trips;
  v_max integer;
  v_id uuid;
  v_found boolean;
  v_stale uuid;
  v_until timestamptz;
begin
  -- Auth (03 §4.5): an active member.
  perform private.assert_active_member(v_uid);
  v_response := private.idem_begin(v_uid, 'create_ride_request', p_client_request_id, jsonb_build_object(
    'trip_id', p_trip_id, 'pickup_lat', p_pickup_lat, 'pickup_lng', p_pickup_lng, 'pickup_label', p_pickup_label,
    'note', p_note, 'scope', p_scope, 'passenger_request_id', p_passenger_request_id,
    'expected_price_minor', p_expected_price_minor));
  if v_response is not null then
    return v_response;
  end if;

  -- The inputs, before any lock: the pin's numbers, the label (≤ 80, required) and the note (≤ 200), normalised
  -- (08 §15.2); the scope; what later steps bring (a pin with B32, a price with X3: each refused as not_available until then).
  if p_pickup_lat is null or p_pickup_lng is null or not (p_pickup_lat between -90 and 90)
    or not (p_pickup_lng between -180 and 180) then
    perform private.invalid_input('pin', 'lat_lng');
  end if;
  v_lat := round(p_pickup_lat::numeric, 5)::double precision;
  v_lng := round(p_pickup_lng::numeric, 5)::double precision;
  v_pin := extensions.st_setsrid(extensions.st_makepoint(v_lng, v_lat), 4326)::extensions.geography;
  v_label := private.clean_text(p_pickup_label);
  if v_label is null then
    perform private.invalid_input('pickup_label', 'required');
  end if;
  if char_length(v_label) > 80 then
    perform private.invalid_input('pickup_label', 'max_length');
  end if;
  v_note := private.clean_text(p_note, true);
  -- The setting has no maximum; the column's CHECK holds 200 whatever it says (round 1).
  if char_length(v_note) > least((private.setting('request.note_max_chars') #>> '{}')::integer, 200) then
    perform private.invalid_input('note', 'max_length');
  end if;
  if p_scope is null or p_scope not in ('occurrence', 'weekly') then
    perform private.invalid_input('scope', 'one_of');
  end if;
  if p_passenger_request_id is not null then
    perform private.invalid_input('passenger_request_id', 'not_available');
  end if;
  if p_expected_price_minor is not null then
    perform private.invalid_input('expected_price_minor', 'not_available');
  end if;

  -- 0. Audit L9: a blocked member who knows a trip id is answered from an unlocked read, so they never hold the
  -- driver's trip lock, not even briefly (accept_ride_request and decline do the same). Everything else is decided
  -- under the lock below, which reads the row again.
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  if found and v_trip.driver_id is distinct from v_uid
    and coalesce(private.is_blocked_between(v_uid, v_trip.driver_id), false) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- 1. Lock the trip, then the caller (03 §1.8: trips before the per-user lock).
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  v_found := found;
  if v_found and v_trip.driver_id = v_uid then
    -- 05 §4.4: "You can't request a seat on your own trip" (invalid_input, own_trip; round 1).
    perform private.invalid_input('trip_id', 'own_trip');
  end if;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));

  -- 2. Visible to the caller: scheduled, an active driver, no block either way; else not_found (03 §1.3).
  if not v_found or v_trip.status <> 'scheduled' or v_trip.driver_id is null
    or not private.is_active_member(v_trip.driver_id) or private.is_blocked_between(v_uid, v_trip.driver_id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- 3. The expiry must be ahead (DL-11): least(departure − request.expiry_before_departure, now + request.ttl).
  v_expires := least(
    v_trip.departure_at - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer),
    v_now + make_interval(hours => (private.setting('request.ttl') #>> '{}')::integer));
  if v_expires <= v_now then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', v_expires)::text, hint = 'errors.too_late';
  end if;

  -- 4. A free seat.
  if v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'trip_full',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.trip_full';
  end if;

  -- 5. B37 (03 §4.5 step 5, SB-1): weekly only on an occurrence of an active series (not detached), and not on a weekday the
  -- caller already holds a standing seat of that series. The series row is read, not locked: the accept takes its lock (03 §1.8).
  if p_scope = 'weekly' then
    if v_trip.series_id is null or v_trip.detached
      or not exists (select 1 from public.trip_series as s where s.id = v_trip.series_id and s.status = 'active') then
      perform private.invalid_input('scope', 'not_available');
    end if;
    if exists (select 1 from public.series_bookings as sb
               where sb.series_id = v_trip.series_id and sb.passenger_id = v_uid
                 and sb.weekday = extract(isodow from v_trip.departure_at at time zone 'Asia/Beirut')::smallint
                 and sb.status in ('active', 'paused')) then
      raise exception using errcode = 'PT409', message = 'booking_conflict',
        detail = json_build_object('field', 'scope', 'series_id', v_trip.series_id)::text, hint = 'errors.booking_conflict';
    end if;
  end if;

  -- 6. The pin: inside Lebanon's box and trip.pin_distance_km from the trip's campus (04 E11), as publish_trip
  -- checks it; the two copies merge into B30's private.check_pin_area when B30 lands (decisions log).
  select * into v_campus from public.campuses as c where c.id = v_trip.campus_id;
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

  -- 7. No pending or accepted request or invite for this pair. A pending row of this pair past its expiry that the
  -- tick has not closed yet is expired here first (RQ-5; issue #202), under its own lock (03 §1.8 level 5): the
  -- reads already treat it as gone, so it must not answer duplicate_request (nor would the pending key let the
  -- insert through). The caller is its passenger, whom private.emit never tells about its own call, so no
  -- request.expired goes out.
  for v_stale in
    select r.id from public.ride_requests as r
    where r.trip_id = v_trip.id and r.passenger_id = v_uid and r.status = 'pending' and r.expires_at <= v_now
    order by r.id for update
  loop
    perform private.expire_request(v_stale, v_now);
  end loop;
  if exists (select 1 from public.ride_requests as r
             where r.trip_id = v_trip.id and r.passenger_id = v_uid and r.status in ('pending', 'accepted')) then
    raise exception using errcode = 'PT409', message = 'duplicate_request',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.duplicate_request';
  end if;

  -- 8. No live trip the caller drives that meets this one (DL-18, any campus); its bookings join with B33 (the overlap helper is B29's, not built yet).
  select * into v_conflict from public.trips as t
  where t.driver_id = v_uid and t.status in ('scheduled', 'boarding', 'in_progress')
    and tstzrange(t.departure_at, t.window_end_at) && tstzrange(v_trip.departure_at, v_trip.window_end_at)
  order by t.departure_at, t.id
  limit 1;
  if found then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('trip_id', v_conflict.id, 'departure_at', v_conflict.departure_at)::text,
      hint = 'errors.booking_conflict';
  end if;
  -- B33 part 3a (03 §4.5 step 8, DL-18): nor a live seat of the caller for the same need (the same direction on the
  -- same Beirut date, any campus) or on a trip whose window meets this one's; the detail names that trip, the
  -- caller's own. The caller's lock (level 4) is held since step 1.
  select t.* into v_conflict from public.bookings as b join public.trips as t on t.id = b.trip_id
  where b.passenger_id = v_uid and b.status in ('confirmed', 'boarded')
    and ((t.direction = v_trip.direction
        and (t.departure_at at time zone 'Asia/Beirut')::date = (v_trip.departure_at at time zone 'Asia/Beirut')::date)
      or tstzrange(t.departure_at, t.window_end_at) && tstzrange(v_trip.departure_at, v_trip.window_end_at))
  order by t.departure_at, t.id
  limit 1;
  if found then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('trip_id', v_conflict.id, 'departure_at', v_conflict.departure_at)::text,
      hint = 'errors.booking_conflict';
  end if;

  -- 8b. 08 §9.2, AC-04: the pair is kept apart after a decline between them, a request or an invite, either way.
  v_until := private.decline_cooldown_until(v_uid, v_trip.driver_id);
  if v_until > v_now then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'request.decline_cooldown_days',
        'retry_after_s', greatest(1, ceil(extract(epoch from v_until - v_now)))::integer)::text,
      hint = 'errors.rate_limited';
  end if;

  -- 9. The caps: request.max_pending_per_passenger pending (its own detail, naming the setting, as 05 §4.4 expects), then
  -- request.max_created_per_day a Beirut day (08 §14). A pending request past its expiry no longer counts (#202).
  v_max := (private.setting('request.max_pending_per_passenger') #>> '{}')::integer;
  if (select count(*) from public.ride_requests as r where r.passenger_id = v_uid and r.kind = 'request'
        and r.status = 'pending' and r.expires_at > v_now) >= v_max then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'request.max_pending_per_passenger', 'max', v_max)::text,
      hint = 'errors.rate_limited';
  end if;
  perform private.rl_hit('create_ride_request', v_uid::text,
    (private.setting('request.max_created_per_day') #>> '{}')::integer, interval '1 day');

  -- RQ-1: the pending request; the driver is told (03 §3.20: request.created, a push).
  begin
    insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, note,
      status, expires_at, weekly_weekday)
    values ('request', v_trip.id, v_uid, v_trip.driver_id, p_scope::public.request_scope, v_pin, v_label, v_note, 'pending', v_expires,
      case when p_scope = 'weekly' then extract(isodow from v_trip.departure_at at time zone 'Asia/Beirut')::smallint end)
    returning id into v_id;
  exception
    when unique_violation then
      -- 02 §6.4.3: the pending key, if a concurrent call got there first.
      raise exception using errcode = 'PT409', message = 'duplicate_request',
        detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.duplicate_request';
    when check_violation then
      -- A table CHECK the steps above did not foresee: its message would hold the row (the pickup, the note), so
      -- only the field and the rule go out, as in publish_trip (round 1).
      perform private.invalid_input('request', 'check');
  end;
  perform private.emit('request.created', v_trip.driver_id,
    -- 03 §3.20: campus_id in ctx, the app renders the short name (T-CAMP-9; round 1).
    jsonb_build_object('request_id', v_id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
      'direction', v_trip.direction),
    'request.created:' || v_id::text);
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('request_id', v_id,
    'expires_at', v_expires, 'price_seen_minor', null));
end;
$$;
revoke all on function public.create_ride_request(uuid, double precision, double precision, text, text, text, uuid, bigint, uuid)
  from public, anon, service_role;
grant execute on function public.create_ride_request(uuid, double precision, double precision, text, text, text, uuid, bigint, uuid)
  to authenticated;
comment on function public.create_ride_request(uuid, double precision, double precision, text, text, text, uuid, bigint, uuid) is
  'B31, B37, 03 §4.5: asks for a seat on a published trip from a pickup pin, with an optional note, once or every week on a series occurrence; the driver is told; a blocked caller is answered not_found before the trip is locked.';

-- 03 §4.5, SB-1: accept_ride_request.
create or replace function public.accept_ride_request(
  p_request_id uuid,
  p_route_quote_id uuid,
  p_ack_late_risk boolean default false,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v public.ride_requests;
  v_trip public.trips;
  v_quote private.route_quotes;
  v_new jsonb;
  v_eta timestamptz;
  v_arrival timestamptz;
  v_window_end timestamptz;
  v_booking uuid;
  v_version integer;
  v_constraint text;
  v_member uuid;
  v_pin public.passenger_requests;
  v_date date;
  v_n integer;
  v_other uuid;
begin
  -- 1-2. An active member; a replay returns its stored response (03 §1.4).
  perform private.assert_active_member(v_uid);
  v_response := private.idem_begin(v_uid, 'accept_ride_request', p_client_request_id, jsonb_build_object(
    'request_id', p_request_id, 'route_quote_id', p_route_quote_id, 'ack_late_risk', coalesce(p_ack_late_risk, false)));
  if v_response is not null then
    return v_response;
  end if;

  -- 3. The request, unlocked (its kind, trip, passenger and pin never change), and only the counterpart goes on: the
  -- driver of a request's trip, the passenger of an invite. Anyone else gets not_found before any lock, so a
  -- stranger never holds another trip's lock; re-checked under the locks.
  select * into v from public.ride_requests as r where r.id = p_request_id;
  if not found
    or v.passenger_id is distinct from v_uid and v.kind = 'invite'
    or v.kind = 'request' and not exists (select 1 from public.trips as t where t.id = v.trip_id and t.driver_id = v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;

  -- B37 (03 §1.8 level 1): a weekly request's series first, FOR NO KEY UPDATE (FOR UPDATE would deadlock with a driver's cancel of
  -- the trip, which holds the trip and needs only KEY SHARE on its series), before the trip. The trip's series never changes
  -- after it is materialised except to null when the series row goes, so the unlocked read is safe; re-checked under the locks.
  if v.scope = 'weekly' then
    perform 1 from public.trip_series as s
    where s.id = (select t.series_id from public.trips as t where t.id = v.trip_id) for no key update;
  end if;
  -- 4-7. 03 §1.8: the trip (level 3); the passenger and the driver (level 4, in ascending id: a from-campus window
  -- that grows is checked against both members' other plans, review round 1); the caller still active (RC-18); the
  -- request (level 5).
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  for v_member in
    select distinct m from unnest(array[v.passenger_id, v_trip.driver_id]) as m where m is not null order by m
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_member));
  end loop;
  perform private.assert_active_member(v_uid);
  -- An invite's pin, locked before the request as the pin's own removal does (it locks the pin, then updates the
  -- invites): the other order would deadlock with it.
  if v.kind = 'invite' and v.passenger_request_id is not null then
    select * into v_pin from public.passenger_requests as p where p.id = v.passenger_request_id for update;
  end if;
  select * into v from public.ride_requests as r where r.id = p_request_id for update;

  -- 8-9. Not the counterpart, or a block either way: not_found, as every read of the request answers (03 §1.3: never
  -- reveal a block; the part 2c review). Nothing is cancelled here: a raise commits nothing, and the cancel of a
  -- request a new block separates is the block's own (03 RQ-6).
  if (v.kind = 'invite' and v.passenger_id is distinct from v_uid)
    or (v.kind = 'request' and v_trip.driver_id is distinct from v_uid)
    or private.is_blocked_between(v_trip.driver_id, v.passenger_id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;
  if v.status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['pending'])::text, hint = 'errors.invalid_state';
  end if;

  -- 10. Past its expiry: expired and the passenger told, committed and returned (T-RQ-5).
  if v_now >= v.expires_at then
    perform private.expire_request(v.id, v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'expired'));
  end if;

  -- 11. The other member no longer active (the passenger of a request, the driver of an invite): cancelled, committed
  -- and returned; nobody told. An invite whose pin is no longer open is cancelled the same way, pin_closed (the pin's
  -- own removal closes its invites, so this holds only for a race); fail closed.
  v_other := case v.kind when 'invite' then v_trip.driver_id else v.passenger_id end;
  if not private.is_active_member(v_other) then
    perform private.cancel_request(v.id, 'party_inactive', v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'unavailable'));
  end if;
  if v.kind = 'invite' and v_pin.status is distinct from 'open' then
    perform private.cancel_request(v.id, 'pin_closed', v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'unavailable'));
  end if;

  -- 12-13. The trip still open, a free seat (a full trip keeps the request pending, 03 §3.4).
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_trip.seats_booked >= v_trip.seats_total then
    raise exception using errcode = 'PT409', message = 'seat_unavailable',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.seat_unavailable';
  end if;

  -- 14. DL-18: the passenger holds no seat for the same need, and no trip it drives or seat it holds meets this
  -- trip's window. The detail never names the passenger's other plans (they are not the driver's to know).
  if private.user_has_booking_same_need(v.passenger_id, v_trip.direction,
      (v_trip.departure_at at time zone 'Asia/Beirut')::date)
    or private.user_has_overlap(v.passenger_id, v_trip.departure_at, v_trip.window_end_at) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
  end if;

  -- 15. The request's own insert quote, or the invite's fresh invite quote of the passenger's own asking (03 §3.7;
  -- its new stop within 1 m of the pin): quote_unknown, route_changed, quote_mismatch, quote_expired.
  if v.kind = 'invite' then
    v_quote := private.check_invite_quote(p_route_quote_id, v_trip.id, v_pin.id, v_uid, v_now);
  else
    v_quote := private.check_insert_quote(p_route_quote_id, v_trip.id, v.id, v_now);
  end if;
  select s.x into v_new from jsonb_array_elements(v_quote.stops) as s (x) where s.x ->> 'stop_id' is null;
  v_eta := (v_new ->> 'eta_at')::timestamptz;
  v_arrival := (v_quote.stops -> (jsonb_array_length(v_quote.stops) - 1) ->> 'eta_at')::timestamptz;
  -- 02 §6.3.3: the trip's window after the insertion; a from-campus arrival may lengthen it, so the passenger's
  -- overlaps are checked again on the longer window, and the driver's own (DL-18: a seat the driver holds, or
  -- another trip it drives; review round 1). The riders already on the trip keep their bookings' window copies, as a
  -- driver's edit leaves them (03 §3.8; decisions log).
  v_window_end := coalesce(v_trip.latest_arrival_at, v_arrival, v_trip.departure_at + interval '2 hours')
    + interval '30 minutes';
  if v_window_end > v_trip.window_end_at
    and private.user_has_overlap(v.passenger_id, v_trip.departure_at, v_window_end) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
  end if;
  if v_window_end > v_trip.window_end_at
    and private.user_has_overlap(v_trip.driver_id, v_trip.departure_at, v_window_end, v_trip.id) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'route_quote_id')::text, hint = 'errors.booking_conflict';
  end if;

  -- 16. 03 §3.7: to the campus, a quote that breaks the promise needs the driver's acknowledgement (T-ST-2, T-ST-3);
  -- an invite's driver acknowledged when inviting, so the passenger acks nothing.
  if v.kind = 'request' and v_trip.direction = 'to_campus' and v_quote.breaks_promise
    and not coalesce(p_ack_late_risk, false) then
    raise exception using errcode = 'PT409', message = 'late_risk_not_acknowledged',
      detail = json_build_object('campus_eta_at', v_quote.campus_eta_at, 'latest_arrival_at', v_trip.latest_arrival_at,
        'late_by_s', coalesce(v_quote.late_by_s,
          greatest(0, extract(epoch from v_quote.campus_eta_at - v_trip.latest_arrival_at))::integer))::text,
      hint = 'errors.late_risk_not_acknowledged';
  end if;

  -- 03 DL-13, T-ST-7: a fresh quote that breaks the promise the invite quote kept, or a detour grown by more than
  -- invite.max_detour_growth_s, makes the invite stale: expired (route_changed), the driver told, outcome returned.
  if v.kind = 'invite' and (v_quote.detour_s - coalesce(v.detour_s, 0)
        > (private.setting('invite.max_detour_growth_s') #>> '{}')::integer
      or v_trip.direction = 'to_campus' and v_quote.breaks_promise and not coalesce(v.breaks_promise, false)) then
    update public.ride_requests as r set status = 'expired', closed_reason = 'route_changed', decided_at = v_now
    where r.id = v.id;
    perform private.emit('invite.expired', v_trip.driver_id,
      jsonb_build_object('request_id', v.id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction), 'invite.expired:' || v.id::text);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'invite_stale'));
  end if;

  -- The writes, in 03 §1.8's order: the siblings (level 5), the booking (6), the quote on the trip, the moved
  -- bookings and the stops (3, 6, 7). An overlap the checks above could not see (a concurrent seat of the
  -- passenger, or the driver's next trip meeting a longer from-campus window) is booking_conflict (03 §1.3: 23P01
  -- never reaches the client).
  -- RQ-2: the invite takes the pin's exact point and label now (S0-96); the apply below reads them from the request.
  v_date := (v_trip.departure_at at time zone 'Asia/Beirut')::date;
  if v.kind = 'invite' then
    update public.ride_requests as r set pickup_point = v_pin.pin, pickup_label = v_pin.pin_label where r.id = v.id;
    v.pickup_label := v_pin.pin_label;
  end if;
  -- RQ-4, PR-2: the passenger's other pending invites from a pin this seat matches are withdrawn, pin_matched, their
  -- drivers told in-app; the other pending requests and invites of the same need go in withdraw_siblings.
  with w as (
    update public.ride_requests as r set status = 'withdrawn', closed_reason = 'pin_matched', decided_at = v_now
    where r.passenger_id = v.passenger_id and r.id <> v.id and r.kind = 'invite' and r.status = 'pending'
      and exists (select 1 from public.passenger_requests as p where p.id = r.passenger_request_id and p.status = 'open'
        and p.direction = v_trip.direction and p.local_date = v_date)
    returning r.id, r.driver_id, r.trip_id)
  select count(*) into v_n from (
    select private.emit('request.auto_withdrawn', w.driver_id,
      jsonb_build_object('request_id', w.id, 'trip_id', w.trip_id, 'campus_id', t.campus_id, 'direction', t.direction),
      'request.auto_withdrawn:' || w.id::text, v_now)
    from w join public.trips as t on t.id = w.trip_id) as e;
  perform private.withdraw_siblings(v.id, v_now);
  begin
    insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label,
      pickup_offset_s, window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
    values (v_trip.id, v.passenger_id, v_trip.driver_id, v.id, 'confirmed', v.pickup_label,
      extract(epoch from v_eta - v_trip.departure_at)::integer, v_trip.departure_at, v_window_end, v_now,
      v_trip.edit_seq,
      -- 02 §6.4.5: the time on board, from the quote: the pickup to the campus, or the campus to the drop-off.
      case when v_trip.direction = 'to_campus' then extract(epoch from v_arrival - v_eta)::integer
        else extract(epoch from v_eta - v_trip.departure_at)::integer end,
      private.rules_snapshot())
    returning id into v_booking;
    v_version := private.apply_insertion_quote(v_trip.id, v_quote.id, v_booking, v_now);
    -- B37, SB-1: a weekly request makes the standing seat beside its first booking (the other occurrences and the renewals: part 3).
    if v.scope = 'weekly' then
      perform private.create_series_booking(v_booking, v.id);
    end if;
  exception
    when exclusion_violation or unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint in ('bookings_no_overlap', 'trips_no_overlap', 'bookings_live_key', 'bookings_ride_request_key',
        'series_bookings_live_key') then
        raise exception using errcode = 'PT409', message = 'booking_conflict',
          detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
      end if;
      raise;
    when check_violation then
      -- A CHECK the quote check did not foresee: its message would hold the row, so only the field goes out.
      perform private.invalid_input('p_route_quote_id', 'check');
  end;
  update public.ride_requests as r set status = 'accepted', booking_id = v_booking, decided_at = v_now
  where r.id = v.id;
  -- PR-2: the passenger now holds a seat for this need, so its open pins for the direction and day are matched.
  update public.passenger_requests as p set status = 'matched', matched_booking_id = v_booking
  where p.passenger_id = v.passenger_id and p.status = 'open' and p.direction = v_trip.direction
    and p.local_date = v_date;

  -- 03 §3.20: the passenger is told (a push); the trail (03 §1.7); the open trip screens refresh (02 §7.2).
  perform private.emit(case v.kind when 'invite' then 'invite.accepted' else 'request.accepted' end,
    case v.kind when 'invite' then v_trip.driver_id else v.passenger_id end,
    jsonb_build_object('request_id', v.id, 'trip_id', v_trip.id, 'booking_id', v_booking, 'campus_id', v_trip.campus_id,
      'direction', v_trip.direction),
    case v.kind when 'invite' then 'invite.accepted:' else 'request.accepted:' end || v.id::text);
  perform private.audit(v_uid, 'booking.create', 'booking', v_booking::text, jsonb_build_object('trip_id', v_trip.id));
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq, 'route_version', v_version));
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('outcome', 'accepted', 'booking_id', v_booking, 'price_locked_minor', null));
end;
$$;
revoke all on function public.accept_ride_request(uuid, uuid, boolean, uuid) from public, anon, service_role;
grant execute on function public.accept_ride_request(uuid, uuid, boolean, uuid) to authenticated;
comment on function public.accept_ride_request(uuid, uuid, boolean, uuid) is
  'B33, B32, 03 §4.5: the driver accepts a pending seat request with its insert quote, the passenger a pending invite with a fresh invite quote; the booking, the stop and the route, the siblings withdrawn, the pin matched.';

-- 03 §3.18, SB-4: deletion_effects.
create or replace function private.deletion_effects(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_trips integer := 0;
  v_seats integer := 0;
  v_requests integer := 0;
  v_sb public.series_bookings;
  v_other uuid;
  v_n integer;
begin
  -- §1.8 level 1, review round 2: the member's own live series and every series where the member holds a live standing seat, in one
  -- ascending pass, before any user lock: a resume or an end of that series takes its seats (trigger) and then its driver's user
  -- lock, so a member who held a user lock and then waited for a seat deadlocked with it.
  perform 1 from public.trip_series as s
  where (s.driver_id = p_uid and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
  perform 1 from public.trips as t where t.id in (select private.sanction_trips(p_uid, 'infinity')
    union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) order by t.id for update;
  -- 03 §1.8 level 4: every user lock the cancellations will need (the member's, and each passenger's of a trip to cancel) is
  -- taken here, in one ascending pass, before anything is cancelled: a driver's interrupt_trip locks its passengers in ascending
  -- order, so the member's own lock taken first (and a lower-id passenger's later, in deletion_cancel_trip) could deadlock with it.
  for v_id in
    select u.id from (
      select p_uid as id
      union
      select b.passenger_id from public.bookings as b
      where b.trip_id in (select x from private.sanction_trips(p_uid, 'infinity') as x
          where x not in (select r from private.running_trips(p_uid) as r))
        and b.status in ('confirmed', 'boarded') and b.passenger_id is not null) as u order by u.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_id));
  end loop;
  for v_id in select x from private.sanction_trips(p_uid, 'infinity') as x
    where x not in (select r from private.running_trips(p_uid) as r) order by 1 loop
    perform private.deletion_cancel_trip(v_id, p_now);
    v_trips := v_trips + 1;
  end loop;
  -- B37 (03 §3.18, SB-4; §1.8 level 6, before the bookings; the result keeps its three counts, which the audit catalogue's
  -- account.deletion_requested lists): the member's standing seats end with it (a live one needs its passenger,
  -- so the profile's delete would fail on its check), and so do those on the series of a deleted driver, which end below. The other
  -- side is told (a push, as SB-4 asks).
  -- The member's pending requests first (§1.8 level 5): a driver's deletion takes a passenger's request in deletion_cancel_trip and
  -- then its standing seat, so taking them the other way round here deadlocks with it (review round 1).
  perform 1 from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r;
  for v_id in
    select sb.id from public.series_bookings as sb
    where sb.status in ('active', 'paused')
      and (sb.passenger_id = p_uid or sb.series_id in (select s.id from public.trip_series as s where s.driver_id = p_uid))
    order by sb.id for update of sb
  loop
    update public.series_bookings as sb set status = 'ended', ended_at = p_now,
      ended_reason = case when sb.passenger_id = p_uid then 'member_deleted' else 'series_ended' end
    where sb.id = v_id returning * into v_sb;
    v_other := case when v_sb.passenger_id = p_uid then v_sb.driver_id else v_sb.passenger_id end;
    if v_other is not null then
      perform private.emit('series_booking.ended', v_other,
        jsonb_build_object('series_booking_id', v_sb.id, 'series_id', v_sb.series_id, 'campus_id', s.campus_id,
          'direction', s.direction), 'series_booking.ended:' || v_sb.id::text)
      from public.trip_series as s where s.id = v_sb.series_id;
    end if;
  end loop;
  for v_id in select s.booking_id from private.sanction_seats(p_uid, 'infinity') as s order by s.booking_id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
    perform private.emit('booking.cancelled_by_passenger', b.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'late', false), 'booking.cancelled_by_passenger:' || v_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id and b.driver_id is not null;
    perform private.broadcast('trip:' || t.id::text, 'trip.updated', jsonb_build_object('trip_id', t.id,
      'edit_seq', t.edit_seq, 'route_version', t.route_version))
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
    v_seats := v_seats + 1;
  end loop;
  for v_id in
    select r.id from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r
  loop
    perform private.cancel_request(v_id, 'party_inactive', p_now);
    v_requests := v_requests + 1;
  end loop;
  update public.passenger_requests as p set status = 'cancelled' where p.passenger_id = p_uid and p.status = 'open';
  get diagnostics v_n = row_count;
  v_requests := v_requests + v_n;
  update public.trip_series as s set status = 'ended', ended_at = p_now, paused_until = null
  where s.driver_id = p_uid and s.status in ('active', 'paused');
  return jsonb_build_object('trips_cancelled', v_trips, 'seats_cancelled', v_seats, 'requests_cancelled', v_requests);
end;
$$;
revoke all on function private.deletion_effects(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.deletion_effects(uuid, timestamptz) is
  'B43, 03 §3.18: ends what a scheduled deletion ends at once (trips and seats not yet started, requests, pins, series), taking the series locks FOR NO KEY UPDATE and the user locks in one ascending pass (03 §1.8); safe to run again.';

-- 08 §20.10: the export names the weekday a weekly request asked for beside its scope, since the departure shown with the request
-- can be another day by then (the driver moved the occurrence; round 2). private.export_data is 20261222630000's, word for word
-- but for the one line marked B37 (the grants and the comment are 20261222120000's, kept by create or replace).
create or replace function private.export_data(p_uid uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'format', 'cousj-export/1',
    'generated_at', now(),
    -- 02 §6.1.1, §6.1.2: the profile and the private part. The e-mail is the one the identity provider gave at
    -- the latest sign-in (02 §6.1.3); the Verified mark's date is the member's own (OQ-ST-24).
    'account', (
      select jsonb_build_object(
        'first_name', p.first_name,
        'last_name', p.last_name,
        'email', (select l.email from private.identity_links as l where l.user_id = p.id
          order by l.last_sso_at desc nulls last limit 1),
        'faculty_code', p.faculty_code,
        'home_campus_code', (select c.code from public.campuses as c where c.id = p.home_campus_id),
        'verified_at', p.verified_at,
        'account_status', pp.account_status,
        'suspended_until', pp.suspended_until,
        'status_changed_at', pp.status_changed_at,
        'onboarded_at', pp.onboarded_at,
        'locale', pp.locale,
        'accept_invites', pp.accept_invites,
        'deletion_requested_at', pp.deletion_requested_at,
        'created_at', pp.created_at,
        'updated_at', pp.updated_at)
      from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
      where p.id = p_uid),
    -- Staff roles the member holds (user_roles.role, granted_at); who granted them and why stay with the admins.
    'staff_roles', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'granted_at', r.granted_at)
        order by r.granted_at, r.role), '[]')
      from public.user_roles as r where r.user_id = p_uid),
    'attestations', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'text_version', a.text_version,
          'attested_at', a.attested_at, 'valid_until', a.valid_until, 'withdrawn_at', a.withdrawn_at)
        order by a.attested_at, a.id), '[]')
      from public.attestations as a where a.user_id = p_uid),
    'consents', (
      select coalesce(jsonb_agg(jsonb_build_object('purpose', c.purpose, 'action', c.action,
          'text_version', c.text_version, 'source', c.source, 'at', c.created_at)
        order by c.created_at, c.id), '[]')
      from public.consents as c where c.user_id = p_uid),
    -- Who the member blocked is not listed: it would name another member. The count and the dates are the
    -- member's own.
    'blocks', (
      select coalesce(jsonb_agg(jsonb_build_object('at', b.created_at) order by b.created_at), '[]')
      from public.blocks as b where b.blocker_id = p_uid),
    -- Trips as the driver, with their stops of the driver and the campus; the passengers' stops stay out.
    'trips', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'trip_id', t.id,
          'series_id', t.series_id,
          'occurrence_date', t.occurrence_date,
          'campus_code', c.code,
          'direction', t.direction,
          'start_label', t.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(t.home_pin::extensions.geometry), extensions.st_y(t.home_pin::extensions.geometry)),
          'departure_at', t.departure_at,
          'latest_arrival_at', t.latest_arrival_at,
          'planned_arrival_at', t.planned_arrival_at,
          'seats_total', t.seats_total,
          'seats_booked', t.seats_booked,
          'status', t.status,
          'route_distance_m', t.route_distance_m,
          'route_duration_s', t.route_duration_s,
          'notes', t.notes,
          'boarding_at', t.boarding_at,
          'started_at', t.started_at,
          'driver_started_at', t.driver_started_at,
          'arrived_at', t.arrived_at,
          'completed_at', t.completed_at,
          'arrival_source', t.arrival_source,
          'late_status', t.late_status,
          'late_by_s', t.late_by_s,
          'cancelled_at', t.cancelled_at,
          'cancel_reason_code', t.cancel_reason_code,
          'cancel_reason_text', t.cancel_reason_text,
          'late_cancel', t.late_cancel,
          'created_at', t.created_at,
          'updated_at', t.updated_at,
          'stops', (
            select coalesce(jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
                'point', case when s.point is not null then jsonb_build_array(
                  extensions.st_x(s.point::extensions.geometry), extensions.st_y(s.point::extensions.geometry)) end,
                'planned_eta_at', s.planned_eta_at, 'status', s.status) order by s.seq), '[]')
            from public.trip_stops as s
            where s.trip_id = t.id and (s.kind in ('origin', 'destination') or s.owner_id = p_uid)),
          'changes', (
            select coalesce(jsonb_agg(jsonb_build_object('edit_seq', ch.edit_seq, 'fields', ch.fields,
                'at', ch.created_at) order by ch.edit_seq), '[]')
            from public.trip_changes as ch where ch.trip_id = t.id))
        order by t.departure_at, t.id), '[]')
      from public.trips as t join public.campuses as c on c.id = t.campus_id
      where t.driver_id = p_uid),
    'trip_series', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'series_id', s.id,
          'campus_code', c.code,
          'direction', s.direction,
          'start_label', s.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(s.home_pin::extensions.geometry), extensions.st_y(s.home_pin::extensions.geometry)),
          'weekdays', s.weekdays,
          'local_departure_time', s.local_departure_time,
          'local_latest_arrival_time', s.local_latest_arrival_time,
          'tz', s.tz,
          'seats_total', s.seats_total,
          'notes', s.notes,
          'starts_on', s.starts_on,
          'ends_on', s.ends_on,
          'skip_holidays', s.skip_holidays,
          'status', s.status,
          'paused_until', s.paused_until,
          'ended_at', s.ended_at,
          'created_at', s.created_at,
          'updated_at', s.updated_at,
          'exceptions', (
            select coalesce(jsonb_agg(jsonb_build_object('local_date', x.local_date, 'kind', x.kind)
              order by x.local_date, x.id), '[]')
            from public.trip_series_exceptions as x where x.series_id = s.id))
        order by s.created_at, s.id), '[]')
      from public.trip_series as s join public.campuses as c on c.id = s.campus_id
      where s.driver_id = p_uid),
    -- The sharing sessions of the member's trips: when, under which notice, how they ended. Never a position.
    'live_sessions', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', l.trip_id, 'consent_version', l.consent_version,
          'started_at', l.started_at, 'expires_at', l.expires_at, 'ended_at', l.ended_at,
          'end_reason', l.end_reason) order by l.started_at, l.id), '[]')
      from public.live_sessions as l where l.driver_id = p_uid),
    -- Requests and invites as the passenger, each with its trip's campus, direction and time; the driver is not named.
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'request_id', r.id,
          'kind', r.kind,
          'scope', r.scope,
          'weekly_weekday', r.weekly_weekday, -- B37 (round 2)
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'pickup_label', r.pickup_label,
          'pickup_point', case when r.pickup_point is not null then jsonb_build_array(
            extensions.st_x(r.pickup_point::extensions.geometry), extensions.st_y(r.pickup_point::extensions.geometry)) end,
          'note', r.note,
          'status', r.status,
          'closed_reason', r.closed_reason,
          'expires_at', r.expires_at,
          'decided_at', r.decided_at,
          'booking_id', r.booking_id,
          'passenger_request_id', r.passenger_request_id,
          'created_at', r.created_at,
          'updated_at', r.updated_at)
        order by r.created_at, r.id), '[]')
      from public.ride_requests as r
      join public.trips as t on t.id = r.trip_id
      join public.campuses as c on c.id = t.campus_id
      where r.passenger_id = p_uid),
    -- The member's own "I need a ride" pins.
    'pins', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'pin_id', q.id,
          'campus_code', c.code,
          'direction', q.direction,
          'pin_label', q.pin_label,
          'pin_point', jsonb_build_array(
            extensions.st_x(q.pin::extensions.geometry), extensions.st_y(q.pin::extensions.geometry)),
          'time_kind', q.time_kind,
          'local_date', q.local_date,
          'local_time', q.local_time,
          'needed_at', q.needed_at,
          'note', q.note,
          'status', q.status,
          'matched_booking_id', q.matched_booking_id,
          'expires_at', q.expires_at,
          'created_at', q.created_at,
          'updated_at', q.updated_at)
        order by q.created_at, q.id), '[]')
      from public.passenger_requests as q join public.campuses as c on c.id = q.campus_id
      where q.passenger_id = p_uid),
    -- Bookings as the passenger. The driver is not named, and the driver's reason for a cancellation stays out.
    'bookings', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'booking_id', b.id,
          'status', b.status,
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'ride_request_id', b.ride_request_id,
          'pickup_label', b.pickup_label,
          'pickup_offset_s', b.pickup_offset_s,
          'window_start_at', b.window_start_at,
          'window_end_at', b.window_end_at,
          'confirmed_at', b.confirmed_at,
          'free_cancel_until', b.free_cancel_until,
          'at_pickup_at', b.at_pickup_at,
          'boarded_at', b.boarded_at,
          'completed_at', b.completed_at,
          'arrival_source', b.arrival_source,
          'late_by_s', b.late_by_s,
          'absent_marked_at', b.absent_marked_at,
          'driver_no_show_reported_at', b.driver_no_show_reported_at,
          'cancelled_at', b.cancelled_at,
          'cancel_reason_code', b.cancel_reason_code,
          'cancel_reason_text', case when b.status = 'cancelled_by_passenger' then b.cancel_reason_text end,
          'late_cancel', b.late_cancel,
          'created_at', b.created_at,
          'updated_at', b.updated_at)
        order by b.created_at, b.id), '[]')
      from public.bookings as b
      join public.trips as t on t.id = b.trip_id
      join public.campuses as c on c.id = t.campus_id
      where b.passenger_id = p_uid),
    -- The member's own arrival taps and detections, as the driver or as a passenger.
    'arrival_events', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', e.trip_id, 'booking_id', e.booking_id,
          'kind', e.kind, 'source', e.source, 'client_ts', e.client_ts, 'received_at', e.received_at,
          'effective_ts', e.effective_ts, 'late_by_s', e.late_by_s, 'flags', e.flags, 'evidence', e.evidence)
        order by e.received_at, e.id), '[]')
      from public.arrival_events as e where e.actor_id = p_uid),
    -- Both sides' messages of the member's own conversations (08 §20.10); the other member is not named. As in the
    -- app, a conversation past its purge date is gone (a held one would show that a report exists), and a message the
    -- other member sent and a moderator hid stays out. The close and read-only dates are not shown: a block sets
    -- them, and they would say who blocked whom.
    'conversations', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'conversation_id', v.id,
          'trip_id', v.trip_id,
          'booking_id', v.booking_id,
          'as', case when v.driver_id = p_uid then 'driver' else 'passenger' end,
          'opened_at', v.opened_at,
          'messages', (
            select coalesce(jsonb_agg(jsonb_build_object('mine', coalesce(m.sender_id = p_uid, false), 'kind', m.kind,
                'body', m.body, 'quick_reply_code', m.quick_reply_code, 'hidden_at', m.hidden_at,
                'at', m.created_at) order by m.created_at, m.id), '[]')
            from public.messages as m
            where m.conversation_id = v.id and (m.sender_id = p_uid or m.hidden_at is null)))
        order by v.opened_at, v.id), '[]')
      from public.conversations as v
      where p_uid in (v.driver_id, v.passenger_id) and v.purge_after > now()),
    -- The last 90 days of the inbox, with the context cut to the member's own ids, instants and codes.
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object('type', n.type, 'ctx', private.export_notification_ctx(n.ctx), 'read_at', n.read_at,
          'at', n.created_at) order by n.created_at, n.id), '[]')
      from public.notifications as n
      where n.user_id = p_uid and n.created_at > now() - interval '90 days'),
    -- The member's marks (no-shows, late cancellations, late arrivals), without who resolved them.
    'reliability_events', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'kind', r.kind, 'trip_id', r.trip_id,
          'booking_id', r.booking_id, 'lead_s', r.lead_s, 'minutes_late', r.minutes_late,
          'reason_text', r.reason_text, 'status', r.status, 'contest_until', r.contest_until,
          'resolved_at', r.resolved_at, 'at', r.created_at) order by r.created_at, r.id), '[]')
      from public.reliability_events as r where r.user_id = p_uid),
    -- Contests the member is a party to. The opener's note is the opener's: the other side, and a contest the system
    -- opened, do not get it.
    'disputes', (
      select coalesce(jsonb_agg(jsonb_build_object('dispute_id', d.id, 'subject', d.subject,
          'trip_id', d.trip_id, 'booking_id', d.booking_id,
          'as', case when d.opened_by = p_uid then 'opener' when d.against_user_id = p_uid then 'against'
            else 'party' end,
          'reason_code', d.reason_code,
          'note', case when d.opened_by = p_uid then d.note end,
          'status', d.status, 'decision', d.decision, 'decision_detail', d.decision_detail,
          'window_ends_at', d.window_ends_at, 'resolved_at', d.resolved_at, 'opened_at', d.opened_at)
        order by d.opened_at, d.id), '[]')
      from private.export_disputes(p_uid) as d),
    -- Reports the member filed, with their status only (08 §20.10): never the note, the evidence or the staff.
    'reports_filed', (
      select coalesce(jsonb_agg(jsonb_build_object('report_id', r.id, 'target_kind', r.target_kind,
          'category', r.category, 'status', r.status, 'at', r.created_at, 'closed_at', r.closed_at)
        order by r.created_at, r.id), '[]')
      from public.reports as r where r.reporter_id = p_uid),
    -- Actions taken against the member: what 02 §6.7.3 grants the target, without the reason, the moderator or
    -- the report ids.
    'moderation_actions', (
      select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'suspend_days', a.suspend_days,
          'starts_at', a.starts_at, 'ends_at', a.ends_at, 'content_kind', a.content_kind,
          'user_message', a.user_message, 'at', a.created_at) order by a.created_at, a.id), '[]')
      from public.moderation_actions as a where a.target_user_id = p_uid),
    -- "Who accessed my data" (Law 81 Art. 99; 08 §20.10): each staff read of the member's page, a staff search
    -- that listed the member, and each staff read of a contest the member is in or of a report the member filed,
    -- with the time, the staff role (moderator or admin) and the stated reason; never the staff member's name or
    -- id. A new read code in the audit catalogue is added here, on purpose.
    'staff_access', (
      select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'role', a.actor_kind, 'action', a.action,
          'reason', a.reason) order by a.at, a.id), '[]')
      from (
        select x.* from private.audit_log as x
        where x.entity = 'user' and x.entity_id = p_uid::text and x.action = 'user.view'
        union all
        select x.* from private.audit_log as x
        where x.entity = 'search' and x.action = 'user.search' and x.diff -> 'result_ids' ? p_uid::text
        union all
        select x.* from private.audit_log as x
        where x.entity = 'dispute' and x.action = 'dispute.view'
          and x.entity_id in (select d.id::text from private.export_disputes(p_uid) as d)
        union all
        select x.* from private.audit_log as x
        where x.entity = 'report' and x.action in ('report.view', 'report.conversation_view')
          and x.entity_id in (select r.id::text from public.reports as r where r.reporter_id = p_uid)
      ) as a
      where a.actor_kind in ('moderator', 'admin'))
  )
$$;
