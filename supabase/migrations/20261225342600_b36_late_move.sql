-- B36 (design 03 §3.5, §3.8): the driver's late window is counted from the departure the passengers held. When a
-- departure was moved later while the trip was already inside that window, with a seat held, the departure it had
-- still counts: a later cancel or removal is late, and get_cancel_terms says so before. Read from trip_changes and
-- bookings.created_at; nothing new is stored. A move made outside the window, and a seat taken after the move,
-- change nothing, and so does a move the system made (a clock change), which is not the driver's. cancel_trip_core (B29's, which the pause and end calls use too), remove_passenger and get_cancel_terms are re-created
-- with only that reference.
-- replaces: private.cancel_trip_core 20261222670000
-- replaces: public.get_cancel_terms 20261224214000
-- replaces: public.remove_passenger 20261224214000
create function private.late_reference(p_trip_id uuid, p_hours integer, p_booking_id uuid,
  p_reason public.cancel_reason) returns timestamptz
language sql stable set search_path = ''
as $$
  -- The earliest departure that counts and that this reason does not excuse; else the trip's own, on which the
  -- caller's holiday check then decides.
  select coalesce(
    min(d.departure_at) filter (where not private.holiday_exempt(p_reason, d.departure_at, t.campus_id)),
    t.departure_at)
  from public.trips as t
  cross join lateral (
    select t.departure_at
    union all
    select (c.fields -> 'departure_at' ->> 0)::timestamptz
    from public.trip_changes as c
    where c.trip_id = t.id and c.actor = 'member' and c.fields ? 'departure_at'
      and (c.fields -> 'departure_at' ->> 1)::timestamptz > (c.fields -> 'departure_at' ->> 0)::timestamptz
      and private.driver_cancel_is_late((c.fields -> 'departure_at' ->> 0)::timestamptz, p_hours, c.created_at)
      -- A seat held now that was already held at the move (p_booking_id: that seat only), moved later than the
      -- departure it was taken for: putting a mistaken time back counts for nothing.
      and exists (select 1 from public.bookings as b
        where b.trip_id = t.id and b.status in ('confirmed', 'boarded') and b.created_at <= c.created_at
          and (p_booking_id is null or b.id = p_booking_id)
          and (c.fields -> 'departure_at' ->> 1)::timestamptz > (
            select (f.fields -> 'departure_at' ->> 0)::timestamptz from public.trip_changes as f
            where f.trip_id = t.id and f.fields ? 'departure_at' and f.created_at >= b.created_at
            order by f.edit_seq limit 1))
  ) as d
  where t.id = p_trip_id
  group by t.id
$$;
revoke all on function private.late_reference(uuid, integer, uuid, public.cancel_reason)
  from public, anon, authenticated;
comment on function private.late_reference(uuid, integer, uuid, public.cancel_reason) is
  'B36: the departure a driver''s late cancel is counted from.';

create or replace function private.cancel_trip_core(p_trip_id uuid, p_driver uuid, p_reason_code public.cancel_reason,
  p_reason_text text, p_ack_late boolean, p_now timestamptz, p_push_operation uuid default null) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_uid constant uuid := p_driver;
  v_now constant timestamptz := p_now;
  v_trip public.trips;
  v_late boolean;
  v_live integer;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_told uuid[] := '{}';
  v_ref timestamptz;
begin
  -- 03 §1.8: the trip (3), its passengers in ascending id (4), the requests (5), the bookings (6).
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if v_trip.driver_id is distinct from v_uid then
    perform private.not_found('trip_id');
  end if;
  if v_trip.status not in ('scheduled', 'boarding') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_trip.status, 'allowed', array['scheduled', 'boarding'])::text,
      hint = 'errors.invalid_state';
  end if;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = v_trip.id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded')
    order by b.id for update;
  select count(*) into v_live from public.bookings as b
  where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded');

  v_ref := private.late_reference(v_trip.id, (private.setting('cancel.driver_late_before') #>> '{}')::integer, null,
    p_reason_code);
  v_late := v_live > 0 and private.driver_cancel_is_late(v_ref,
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now)
    and not private.holiday_exempt(p_reason_code, v_ref, v_trip.campus_id);
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  if v_late and not coalesce(p_ack_late, false) then
    perform private.late_not_acknowledged();
  end if;
  perform private.check_driver_reason(p_reason_code, p_reason_text, v_late);

  -- TR-5.
  update public.trips as t set status = 'cancelled', cancelled_at = v_now, cancelled_by = 'member',
    cancel_reason_code = p_reason_code, cancel_reason_text = p_reason_text, late_cancel = v_late
  where t.id = v_trip.id;
  v_ctx := jsonb_strip_nulls(jsonb_build_object('trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
    'direction', v_trip.direction, 'late', v_late, 'reason_code', case when v_late then p_reason_code end,
    'reason_text', case when v_late then p_reason_text end));
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    perform private.end_booking(v_id, 'cancelled_by_driver', 'trip_cancelled', p_reason_text, v_late, v_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text,
        p_push_key => 'series:' || p_push_operation::text || ':' || v_who::text); -- null outside a bulk call
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r
    where r.trip_id = v_trip.id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', v_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text,
        p_push_key => 'series:' || p_push_operation::text || ':' || v_who::text); -- null outside a bulk call
      v_told := v_told || v_who;
    end if;
  end loop;
  if v_late then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, reason_text, status,
      created_at)
    values (v_uid, 'driver', 'late_cancel', v_trip.id, null,
      floor(extract(epoch from v_trip.departure_at - v_now))::integer, p_reason_text, 'confirmed', v_now);
  end if;
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq,
      'route_version', (select t.route_version from public.trips as t where t.id = v_trip.id)));
  return jsonb_build_object('late', v_late, 'refunded_bookings', v_live);
