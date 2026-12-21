-- B32 part 4 (design 03 §3.7, §4.3, §4.5 create_invite and accept_ride_request; 02 §6.4.2; 04 §3.3.2; 08 V-3 as
-- amended by S0-96, V-4, V-5, V-6, §9.1, §20.7; BUILD-STEPS B32): the database side of trip-quote's mode `invite`, the
-- quote create_invite (3a) and the passenger's acceptance (3b) both check with private.check_invite_quote.
--  1. public.begin_invite_quote(p_trip_id, p_passenger_request_id): the member's own call, made by the function with
--     the member's token. Two askers: the trip's driver, for an open pin that an invite could go to (the pin's owner
--     active, inviting and outside a block either way, not the driver; the trip scheduled with a free seat; the pin
--     matching the trip as create_invite requires, T-CAMP-5: a quote is never a way to learn the detour of a pin the
--     driver cannot invite); or the pin's owner, for the pending invite it holds on that trip from that pin. Anyone
--     else, an unknown trip or pin, or a block either way is not_found, naming the field. Then the quote limit that
--     publish and insert quotes count too. It answers {requested_by, trip_id, pin_id}.
--     public.begin_invite_quote_for_request(p_request_id) is the passenger's form of it: the invite's own id in, the
--     trip and the pin resolved from the invite (the app does not hold the pin's id).
--  2. svc.invite_quote_context(p_trip_id, p_passenger_request_id): the function's read with the service key: the
--     trip, its live stops, the pin as the new stop (its point, and the pin's area locality as its label, never the
--     label the passenger typed: S0-96) and the settings, the holidays and the detour bucket. The same state rules as
--     (1), since the read comes in a later transaction.

create function public.begin_invite_quote(p_trip_id uuid, p_passenger_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_trip public.trips;
  v_pin public.passenger_requests;
begin
  -- 1. An active member (03 §1.2).
  perform private.assert_active_member(v_uid);
  select * into v_trip from public.trips as t where t.id = p_trip_id;
  select * into v_pin from public.passenger_requests as p where p.id = p_passenger_request_id;
  -- 2. The two askers; anyone else, an unknown trip or pin, and a block either way are all the same not_found, as every
  -- read of a pin answers (08 §9.2: no arbitrary member id; 03 §1.3: never reveal a block; no probe of a trip id).
  -- The driver's pin is one search_passenger_requests lists and create_invite would take: open and unexpired, the
  -- passenger active and inviting (the live seat of step 3 below completes it).
  if v_trip.id is null or v_pin.id is null or private.is_blocked_between(v_trip.driver_id, v_pin.passenger_id)
    or not (
      (v_trip.driver_id = v_uid and v_pin.passenger_id <> v_uid and v_pin.status = 'open' and v_pin.expires_at > v_now
        and private.is_active_member(v_pin.passenger_id)
        and exists (select 1 from public.profile_private as pp where pp.user_id = v_pin.passenger_id and pp.accept_invites)
        )
      or (v_pin.passenger_id = v_uid and exists (
        select 1 from public.ride_requests as r
        where r.kind = 'invite' and r.trip_id = v_trip.id and r.passenger_request_id = v_pin.id
          and r.passenger_id = v_uid and r.status = 'pending' and r.expires_at > v_now))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'passenger_request_id')::text,
      hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  -- 3. The driver's pin must match the trip as create_invite requires (DL-18, T-CAMP-5), so a quote never prices a pin
  -- the driver could not invite, with a free seat and no live seat of the passenger's, in create_invite's order. No
  -- coordinate in the error (08 §20.7).
  if v_trip.driver_id = v_uid then
    if v_pin.campus_id <> v_trip.campus_id or v_pin.direction <> v_trip.direction
      or v_pin.local_date <> v_trip.occurrence_date
      or abs(extract(epoch from v_pin.needed_at - (case when v_trip.direction = 'to_campus' then v_trip.latest_arrival_at
            else v_trip.departure_at end))) > 60 * (private.setting('match.time_window_min') #>> '{}')::integer
      or v_trip.route_line is null
      or not extensions.st_dwithin(v_trip.route_line, v_pin.pin,
        (private.setting('match.corridor_radius_m') #>> '{}')::integer) then
      perform private.invalid_input('passenger_request_id', 'no_match');
    end if;
    if v_trip.is_full then
      raise exception using errcode = 'PT409', message = 'trip_full',
        detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.trip_full';
    end if;
    -- 03 §4.5 step 8, as create_invite takes it (after the same checks, in the same order, so the answers tell no more
    -- than create_invite's): a passenger with a live seat for the same need (the direction on the same Beirut date) or
    -- on a trip whose window meets this one's is the pin's own not_found, with no detail. The driver must not learn
    -- where else the member rides (08 V-3, §9.2).
    if exists (select 1 from public.bookings as b join public.trips as t on t.id = b.trip_id
               where b.passenger_id = v_pin.passenger_id and b.status in ('confirmed', 'boarded')
                 and ((t.direction = v_trip.direction
                     and (t.departure_at at time zone 'Asia/Beirut')::date = (v_trip.departure_at at time zone 'Asia/Beirut')::date)
                   or tstzrange(t.departure_at, t.window_end_at) && tstzrange(v_trip.departure_at, v_trip.window_end_at))) then
      raise exception using errcode = 'PT404', message = 'not_found',
        detail = json_build_object('field', 'passenger_request_id')::text, hint = 'errors.not_found';
    end if;
  elsif v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'seat_unavailable',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.seat_unavailable';
  end if;
  -- 4. The limit (03 §4.3), the counter publish and insert quotes use. Nothing after this raises.
  perform private.rl_hit('trip_quote', v_uid::text,
    (private.setting('limits.quotes_per_min') #>> '{}')::integer, interval '1 minute');
  return jsonb_build_object('requested_by', v_uid, 'trip_id', v_trip.id, 'pin_id', v_pin.id);
end;
$$;
revoke all on function public.begin_invite_quote(uuid, uuid) from public, anon;
grant execute on function public.begin_invite_quote(uuid, uuid) to authenticated;
comment on function public.begin_invite_quote(uuid, uuid) is
  'B32, 03 §4.3: the trip''s driver (for a matching open pin) or the pin''s owner (for its pending invite) starts an invite quote; returns the caller, the trip and the pin.';

-- The passenger's way in: the app holds the invite's request id (get_ride_request does not return the pin's id), so
-- this resolves the trip and the pin from the invite, the caller being its passenger, and takes begin_invite_quote's
-- checks and limit. Anyone else, and any request that is not a pending invite, is not_found (request_id).
create function public.begin_invite_quote_for_request(p_request_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.ride_requests;
begin
  perform private.assert_active_member(v_uid);
  select r.* into v from public.ride_requests as r where r.id = p_request_id;
  if v.id is null or v.kind <> 'invite' or v.passenger_id <> v_uid or v.status <> 'pending'
    or v.passenger_request_id is null then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;
  return public.begin_invite_quote(v.trip_id, v.passenger_request_id);
end;
$$;
revoke all on function public.begin_invite_quote_for_request(uuid) from public, anon;
grant execute on function public.begin_invite_quote_for_request(uuid) to authenticated;
comment on function public.begin_invite_quote_for_request(uuid) is
  'B32, 03 §4.3: the invite''s passenger starts an invite quote from the invite''s request id; returns what begin_invite_quote does.';

create function svc.invite_quote_context(p_trip_id uuid, p_passenger_request_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_trip public.trips;
  v_pin public.passenger_requests;
  v_ctx jsonb;
begin
  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  select p.* into v_pin from public.passenger_requests as p where p.id = p_passenger_request_id;
  -- The pin open, or the owner's pending invite on this trip from it (the passenger's own quote).
  if v_trip.id is null or v_pin.id is null or not (v_pin.status = 'open' or exists (
      select 1 from public.ride_requests as r
      where r.kind = 'invite' and r.trip_id = v_trip.id and r.passenger_request_id = v_pin.id and r.status = 'pending')) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'passenger_request_id')::text, hint = 'errors.not_found';
  end if;
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_trip.is_full then
    raise exception using errcode = 'PT409', message = 'seat_unavailable',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.seat_unavailable';
  end if;
  -- The campus end, the settings and the holidays, as for a publish quote; the pin is the new stop.
  v_ctx := svc.quote_context(v_trip.campus_id, extensions.st_y(v_pin.pin::extensions.geometry),
    extensions.st_x(v_pin.pin::extensions.geometry), v_trip.departure_at) - 'home_label';
  return v_ctx || jsonb_build_object(
    'trip_id', v_trip.id,
    'route_version', v_trip.route_version,
    'direction', v_trip.direction,
    'departure_at', v_trip.departure_at,
    'latest_arrival_at', v_trip.latest_arrival_at,
    'route_distance_m', v_trip.route_distance_m,
    'route_duration_s', v_trip.route_duration_s,
    'detour_bucket_s', (private.setting('match.detour_bucket_s') #>> '{}')::integer,
    'stops', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'seq', s.seq, 'kind', s.kind,
          'point', jsonb_build_array(extensions.st_x(s.point::extensions.geometry),
            extensions.st_y(s.point::extensions.geometry)),
          'label', s.label, 'planned_eta_at', s.planned_eta_at, 'promised_at', s.promised_at,
          'leg_distance_m', s.leg_distance_m, 'leg_duration_s', s.leg_duration_s) order by s.seq), '[]'::jsonb)
      from public.trip_stops as s where s.trip_id = v_trip.id and s.status <> 'removed'),
    'request', jsonb_build_object('id', v_pin.id,
      'point', jsonb_build_array(extensions.st_x(v_pin.pin::extensions.geometry),
        extensions.st_y(v_pin.pin::extensions.geometry)),
      'label', coalesce(private.point_area(v_pin.pin) ->> 'locality', '—')));
end;
$$;
revoke all on function svc.invite_quote_context(uuid, uuid) from public, anon, authenticated;
grant execute on function svc.invite_quote_context(uuid, uuid) to service_role;
comment on function svc.invite_quote_context(uuid, uuid) is
  'B32, 03 §4.3: trip-quote''s invite read: the trip, its live stops and legs, the pin as the new stop (area locality as label), the context.';
