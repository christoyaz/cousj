-- B37 part 4 (design 03 §3.6 SB-4, §4.6; 05 M34): ending a standing weekly seat, reading it, and the weekly scope of the cancels.
--  * public.end_series_booking(p_series_booking_id): the seat's passenger or its series' driver ends it, always free; the
--    other side is told (series_booking.ended). Ending an ended seat answers with the first ending and writes nothing.
--  * public.get_series_booking(p_series_booking_id): the seat, its series, the other member and the next 8 booked weeks.
--  * public.cancel_booking and public.remove_passenger with p_scope = 'weekly': the booking is cancelled as before and the
--    seat that renewed it ends with it (the booked future weeks stay). A booking with no live seat: invalid_input not_weekly.
--  * public.get_cancel_terms(p_booking_id, null, 'weekly'): the same terms plus weekly {series_booking_id, weekday}.
--  * private.check_booking_cancel_scope lets 'weekly' through for these three (series_future still waits for B29; cancel_trip keeps
--    private.check_cancel_scope, occurrence only); private.tell_seat_ended.
-- cancel_booking, get_cancel_terms are 20261216001000's and remove_passenger 20261222660000's, each with only the lines marked
-- B37 added. Lock order (03 §1.8): the series FOR NO KEY UPDATE (level 1) before the trip (3), the user (4), the seat (6) and the
-- booking (6). Whoever lands after another migration re-creating one of these functions rebuilds from the first one's text.

-- The scope check of the three weekly-aware calls; private.check_cancel_scope stays as it was (occurrence only) for cancel_trip.
-- A null scope is refused, as before.
create function private.check_booking_cancel_scope(p_scope text) returns void
language plpgsql stable set search_path = ''
as $$
begin
  if p_scope is null or p_scope not in ('occurrence', 'weekly') then
    perform private.invalid_input('scope', case when p_scope = 'series_future' then 'not_available' else 'allowed' end);
  end if;
end;
$$;
revoke all on function private.check_booking_cancel_scope(text) from public, anon, authenticated, service_role;

-- Tells one side that a seat ended, once per seat (the dedupe key is the seat's, as the series' trigger's).
create function private.tell_seat_ended(p_seat uuid, p_to uuid) returns void
language plpgsql volatile set search_path = ''
as $$
begin
  if p_to is null then
    return;
  end if;
  perform private.emit('series_booking.ended', p_to,
    jsonb_build_object('series_booking_id', sb.id, 'series_id', sb.series_id, 'campus_id', s.campus_id,
      'direction', s.direction), 'series_booking.ended:' || sb.id::text)
  from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id where sb.id = p_seat;
end;
$$;
revoke all on function private.tell_seat_ended(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.cancel_booking(p_booking_id uuid, p_scope text default 'occurrence',
  p_ack_late boolean default false, p_client_request_id uuid default null) returns jsonb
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
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'cancel_booking', p_client_request_id,
    jsonb_build_object('booking_id', p_booking_id, 'scope', p_scope, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  perform private.check_booking_cancel_scope(p_scope);

  -- The passenger only; anyone else gets not_found before any lock, and again under the locks.
  select * into v from public.bookings as b where b.id = p_booking_id;
  if not found or v.passenger_id is distinct from v_uid then
    perform private.not_found('booking_id');
  end if;
  -- B37: the weekly scope ends the seat that renewed this booking, so there must be one (not_weekly: no live standing seat).
  -- 03 §1.8: the series (level 1, FOR NO KEY UPDATE) before the trip, the seat (level 6) before the booking.
  if p_scope = 'weekly' then
    select * into v_seat from public.series_bookings as sb
    where sb.id = v.series_booking_id and sb.status in ('active', 'paused');
    if not found then
      perform private.invalid_input('scope', 'not_weekly');
    end if;
    perform 1 from public.trip_series as s where s.id = v_seat.series_id for no key update;
  end if;
  -- 03 §1.8: the trip (level 3), the passenger (level 4), the seat (6), the booking (6).
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  if p_scope = 'weekly' then
    select * into v_seat from public.series_bookings as sb where sb.id = v_seat.id for update;
  end if;
  select * into v from public.bookings as b where b.id = p_booking_id for update;
  if v.passenger_id is distinct from v_uid then
    perform private.not_found('booking_id');
  end if;
  if v.status <> 'confirmed' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['confirmed'])::text, hint = 'errors.invalid_state';
  end if;
  if p_scope = 'weekly' and (v_seat.status not in ('active', 'paused') or v.series_booking_id is distinct from v_seat.id) then
    perform private.invalid_input('scope', 'not_weekly');
  end if;
  if v_trip.status not in ('scheduled', 'boarding', 'in_progress') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status,
        'allowed', array['scheduled', 'boarding', 'in_progress'])::text, hint = 'errors.invalid_state';
  end if;

  v_late := private.passenger_cancel_terms(v, v_trip, v_now) = 'late';
  if v_late and not coalesce(p_ack_late, false) then
    perform private.late_not_acknowledged();
  end if;

  perform private.end_booking(v.id, 'cancelled_by_passenger', 'member_choice', null, v_late, v_now);
  if v_late then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, status, created_at)
    values (v_uid, 'passenger', 'late_cancel', v_trip.id, v.id,
      floor(extract(epoch from v_trip.departure_at - v_now))::integer, 'confirmed', v_now);
  end if;
  if v.driver_id is not null then
    perform private.emit('booking.cancelled_by_passenger', v.driver_id,
      jsonb_build_object('booking_id', v.id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction, 'late', v_late),
      'booking.cancelled_by_passenger:' || v.id::text);
  end if;
  if p_scope = 'weekly' then
    -- SB-4: the weekly seat ends with this booking; the other side is told (the future weeks already booked stay).
    perform private.end_standing_seat(v_seat.id, 'ended_by_passenger', v_now, false);
    perform private.tell_seat_ended(v_seat.id, v_seat.driver_id);
  end if;
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq, 'route_version', v_trip.route_version + 1));
  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('booking_id', v.id,
    'status', 'cancelled_by_passenger', 'late', v_late, 'fee_minor', null, 'refund_minor', null)
    || case when p_scope = 'weekly' then jsonb_build_object('weekly', true) else '{}'::jsonb end);
