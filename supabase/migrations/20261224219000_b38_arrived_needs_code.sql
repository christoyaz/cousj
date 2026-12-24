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

-- interrupt_trip is 20261216008000's with one refusal more (TR-7): no live seat and a completed one.
create or replace function public.interrupt_trip(p_trip_id uuid, p_reason text, p_note text, p_client_event_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v public.trips;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_told uuid[] := '{}'::uuid[];
  v_cancelled uuid[] := '{}'::uuid[];
  v_disputed uuid[] := '{}'::uuid[];
begin
  perform private.assert_not_deleted(v_uid);
  if p_client_event_id is null then
    perform private.invalid_input('client_event_id', 'required');
  end if;
  if p_reason is null or p_reason not in ('breakdown', 'accident', 'emergency', 'other') then
    perform private.invalid_input('reason', 'allowed');
  end if;
  if p_note is not null and not private.is_clean_text(p_note, 500) then
    perform private.invalid_input('note', 'clean_text_500');
  end if;
  select * into v from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- 03 §1.8: the trip (3), its passengers in ascending id (4), the requests (5), the bookings (6).
  perform 1 from public.trips as t where t.id = v.id for update;
  if exists (select 1 from public.arrival_events as e where e.trip_id = v.id and e.booking_id is null
      and e.kind = 'interrupted' and e.client_event_id = p_client_event_id) then
    select coalesce(array_agg(b.id order by b.id) filter (where b.status = 'cancelled_by_driver'), '{}'),
      coalesce(array_agg(b.id order by b.id) filter (where b.status = 'disputed'), '{}')
    into v_cancelled, v_disputed
    from public.bookings as b
    where b.id in (select e.booking_id from public.arrival_events as e where e.trip_id = v.id
      and e.kind = 'interrupted' and e.client_event_id = p_client_event_id);
    return jsonb_build_object('trip_id', v.id, 'status', (select t.status from public.trips as t where t.id = v.id),
      'cancelled_booking_ids', to_jsonb(v_cancelled), 'disputed_booking_ids', to_jsonb(v_disputed));
  end if;
  perform private.advance_trip(v.id, v_now);
  select * into v from public.trips as t where t.id = v.id;
  if v.status <> 'in_progress' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v.status, 'allowed', array['in_progress'])::text,
      hint = 'errors.invalid_state';
  end if;
  -- No seat left to end and one already completed (on a never-started trip the code lets a passenger finish): the ride
  -- happened, so it is not cancelled under that seat; the driver's « Arrived » or the auto-close ends the trip.
  if not exists (select 1 from public.bookings as b where b.trip_id = v.id and b.status in ('confirmed', 'boarded'))
      and exists (select 1 from public.bookings as b where b.trip_id = v.id and b.status = 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'rule', 'ride_completed')::text, hint = 'errors.invalid_state';
  end if;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = v.id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = v.id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = v.id and b.status in ('confirmed', 'boarded')
  order by b.id for update;

  -- Late (BK-10) only for 'other' with a seat on board, as the mark below.
  update public.trips as t set status = 'cancelled', cancelled_at = v_now, cancelled_by = 'member',
    cancel_reason_code = 'interrupted', late_cancel = p_reason = 'other' and exists (select 1
      from public.bookings as b where b.trip_id = v.id and b.status in ('confirmed', 'boarded'))
  where t.id = v.id;
  insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
  values (v.id, null, 'interrupted', 'driver_tap', v_uid, p_client_event_id, v_now);
  v_ctx := jsonb_build_object('trip_id', v.id, 'campus_id', v.campus_id, 'direction', v.direction,
    'reason_code', 'interrupted');
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = v.id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
    values (v.id, v_id, 'interrupted', 'driver_tap', v_uid, p_client_event_id, v_now);
    if p_reason = 'other' then
      perform private.end_booking(v_id, 'cancelled_by_driver', 'interrupted', null, true, v_now);
      v_cancelled := v_cancelled || v_id;
    else
      perform private.release_booking(v_id);
      perform private.open_dispute(v_id, 'interrupted_trip', null, 'system', null,
        case when p_reason in ('accident', 'emergency') then 'accident_or_emergency' end, p_note, null,
        v_now + pg_catalog.make_interval(mins => (private.setting('contest.window') #>> '{}')::integer));
      v_disputed := v_disputed || v_id;
    end if;
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v.id::text || ':' || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id in
    select r.id from public.ride_requests as r where r.trip_id = v.id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', v_now);
  end loop;
  if p_reason = 'other' and cardinality(v_cancelled) > 0 then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, status, created_at)
    values (v_uid, 'driver', 'late_cancel', v.id, null,
      floor(extract(epoch from v.departure_at - v_now))::integer, 'confirmed', v_now);
  end if;
  perform private.broadcast('trip:' || v.id::text, 'trip.updated', jsonb_build_object('trip_id', v.id,
    'edit_seq', v.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = v.id)));
  return jsonb_build_object('trip_id', v.id, 'status', 'cancelled', 'cancelled_booking_ids', to_jsonb(v_cancelled),
    'disputed_booking_ids', to_jsonb(v_disputed));
end;
$$;
revoke all on function public.interrupt_trip(uuid, text, text, uuid) from public, anon, service_role;
grant execute on function public.interrupt_trip(uuid, text, text, uuid) to authenticated;
comment on function public.interrupt_trip(uuid, text, text, uuid) is
  'B38, 03 §4.7 TR-7: the driver ends a running trip; other is a late cancel, the three others go to staff as disputes. Refused once the only seats are completed.';

-- get_trip_wrap_up is 20261224213000's (an interrupted trip's no-show-marked seats) with one case more (TR-7): a
-- seat completed before the interrupt.
create or replace function public.get_trip_wrap_up(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_found boolean;
  v_driver boolean;
  v_own public.bookings;
  v_mark public.reliability_events;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  v_driver := v_found and v.driver_id is not distinct from v_uid;
  if v_found and not v_driver then
    -- bookings_live_key allows one confirmed or boarded seat per trip; the newest seat wins, as get_trip's does.
    select * into v_own from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc, b.id limit 1;
  end if;
  if not v_found or (not v_driver and (v_own.id is null or private.is_blocked_between(v_uid, v.driver_id))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  if v.status = 'cancelled' then
    -- an interrupted trip: a seat that carries a no-show mark (the contest stays reachable) or that completed before
    -- the interrupt (TR-7), read by the driver (with the rider) or by its own passenger. The gate uses the
    -- aggregate's statuses and filter below, so what the driver reads never depends on another seat; a trip cancelled
    -- before it ran has neither and stays refused
    if not exists (
      select 1 from public.bookings as b
      where b.trip_id = v.id
        and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
        and (exists (select 1 from public.reliability_events as m where m.booking_id = b.id and m.kind = 'no_show')
          or (v.cancel_reason_code is not distinct from 'interrupted' and b.completed_at is not null))
        and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
    ) then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
        hint = 'errors.invalid_state';
    end if;
  elsif v.status not in ('in_progress', 'arrived', 'completed') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['in_progress', 'arrived', 'completed'])::text,
      hint = 'errors.invalid_state';
  end if;
  select * into v_mark from public.reliability_events as r
  where r.trip_id = v.id and r.kind = 'late_arrival' and r.status <> 'voided';
  return jsonb_build_object(
    'trip_id', v.id,
    'trip_status', v.status,
    'arrived_at', v.arrived_at,
    'bookings', coalesce((
      select jsonb_agg(y.j order by y.seq nulls last, y.confirmed_at, y.id)
      from (
        select b.id, b.confirmed_at, s.seq,
          jsonb_build_object('booking_id', b.id, 'status', b.status,
            'arrival', case when b.completed_at is not null then jsonb_build_object('at', b.completed_at,
              'source', b.arrival_source) end,
            'late', case when b.late_by_s is not null then jsonb_build_object(
              'minutes', pg_catalog.ceil(b.late_by_s / 60.0)::integer, 'mark', v_mark.id is not null,
              'contest_until', v_mark.contest_until, 'mark_status', v_mark.status) end,
            'no_show', (select jsonb_build_object('by', m.role, 'at', m.created_at, 'contest_until', m.contest_until,
                'status', m.status)
              from public.reliability_events as m
              where m.booking_id = b.id and m.kind = 'no_show' order by m.id desc limit 1))
          || case when v_driver then jsonb_build_object('rider', private.person(v_uid, b.passenger_id))
                  else '{}'::jsonb end as j
        from public.bookings as b
        left join public.trip_stops as s on s.id = b.pickup_stop_id
        where b.trip_id = v.id
          and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
          and (v.status <> 'cancelled' or exists (
              select 1 from public.reliability_events as m where m.booking_id = b.id and m.kind = 'no_show')
            or (v.cancel_reason_code is not distinct from 'interrupted' and b.completed_at is not null))
          and ((v_driver and private.person(v_uid, b.passenger_id) is not null) or b.id = v_own.id)
      ) as y), '[]'));
end;
$$;
revoke all on function public.get_trip_wrap_up(uuid) from public, anon, service_role;
grant execute on function public.get_trip_wrap_up(uuid) to authenticated;
comment on function public.get_trip_wrap_up(uuid) is
  'The trip day''s end for its driver or a seated passenger: arrivals, late and no-show marks (03 §3.10); an interrupted trip answers only for its no-show-marked seats (so the contest stays reachable) and its completed seats.';
