-- B36 follow-up (design 03 §4.2 cancel_trip "Validation", remove_passenger "the late rule of cancel_trip", §3.2;
-- T-CAMP-4): a driver's cancel with the reason `holiday` on a holiday of the trip's campus is never late, so it needs
-- no ack and writes no mark. B36 left this for private.is_holiday (B23b), which exists now. The two functions below
-- are 20261216001000's, with that one condition added; their privileges and comments stay. remove_passenger on a
-- trip in progress keeps the late rule.

-- True only for the reason `holiday` on the Beirut date of a departure that is a holiday for that campus (the
-- campus's own row or an all-campus one). A null reason is false, never null.
create function private.holiday_exempt(p_code public.cancel_reason, p_departure_at timestamptz, p_campus_id uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select p_code is not distinct from 'holiday'
    and private.is_holiday((p_departure_at at time zone 'Asia/Beirut')::date, p_campus_id)
$$;
revoke all on function private.holiday_exempt(public.cancel_reason, timestamptz, uuid)
  from public, anon, authenticated, service_role;

create or replace function private.cancel_trip_core(p_trip_id uuid, p_driver uuid, p_reason_code public.cancel_reason,
  p_reason_text text, p_ack_late boolean, p_now timestamptz) returns jsonb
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

  v_late := v_live > 0 and private.driver_cancel_is_late(v_trip.departure_at,
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now)
    and not private.holiday_exempt(p_reason_code, v_trip.departure_at, v_trip.campus_id);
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
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r
    where r.trip_id = v_trip.id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', v_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text);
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
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'remove_passenger', p_client_request_id,
    jsonb_build_object('booking_id', p_booking_id, 'scope', p_scope, 'reason_code', p_reason_code,
      'reason_text', p_reason_text, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  perform private.check_cancel_scope(p_scope);

  select * into v from public.bookings as b where b.id = p_booking_id;
  if not found or not exists (select 1 from public.trips as t where t.id = v.trip_id and t.driver_id = v_uid) then
    perform private.not_found('booking_id');
  end if;
  -- 03 §1.8: the trip (3), the passenger (4), the booking (6).
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  if v.passenger_id is not null then
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v.passenger_id));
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
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq, 'route_version', v_trip.route_version + 1));
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('booking_id', v.id, 'status', 'cancelled_by_driver', 'late', v_late));
end;
$$;
-- create or replace keeps these; restated so the migration says them (sql-conventions).
revoke all on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) to authenticated;
comment on function public.remove_passenger(uuid, text, public.cancel_reason, text, boolean, uuid) is
  'B36, 03 §4.2 BK-10: the driver removes a passenger; late under 12 h needs the ack and a reason code, except a holiday removal before the trip starts on a campus holiday.';
