-- B39 (c), the word filter on request and invite notes (design 08 §9.2, §9.4; decision "B35 part 2c" (3)): a note
-- with a listed term is refused as a chat line is (returned with response.status 400, so the hit commits), counts
-- with chat lines, and stores nothing.

-- The filter for one note: null lets it through. A refusal forgets the call's idempotency row (the caller's
-- idem_begin made it, and nothing was done), so a resend is filtered again rather than found unfinished; the hit
-- itself is counted once (private.filter_refusal's marker). Call it after every other lock. Owner only.
-- replaces: public.create_ride_request 20261225335950
-- replaces: public.create_invite 20261221060000

create function private.note_refusal(p_uid uuid, p_note text, p_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_note is null then
    return null;
  end if;
  perform private.filter_cap(p_uid);
  if not private.community_rules_hit(p_note) then
    return null;
  end if;
  delete from private.idempotency_keys as k where k.user_id = p_uid and k.key = p_request_id;
  return private.filter_refusal(p_uid, 'trip', 'note', p_request_id, p_note);
end;
$$;
revoke all on function private.note_refusal(uuid, text, uuid) from public, anon, authenticated, service_role;

-- 03 §4.5: create_ride_request as 20261225335950 and create_invite as 20261221060000 wrote them, with the filter.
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
  v_refusal jsonb;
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
      or not exists (select 1 from public.trip_series as s
                     where s.id = v_trip.series_id and s.status = 'active'
                       -- a driver moved the occurrence to a day the series does not run (it stays undetached): no weekly ask for it
                       and extract(isodow from v_trip.departure_at at time zone 'Asia/Beirut')::smallint = any (s.weekdays)) then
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

  -- 8c. The community-rules filter on the note (08 §9.4; B39), after the checks above (so a listed and a clean note
  -- fail them alike) and before the caps (so a refused note spends none). Its lock is the last one taken (03 §1.8).
  v_refusal := private.note_refusal(v_uid, v_note, p_client_request_id);
  if v_refusal is not null then
    return v_refusal;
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

create or replace function public.create_invite(
  p_trip_id uuid,
  p_passenger_request_id uuid,
  p_note text default null,
  p_route_quote_id uuid default null,
  p_ack_late_risk boolean default false,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_refusal jsonb;
  v_note text;
  v_trip public.trips;
  v_pin public.passenger_requests;
  v_expires timestamptz;
  v_until timestamptz;
  v_max integer;
  v_quote private.route_quotes;
  v_id uuid;
begin
  -- Auth (03 §4.5): the trip's driver, an active member with a valid driver attestation.
  perform private.assert_driver(v_uid);
  v_response := private.idem_begin(v_uid, 'create_invite', p_client_request_id, jsonb_build_object(
    'trip_id', p_trip_id, 'passenger_request_id', p_passenger_request_id, 'note', p_note,
    'route_quote_id', p_route_quote_id, 'ack_late_risk', p_ack_late_risk));
  if v_response is not null then
    return v_response;
  end if;

  -- The note (≤ 200 after 08 §15.2's normalisation; S0-104 sends it empty, the RPC still takes one).
  v_note := private.clean_text(p_note, true);
  if char_length(v_note) > least((private.setting('request.note_max_chars') #>> '{}')::integer, 200) then
    perform private.invalid_input('note', 'max_length');
  end if;

  -- The trip, the caller's (level 3).
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if not found or v_trip.driver_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- The pin, then its owner's lock (level 4), then the pin again under it.
  select * into v_pin from public.passenger_requests as p where p.id = p_passenger_request_id;
  if found and v_pin.passenger_id <> v_uid then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_pin.passenger_id));
    select * into v_pin from public.passenger_requests as p where p.id = p_passenger_request_id for share;
  end if;
  if v_pin.id is null or v_pin.passenger_id = v_uid or v_pin.status <> 'open'
    or not private.is_active_member(v_pin.passenger_id) or private.is_blocked_between(v_uid, v_pin.passenger_id)
    or not exists (select 1 from public.profile_private as pp
                   where pp.user_id = v_pin.passenger_id and pp.accept_invites) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'passenger_request_id')::text, hint = 'errors.not_found';
  end if;

  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('status', v_trip.status)::text, hint = 'errors.invalid_state';
  end if;

  -- The match (08 §9.2; DL-18, T-CAMP-5), as search_passenger_requests filters it.
  if v_pin.campus_id <> v_trip.campus_id or v_pin.direction <> v_trip.direction
    or v_pin.local_date <> v_trip.occurrence_date
    or abs(extract(epoch from v_pin.needed_at - (case when v_trip.direction = 'to_campus' then v_trip.latest_arrival_at
          else v_trip.departure_at end))) > 60 * (private.setting('match.time_window_min') #>> '{}')::integer
    or v_trip.route_line is null
    or not extensions.st_dwithin(v_trip.route_line, v_pin.pin,
      (private.setting('match.corridor_radius_m') #>> '{}')::integer) then
    perform private.invalid_input('passenger_request_id', 'no_match');
  end if;

  -- DL-11: least(departure − request.expiry_before_departure, now + request.ttl, the pin's expiry) must be ahead.
  v_expires := least(
    v_trip.departure_at - make_interval(mins => (private.setting('request.expiry_before_departure') #>> '{}')::integer),
    v_now + make_interval(hours => (private.setting('request.ttl') #>> '{}')::integer),
    v_pin.expires_at);
  if v_expires <= v_now then
    raise exception using errcode = 'PT409', message = 'too_late',
      detail = json_build_object('closed_at', v_expires)::text, hint = 'errors.too_late';
  end if;

  if v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'trip_full',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.trip_full';
  end if;

  -- One pending or accepted request or invite per passenger and trip.
  if exists (select 1 from public.ride_requests as r
             where r.trip_id = v_trip.id and r.passenger_id = v_pin.passenger_id and r.status in ('pending', 'accepted')) then
    raise exception using errcode = 'PT409', message = 'duplicate_request',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.duplicate_request';
  end if;

  -- 03 §4.5 step 8, DL-18: an invite becomes a seat, so the invitee must have no live seat for the same need (the
  -- same direction on the same Beirut date, any campus) or on a trip whose window meets this one's. The answer is
  -- the pin's own not_found, with no detail: the driver must not learn where else the member rides (08 §9.2, V-3).
  -- The invitee's lock (level 4) is held since the pin read above.
  if exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
             where b.passenger_id = v_pin.passenger_id and b.status in ('confirmed', 'boarded')
               and ((t.direction = v_trip.direction
                   and (t.departure_at at time zone 'Asia/Beirut')::date = (v_trip.departure_at at time zone 'Asia/Beirut')::date)
                 or tstzrange(t.departure_at, t.window_end_at) && tstzrange(v_trip.departure_at, v_trip.window_end_at))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'passenger_request_id')::text, hint = 'errors.not_found';
  end if;

  -- 08 §9.2, AC-04: no new invite within the cool-down after a decline between the two.
  v_until := private.decline_cooldown_until(v_uid, v_pin.passenger_id);
  if v_until > v_now then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'request.decline_cooldown_days',
        'retry_after_s', greatest(1, ceil(extract(epoch from v_until - v_now)))::integer)::text,
      hint = 'errors.rate_limited';
  end if;

  -- The community-rules filter on the note (08 §9.4; B39), after the checks above and before the caps. Its lock is
  -- the last one taken (03 §1.8).
  v_refusal := private.note_refusal(v_uid, v_note, p_client_request_id);
  if v_refusal is not null then
    return v_refusal;
  end if;

  -- The caps: the trip's pending invites (its own detail, naming the setting), then the driver's day (08 §14).
  v_max := (private.setting('invite.max_pending_per_trip') #>> '{}')::integer;
  if (select count(*) from public.ride_requests as r
      where r.trip_id = v_trip.id and r.kind = 'invite' and r.status = 'pending') >= v_max then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'invite.max_pending_per_trip', 'max', v_max)::text,
      hint = 'errors.rate_limited';
  end if;
  -- The invitee's own cap (08 AC-05, 03 §1.6): its pending invites, one past its expiry no longer counting (as #202).
  v_max := (private.setting('invite.max_pending_per_passenger') #>> '{}')::integer;
  if (select count(*) from public.ride_requests as r
      where r.passenger_id = v_pin.passenger_id and r.kind = 'invite' and r.status = 'pending'
        and r.expires_at > v_now) >= v_max then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'invite.max_pending_per_passenger', 'max', v_max)::text,
      hint = 'errors.rate_limited';
  end if;
  perform private.rl_hit('create_invite', v_uid::text,
    (private.setting('invite.max_created_per_day') #>> '{}')::integer, interval '1 day');

  -- The quote (03 §3.7 step 3), and the detour limit on it (04 §2.6, 08 §9.2).
  v_quote := private.check_invite_quote(p_route_quote_id, v_trip.id, v_pin.id, v_uid, v_now);
  if v_quote.detour_s > (private.setting('match.max_detour_s') #>> '{}')::integer then
    perform private.invalid_input('passenger_request_id', 'no_match');
  end if;
  -- 03 §3.7: to a campus, a stop that breaks the promise needs the driver's acknowledgement (S0-104).
  if v_trip.direction = 'to_campus' and v_quote.breaks_promise and not coalesce(p_ack_late_risk, false) then
    raise exception using errcode = 'PT409', message = 'late_risk_not_acknowledged',
      detail = json_build_object('campus_eta_at', v_quote.campus_eta_at, 'latest_arrival_at', v_trip.latest_arrival_at,
        'late_by_s', coalesce(v_quote.late_by_s,
          greatest(0, extract(epoch from v_quote.campus_eta_at - v_trip.latest_arrival_at))::integer))::text,
      hint = 'errors.late_risk_not_acknowledged';
  end if;

  -- RQ-1: the pending invite, with no point (S0-96) and the area's locality as its label; the quote's numbers
  -- are kept for the driver's later reads (outside the column grant, #216).
  begin
    insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
      pickup_label, note, status, expires_at, invite_quote_id, latest_quote_id, detour_m, detour_s, pickup_eta_at,
      campus_eta_at, breaks_promise)
    values ('invite', v_trip.id, v_pin.passenger_id, v_uid, 'occurrence', v_pin.id, null,
      coalesce(private.point_area(v_pin.pin) ->> 'locality', '—'), v_note, 'pending', v_expires, v_quote.id, v_quote.id,
      v_quote.detour_m, v_quote.detour_s,
      (select (s.x ->> 'eta_at')::timestamptz from jsonb_array_elements(v_quote.stops) as s (x)
       where s.x ->> 'stop_id' is null),
      v_quote.campus_eta_at, v_quote.breaks_promise)
    returning id into v_id;
  exception
    when unique_violation then
      raise exception using errcode = 'PT409', message = 'duplicate_request',
        detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.duplicate_request';
    when check_violation then
      perform private.invalid_input('request', 'check');
  end;
  perform private.emit('invite.created', v_pin.passenger_id,
    jsonb_build_object('request_id', v_id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
      'direction', v_trip.direction),
    'invite.created:' || v_id::text);
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('request_id', v_id,
    'expires_at', v_expires, 'price_seen_minor', null));
end;
$$;
revoke all on function public.create_invite(uuid, uuid, text, uuid, boolean, uuid) from public, anon, service_role;
grant execute on function public.create_invite(uuid, uuid, text, uuid, boolean, uuid) to authenticated;
comment on function public.create_invite(uuid, uuid, text, uuid, boolean, uuid) is
  'B32, 03 §4.5, 05 M28: the driver of a scheduled trip invites a matching open pin''s owner, on its invite quote.';