end;
$$;

create or replace function public.remove_passenger(p_booking_id uuid, p_scope text default 'occurrence',
  p_reason_code public.cancel_reason default null, p_reason_text text default null, p_ack_late boolean default false,
  p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v public.bookings;
  v_trip public.trips;
  v_late boolean;
  v_seat public.series_bookings;
  v_ref timestamptz;
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'remove_passenger', p_client_request_id,
    jsonb_build_object('booking_id', p_booking_id, 'scope', p_scope, 'reason_code', p_reason_code,
      'reason_text', p_reason_text, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  perform private.check_booking_cancel_scope(p_scope);

  select * into v from public.bookings as b where b.id = p_booking_id;
  if not found or not exists (select 1 from public.trips as t where t.id = v.trip_id and t.driver_id = v_uid) then
    perform private.not_found('booking_id');
  end if;
  -- B37: the weekly scope ends the seat that renewed this booking (not_weekly when there is none). 03 §1.8: the series (level 2,
  -- FOR NO KEY UPDATE), the trip (3), the passenger (4), the seat (6), the booking (6).
  if p_scope = 'weekly' then
    -- A block either way answers not_found before anything about the seat shows.
    if private.is_blocked_between(v_uid, v.passenger_id) then
      perform private.not_found('booking_id');
    end if;
    select * into v_seat from public.series_bookings as sb
    where sb.id = v.series_booking_id and sb.status in ('active', 'paused');
    if not found then
      perform private.invalid_input('scope', 'not_weekly');
    end if;
    perform 1 from public.trip_series as s where s.id = v_seat.series_id for no key update;
  end if;
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  if v.passenger_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v.passenger_id));
  end if;
  if p_scope = 'weekly' then
    select * into v_seat from public.series_bookings as sb where sb.id = v_seat.id for update;
  end if;
  select * into v from public.bookings as b where b.id = p_booking_id for update;
  -- Not the driver, or a block either way: not_found, as the booking reads (bookings_select), before the state.
  if v_trip.driver_id is distinct from v_uid or private.is_blocked_between(v_uid, v.passenger_id) then
    perform private.not_found('booking_id');
  end if;
  if v.status <> 'confirmed' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['confirmed'])::text, hint = 'errors.invalid_state';
  end if;
  if p_scope = 'weekly' and (v_seat.id is null or v_seat.status not in ('active', 'paused')
    or v.series_booking_id is distinct from v_seat.id) then
    perform private.invalid_input('scope', 'not_weekly');
  end if;
  if v_trip.status not in ('scheduled', 'boarding', 'in_progress') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status,
        'allowed', array['scheduled', 'boarding', 'in_progress'])::text, hint = 'errors.invalid_state';
  end if;

  v_ref := private.late_reference(v_trip.id, private.booking_rule(v, 'cancel.driver_late_before'), v.id,
    case when v_trip.status <> 'in_progress' then p_reason_code end);
  v_late := private.driver_cancel_is_late(v_ref, private.booking_rule(v, 'cancel.driver_late_before'), v_now)
    -- A driver already on the way gets no exemption: only a trip not yet started, as cancel_trip.
    and not (v_trip.status <> 'in_progress'
      and private.holiday_exempt(p_reason_code, v_ref, v_trip.campus_id));
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  if v_late and not coalesce(p_ack_late, false) then
    perform private.late_not_acknowledged();
  end if;
  perform private.check_driver_reason(p_reason_code, p_reason_text, v_late);

  perform private.end_booking(v.id, 'cancelled_by_driver', p_reason_code, p_reason_text, v_late, v_now);
  if v_late then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, reason_text, status,
      created_at)
    values (v_uid, 'driver', 'late_cancel', v_trip.id, v.id,
      floor(extract(epoch from v_trip.departure_at - v_now))::integer, p_reason_text, 'confirmed', v_now);
  end if;
  if v.passenger_id is not null then
    perform private.emit('booking.removed_by_driver', v.passenger_id,
      jsonb_strip_nulls(jsonb_build_object('booking_id', v.id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction, 'late', v_late,
        'reason_code', case when v_late then p_reason_code end, 'reason_text', case when v_late then p_reason_text end)),
      'booking.removed_by_driver:' || v.id::text);
  end if;
  if p_scope = 'weekly' then
    -- SB-4: the weekly seat ends with this booking and the passenger is told (the future weeks already booked stay).
    perform private.end_standing_seat(v_seat.id, 'ended_by_driver', v_now, true);
  end if;
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq, 'route_version', v_trip.route_version + 1));
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('booking_id', v.id, 'status', 'cancelled_by_driver', 'late', v_late)
    || case when p_scope = 'weekly' then jsonb_build_object('weekly', true) else '{}'::jsonb end);