end;
$$;
revoke all on function public.cancel_booking(uuid, text, boolean, uuid) from public, anon, service_role;
grant execute on function public.cancel_booking(uuid, text, boolean, uuid) to authenticated;
comment on function public.cancel_booking(uuid, text, boolean, uuid) is
  'B36, 03 §4.6 BK-9: the passenger cancels their seat; late under 2 h needs the ack; the driver is told. B37: scope weekly also ends the seat that renewed it.';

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
  -- B37: the weekly scope ends the seat that renewed this booking (not_weekly when there is none). 03 §1.8: the series (1,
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
  if p_scope = 'weekly' and (v_seat.status not in ('active', 'paused') or v.series_booking_id is distinct from v_seat.id) then
    perform private.invalid_input('scope', 'not_weekly');
  end if;
  if v_trip.status not in ('scheduled', 'boarding', 'in_progress') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status,
        'allowed', array['scheduled', 'boarding', 'in_progress'])::text, hint = 'errors.invalid_state';
  end if;

  v_late := private.driver_cancel_is_late(v_trip.departure_at, private.booking_rule(v, 'cancel.driver_late_before'), v_now)
    -- A driver already on the way gets no exemption: only a trip not yet started, as cancel_trip.
    and not (v_trip.status <> 'in_progress'
      and private.holiday_exempt(p_reason_code, v_trip.departure_at, v_trip.campus_id));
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
revoke all on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) to authenticated;
comment on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) is
  'B36, 03 §4.2 BK-10: the driver removes a passenger; late under 12 h needs the ack and a reason code, except a holiday removal before the trip starts on a campus holiday. B37: scope weekly also ends the seat that renewed it.';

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
      v_reason := case when private.driver_cancel_is_late(v_trip.departure_at,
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
    v_reason := case when v_live > 0 and private.driver_cancel_is_late(v_trip.departure_at,
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now) then 'late' else 'window' end;
  end if;

  return jsonb_build_object('free', v_reason <> 'late', 'reason', v_reason, 'counts_as_late', v_reason = 'late',
    'fee_pct', null, 'fee_minor', null, 'reason_required', v_driver and v_reason = 'late',
    'passengers_affected', case when v_driver then v_live end,
    'weekly', case when v_seat.id is not null
      then jsonb_build_object('series_booking_id', v_seat.id, 'weekday', v_seat.weekday) end);
end;
$$;
revoke all on function public.get_cancel_terms(uuid, uuid, text) from public, anon, service_role;
grant execute on function public.get_cancel_terms(uuid, uuid, text) to authenticated;
comment on function public.get_cancel_terms(uuid, uuid, text) is
  'B36, 03 §4.6: the cancel terms (free, why, late, the reason needed) for the passenger or the driver; read only. B37: weekly adds the seat the cancel would end.';

-- 03 §4.6, SB-4: the seat's passenger or its series' driver ends it. A stranger, an unknown id, a block between the two:
-- not_found, as the seat reads (series_bookings_select). Level 1 (the series) before level 6 (the seat); no user lock
-- is needed: only the seat is written.
create function public.end_series_booking(p_series_booking_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.series_bookings;
  v_reason text;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  if not found or not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  perform 1 from public.trip_series as s where s.id = v.series_id for no key update;
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id for update;
  if not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  if v.status <> 'ended' then
    v_reason := case when v_uid = v.passenger_id then 'ended_by_passenger' else 'ended_by_driver' end;
    perform private.end_standing_seat(v.id, v_reason, v_now, false);
    perform private.tell_seat_ended(v.id, case when v_uid = v.passenger_id then v.driver_id else v.passenger_id end);
    select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  end if;
  return jsonb_build_object('series_booking_id', v.id, 'status', v.status, 'ended_at', v.ended_at,
    'ended_reason', v.ended_reason);
end;
$$;
revoke all on function public.end_series_booking(uuid) from public, anon, service_role;
grant execute on function public.end_series_booking(uuid) to authenticated;
comment on function public.end_series_booking(uuid) is
  'B37, 03 SB-4: the passenger or the driver ends a standing weekly seat, free; the other side is told; ended twice is a no-op.';

-- 05 M34: the seat as its two members read it, the other member beside it and the next booked weeks of the seat (at most 8).
create function public.get_series_booking(p_series_booking_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.series_bookings;
  v_series public.trip_series;
  v_campus public.campuses;
  v_other uuid;
  v_passenger boolean;
begin
  perform private.assert_not_deleted(v_uid);
  select * into v from public.series_bookings as sb where sb.id = p_series_booking_id;
  if not found or not (coalesce(v_uid = v.passenger_id, false) or coalesce(v_uid = v.driver_id, false))
    or private.is_blocked_between(v.driver_id, v.passenger_id) then
    perform private.not_found('series_booking_id');
  end if;
  v_passenger := coalesce(v_uid = v.passenger_id, false);
  v_other := case when v_passenger then v.driver_id else v.passenger_id end;
  select * into v_series from public.trip_series as s where s.id = v.series_id;
  select * into v_campus from public.campuses as c where c.id = v_series.campus_id;
  return jsonb_build_object(
    'id', v.id,
    'status', v.status,
    'weekday', v.weekday,
    'as', case when v_passenger then 'passenger' else 'driver' end,
    'pickup_label', v.pickup_label,
    'pickup_offset_s', v.pickup_offset_s,
    'ended_at', v.ended_at,
    'ended_reason', v.ended_reason,
    'series', jsonb_build_object(
      'id', v_series.id,
      'direction', v_series.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'name', v_campus.name),
      'local_departure_time', to_char(v_series.local_departure_time, 'HH24:MI'),
      'tz', v_series.tz,
      'status', v_series.status,
      'paused_until', v_series.paused_until,
      'ends_on', v_series.ends_on),
    'member', (
      select jsonb_build_object('user_id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
        'verified', private.is_verified(p.id))
      from public.profiles as p where p.id = v_other),
    'upcoming', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', x.trip_id, 'booking_id', x.booking_id,
        'departure_at', x.departure_at, 'booking_status', x.status) order by x.departure_at, x.trip_id), '[]')
      from (
        select t.id as trip_id, b.id as booking_id, t.departure_at, b.status
        from public.bookings as b join public.trips as t on t.id = b.trip_id
        where b.series_booking_id = v.id and b.status in ('confirmed', 'boarded')
          and t.status in ('scheduled', 'boarding', 'in_progress')
        order by t.departure_at, t.id limit 8) as x));
end;
$$;
revoke all on function public.get_series_booking(uuid) from public, anon, service_role;
grant execute on function public.get_series_booking(uuid) to authenticated;
comment on function public.get_series_booking(uuid) is
  'B37, 05 M34: a standing weekly seat for its passenger or its series'' driver: the seat, the series, the other member, the next 8 booked weeks.';
