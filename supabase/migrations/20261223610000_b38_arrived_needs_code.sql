-- « I've arrived » never ends a trip the driver never started (design 03 TR-6, BK-6, §4.7 confirm_arrival; the PC
-- manager's decision on the student's delegation, decisions log). While trips.driver_started_at is null, a seat still
-- on board is refused (invalid_state, rule driver_not_started) unless its pickup code boarded it
-- (bookings.pickup_code_at), and then only that seat completes: the trip stays in_progress until the driver's
-- « Arrived » or the auto-close. A started trip and a seat already completed behave as before.
create or replace function public.confirm_arrival(p_booking_id uuid, p_client_event_id uuid, p_client_ts timestamptz default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.bookings;
  v_trip public.trips;
begin
  perform private.assert_not_deleted(v_uid);
  if p_client_event_id is null then
    perform private.invalid_input('client_event_id', 'required');
  end if;
  select * into v from public.bookings as b where b.id = p_booking_id;
  if not found or v_uid is null or v.passenger_id is distinct from v_uid then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'booking_id')::text, hint = 'errors.not_found';
  end if;
  -- 03 §1.8: the trip, then the booking; the clock first.
  perform 1 from public.trips as t where t.id = v.trip_id for update;
  select * into v from public.bookings as b where b.id = p_booking_id for update;
  perform private.advance_trip(v.trip_id, v_now);
  select * into v_trip from public.trips as t where t.id = v.trip_id;
  if private.trip_day_replay(v.trip_id, v.id, p_client_event_id) or exists (select 1 from public.arrival_events as e
      where e.booking_id = v.id and e.kind = 'passenger_confirmed') then
    return jsonb_build_object('booking_id', v.id, 'status', v.status, 'trip_status', v_trip.status,
      'release_at', null);
  end if;
  if v.status not in ('confirmed', 'boarded', 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['confirmed', 'boarded', 'completed'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_now < v_trip.departure_at then
    raise exception using errcode = 'PT409', message = 'too_early',
      detail = json_build_object('opens_at', v_trip.departure_at)::text, hint = 'errors.too_early';
  end if;
  if v_trip.status not in ('in_progress', 'arrived') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status,
        'allowed', array['in_progress', 'arrived'])::text, hint = 'errors.invalid_state';
  end if;

  -- A trip the driver never started (no Start trip): only a seat its pickup code boarded may be ended from here.
  if v_trip.driver_started_at is null and v.status in ('confirmed', 'boarded') and v.pickup_code_at is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'rule', 'driver_not_started')::text, hint = 'errors.invalid_state';
  end if;

  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, client_ts,
    received_at)
  values (v.trip_id, v.id, 'passenger_confirmed', 'passenger_tap', v_uid, p_client_event_id, p_client_ts, v_now);
  if private.complete_booking(v.id, 'passenger_tap', v_now) then
    -- never started: only this seat completes; the driver's « Arrived » or the auto-close ends the trip
    if v_trip.driver_started_at is not null then
      v_trip.status := private.arrive_trip(v.trip_id, 'passenger_tap', v_now);
    end if;
    perform private.broadcast('trip:' || v.trip_id::text, 'trip.updated', jsonb_build_object('trip_id', v.trip_id,
      'edit_seq', v_trip.edit_seq, 'route_version', v_trip.route_version));
    perform private.mark_verified_all(array[v.passenger_id], v_now);
  end if;
  return jsonb_build_object('booking_id', v.id, 'status', 'completed', 'trip_status', v_trip.status,
    'release_at', null);
end;
$$;
revoke all on function public.confirm_arrival(uuid, uuid, timestamptz) from public, anon, service_role;
grant execute on function public.confirm_arrival(uuid, uuid, timestamptz) to authenticated;
comment on function public.confirm_arrival(uuid, uuid, timestamptz) is
  'B38, 03 §4.7 BK-6: the passenger''s « I''ve arrived safely », from the departure; one confirmation per seat. It never ends a trip the driver never started.';