end;
$$;

create or replace function public.get_cancel_terms(p_booking_id uuid default null, p_trip_id uuid default null,
  p_scope text default 'occurrence') returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.bookings;
  v_trip public.trips;
  v_reason text;
  v_driver boolean;
  v_live integer;
  v_seat public.series_bookings;
begin
  perform private.assert_not_deleted(v_uid);
  if (p_booking_id is null) = (p_trip_id is null) then
    perform private.invalid_input('booking_id', 'booking_or_trip');
  end if;
  perform private.check_booking_cancel_scope(p_scope);
  if p_scope = 'weekly' and p_trip_id is not null then
    perform private.invalid_input('scope', 'allowed');
  end if;

  if p_booking_id is not null then
    select * into v from public.bookings as b where b.id = p_booking_id;
    if found then
      select * into v_trip from public.trips as t where t.id = v.trip_id;
    end if;
    -- coalesce: a deleted passenger (null) or a missing trip must never fall through to the terms.
    v_driver := coalesce(v_trip.driver_id = v_uid and not private.is_blocked_between(v_uid, v.passenger_id), false);
    if v.id is null or not (coalesce(v.passenger_id = v_uid, false) or v_driver) then
      perform private.not_found('booking_id');
    end if;
    -- Terms only for what the cancel would accept (review round 1): a live seat on a running trip.
    if v.status <> 'confirmed' or v_trip.status not in ('scheduled', 'boarding', 'in_progress') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v.status, 'trip_state', v_trip.status)::text, hint = 'errors.invalid_state';
    end if;
    if p_scope = 'weekly' then
      select * into v_seat from public.series_bookings as sb
      where sb.id = v.series_booking_id and sb.status in ('active', 'paused');
      if not found then
        perform private.invalid_input('scope', 'not_weekly');
      end if;
    end if;
    if v_driver then
      v_reason := case when private.driver_cancel_is_late(
        private.late_reference(v_trip.id, private.booking_rule(v, 'cancel.driver_late_before'), v.id, null),
        private.booking_rule(v, 'cancel.driver_late_before'), v_now) then 'late' else 'window' end;
      v_live := 1;
    else
      v_reason := private.passenger_cancel_terms(v, v_trip, v_now);
    end if;
  else
    select * into v_trip from public.trips as t where t.id = p_trip_id;
    if not found or v_trip.driver_id is distinct from v_uid then
      perform private.not_found('trip_id');
    end if;
    if v_trip.status not in ('scheduled', 'boarding') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_trip.status, 'allowed', array['scheduled', 'boarding'])::text,
        hint = 'errors.invalid_state';
    end if;
    v_driver := true;
    select count(*) into v_live from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded');
    v_reason := case when v_live > 0 and private.driver_cancel_is_late(
      private.late_reference(v_trip.id, (private.setting('cancel.driver_late_before') #>> '{}')::integer, null, null),
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now) then 'late' else 'window' end;
  end if;

  return jsonb_build_object('free', v_reason <> 'late', 'reason', v_reason, 'counts_as_late', v_reason = 'late',
    'fee_pct', null, 'fee_minor', null, 'reason_required', v_driver and v_reason = 'late',
    'passengers_affected', case when v_driver then v_live end,
    'weekly', case when v_seat.id is not null
      then jsonb_build_object('series_booking_id', v_seat.id, 'weekday', v_seat.weekday) end);
end;
$$;

revoke all on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) to authenticated;
comment on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) is
  'B36, 03 §4.2 BK-10: the driver removes a passenger; late under 12 h needs the ack and a reason code, except a holiday removal before the trip starts on a campus holiday. B37: scope weekly also ends the seat that renewed it.';

revoke all on function public.get_cancel_terms(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.get_cancel_terms(uuid, uuid, text) to authenticated;
comment on function public.get_cancel_terms(uuid, uuid, text) is
  'B36, 03 §4.6: the cancel terms (free, why, late, the reason needed) for the passenger or the driver; read only. B37: weekly adds the seat the cancel would end.';
