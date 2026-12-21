-- B32 part 3a, B1b (design 03 §3.4 RQ-1, §3.7, §4.5 create_invite; 08 V-3 as amended by S0-96, V-5, V-6, §9.1, §9.2,
-- AC-04; BUILD-STEPS B32): sending an invite. The driver of a scheduled trip invites the owner of a matching open
-- pin, on an invite quote the driver asked for (part 4 builds trip-quote's invite mode); the passenger is told
-- (invite.created). Until it is accepted (part 3b) an invite holds no exact point: its pickup_point is null and its
-- label is the pin's area locality, never the passenger's own label (S0-96: the exact point reaches the driver whose
-- invite the passenger accepts). A decline keeps the two apart for request.decline_cooldown_days (7) for a new
-- invite (08 §9.2; create_ride_request takes it in part 3b); invite.max_pending_per_trip and the new
-- invite.max_created_per_day cap the driver, and invite.max_pending_per_passenger (new) the invites a passenger
-- holds at once. B1a (the links, the inviting driver's read, the pin's removal and the expiry) is already on main.
-- (The search's `invited` flag, M28, is part B2.)

-- 08 §9.2: the three new keys (the third, the passenger's cap on invites received, is Claude's call, 17 Dec 2026).
insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
select r.key, r.value::jsonb, r.value_schema::jsonb, 'staff'::public.setting_visibility, true, split_part(r.key, '.', 1),
  'Core', 'settings.' || r.key || '.help'
from (values
  ('invite.max_created_per_day', '20', '{"type":"integer","minimum":1}'),
  ('invite.max_pending_per_passenger', '5', '{"type":"integer","minimum":1}'),
  ('request.decline_cooldown_days', '7', '{"type":"integer","unit":"days","minimum":0}')
) as r (key, value, value_schema);

-- 08 §9.2, AC-04: the end of the cool-down between two members, the latest decline between them either way, of a
-- request or an invite, plus request.decline_cooldown_days of 24 h each; null when none is that recent.
create function private.decline_cooldown_until(p_a uuid, p_b uuid) returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select max(r.decided_at) + make_interval(hours => 24 * (private.setting('request.decline_cooldown_days') #>> '{}')::integer)
  from public.ride_requests as r
  where r.status = 'declined'
    and ((r.driver_id = p_a and r.passenger_id = p_b) or (r.driver_id = p_b and r.passenger_id = p_a))
$$;
revoke all on function private.decline_cooldown_until(uuid, uuid) from public, anon, authenticated, service_role;

-- 03 §3.7 step 3 for an invite quote: one the asker asked for, of this trip and pin, at the trip's route version,
-- holding every live stop by id in order and one new stop of the trip's kind within 1 m of the pin, not expired.
-- As check_insert_quote (#216), an unknown quote or another asker's is quote_unknown.
create function private.check_invite_quote(
  p_quote_id uuid,
  p_trip_id uuid,
  p_pin_id uuid,
  p_asker uuid,
  p_now timestamptz default now()
) returns private.route_quotes
language plpgsql stable set search_path = ''
as $$
declare
  v private.route_quotes;
  v_trip public.trips;
  v_pin public.passenger_requests;
  v_new jsonb;
  v_point extensions.geography;
begin
  select q.* into v from private.route_quotes as q
  where q.id = p_quote_id and q.mode = 'invite' and q.trip_id = p_trip_id and q.subject_passenger_request_id = p_pin_id;
  if not found or p_quote_id is null or p_trip_id is null or p_pin_id is null or p_asker is null
    or v.requested_by is distinct from p_asker then
    perform private.invalid_input('p_route_quote_id', 'quote_unknown');
  end if;
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  select * into v_pin from public.passenger_requests as p where p.id = p_pin_id;
  if v.route_version is distinct from v_trip.route_version then
    raise exception using errcode = 'PT409', message = 'route_changed',
      detail = json_build_object('field', 'p_route_quote_id')::text, hint = 'errors.route_changed';
  end if;
  if jsonb_typeof(v.stops) is distinct from 'array'
    or array(select lower(s.x ->> 'stop_id') from jsonb_array_elements(v.stops) with ordinality as s (x, o)
        where s.x ->> 'stop_id' is not null order by s.o)
      is distinct from array(select ts.id::text from public.trip_stops as ts
        where ts.trip_id = p_trip_id and ts.status <> 'removed' order by ts.seq)
    or (select count(*) from jsonb_array_elements(v.stops) as s (x) where s.x ->> 'stop_id' is null) <> 1 then
    perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
  end if;
  select s.x into v_new from jsonb_array_elements(v.stops) as s (x) where s.x ->> 'stop_id' is null;
  if jsonb_typeof(v_new -> 'point') = 'array' and jsonb_array_length(v_new -> 'point') = 2
    and jsonb_typeof(v_new -> 'point' -> 0) = 'number' and jsonb_typeof(v_new -> 'point' -> 1) = 'number' then
    v_point := extensions.st_setsrid(extensions.st_makepoint((v_new -> 'point' ->> 0)::float8,
      (v_new -> 'point' ->> 1)::float8), 4326)::extensions.geography;
  end if;
  -- Fails closed: a null distance (an empty or missing point) is no match.
  if v_new ->> 'kind' is distinct from (case when v_trip.direction = 'to_campus' then 'pickup' else 'dropoff' end)
    or v_point is null or v_pin.pin is null
    or coalesce(extensions.st_distance(v_point, v_pin.pin), 'Infinity') > 1 then
    perform private.invalid_input('p_route_quote_id', 'quote_mismatch');
  end if;
  if p_now is null or p_now >= v.expires_at then
    raise exception using errcode = 'PT409', message = 'quote_expired',
      detail = json_build_object('field', 'p_route_quote_id')::text, hint = 'errors.quote_expired';
  end if;
  return v;
end;
$$;
revoke all on function private.check_invite_quote(uuid, uuid, uuid, uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- 03 §4.5 create_invite, RQ-1. Returns {request_id, expires_at, price_seen_minor} (no price until X3); idempotent
-- by p_client_request_id. The checks, the first failure wins: the driver (assert_driver); the note; the trip, the
-- caller's (else not_found, as an unknown one); the pin, visible to an invite: open, the passenger active,
-- accepting invites, not blocked either way, not the caller (else not_found: 08 §9.2, no arbitrary member id);
-- the trip scheduled; the pin matching the trip (campus, direction, day, ±match.time_window_min, the corridor:
-- invalid_input no_match, T-CAMP-5); the expiry ahead (DL-11, the pin's own included); a free seat; no pending
-- or accepted link; the invitee's live seat for the same need (not_found, no detail: 03 §4.5 step 8); the cool-down;
-- the caps (the trip's pending invites, the invitee's, the driver's day); the quote (and its detour within
-- match.max_detour_s); the late risk.
-- Locks (03 §1.8): the trip (level 3), then the passenger's advisory lock (level 4), as accept and the pin's
-- removal take it. No error detail echoes a coordinate.
create function public.create_invite(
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

