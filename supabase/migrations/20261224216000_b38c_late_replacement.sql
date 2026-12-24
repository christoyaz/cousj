-- B38c, the 15-minute replacement of the arrival instant (design 03 §3.10, 04 §6.3, T-LATE-5; owed since part 2a).
-- report_arrival refused every call on an arrived trip, so the first arrival event was final: a geofence after the
-- driver's tap was lost, and a passenger's « I've arrived » that reached the server first left a late trip unmeasured.
--
-- Now, within late.reevaluate_window of the arrival, a trip-level call on a to_campus trip is taken when it has a higher
-- priority than what A came from: a clean geofence over a tap, a list, a flagged geofence or nothing; the driver's tap or
-- a flagged geofence over nothing (the passenger's tap, the auto-close). Anything else is invalid_state as before. The
-- trip's status, arrived_at and arrival_source do not change; the event is stored and the late evaluation runs again
-- (the pending mark can only grow, nobody is told twice). A recorded lateness is never lowered. Refused once the mark is
-- disputed or decided.
--
-- report_arrival is 20261222060000's and evaluate_late 20261222180000's, each changed for this. Signatures, grants,
-- tables and policies are unchanged.

create or replace function private.evaluate_late(p_trip_id uuid, p_now timestamptz) returns public.late_status
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.trips;
  v_window constant interval := pg_catalog.make_interval(
    mins => (private.setting('late.reevaluate_window') #>> '{}')::integer);
  v_first timestamptz;
  v_cid uuid;
  v_a timestamptz;
  v_late integer;
  v_status public.late_status := 'not_measured'::public.late_status;
  v_seats integer;
  v_minutes smallint;
  v_mark bigint;
  v_passenger record;
begin
  select * into v from public.trips as t where t.id = p_trip_id;
  if not found or v.direction <> 'to_campus' or v.latest_arrival_at is null then
    return null;
  end if;
  -- After the auto-close, an event with no believed device time (queued offline, client_ts null) has only its receipt,
  -- which says when the phone reconnected and not when the car arrived: it measures nothing, so no mark comes of it.
  select min(e.received_at) into v_first from public.arrival_events as e
  where e.trip_id = v.id and e.booking_id is null and e.kind = 'arrived' and e.source in ('driver_tap', 'geofence')
    and (v.arrival_source is distinct from 'cron' or e.client_ts is not null);
  if v_first is null and v.arrival_source = 'driver_tap' then
    -- Seats dropped off by lists, no trip-level « Arrived »: the call that arrived the trip (the latest per-seat event; ids
    -- follow the trip's row lock, received_at is only the start of the transaction) measures it like a tap, from its seat
    -- events (they carry its client_event_id), so dropping the seats off one by one does not avoid the measurement. A list
    -- whose events report the car far from the campus, mocked or teleporting is a drop-off along the way, not the arrival:
    -- the trip stays unmeasured. A trip arrived by a passenger's tap or the auto-close has another arrival_source (DL-12).
    select e.client_event_id, e.received_at into v_cid, v_first from public.arrival_events as e
    where e.trip_id = v.id and e.booking_id is not null and e.kind = 'arrived' and e.source = 'driver_tap'
      and not exists (select 1 from public.arrival_events as o
        where o.trip_id = e.trip_id and o.booking_id is not null and o.kind = 'arrived' and o.source = 'driver_tap'
          and o.id > e.id)
      and not (e.flags && array['far', 'mocked', 'teleport']::public.arrival_flag[]);
  end if;
  if v_first is not null then
    -- A clean geofence wins (04 §6.3 priority 1): no too_early, far, mocked or teleport flag, and evidence that does not
    -- say far, mocked or teleport either; offline_late is information only (03 §3.9). A flagged one is a tap's equal.
    -- Among the candidates the earliest A wins. effective_ts is 02 §6.10.2's (the device's time, never after the
    -- receipt); how far back a device clock may be believed is an open design question (decisions log).
    select x.a into v_a from (
      select c.clean, e.id, case when c.clean then e.effective_ts - pg_catalog.make_interval(
          secs => coalesce((e.evidence ->> 'dwell_s')::integer, 0)) else e.effective_ts end as a
      from public.arrival_events as e
      cross join lateral (select e.source = 'geofence'
        and not (e.flags && array['too_early', 'far', 'mocked', 'teleport']::public.arrival_flag[])
        and coalesce(e.evidence ->> 'dist_bucket', '') not in ('le2000', 'gt2000')
        and not coalesce((e.evidence ->> 'mocked_seen')::boolean, false)
        and not coalesce((e.evidence ->> 'teleport_seen')::boolean, false) as clean) as c
      where e.trip_id = v.id and e.kind = 'arrived' and (e.booking_id is null or e.client_event_id = v_cid)
        and e.source in ('driver_tap', 'geofence') and e.received_at <= v_first + v_window
        and (v.arrival_source is distinct from 'cron' or e.client_ts is not null)
      order by c.clean desc, a, e.id limit 1) as x;
    v_late := pg_catalog.floor(extract(epoch from v_a - v.latest_arrival_at))::integer;
    -- 02 §6.8.1: a mark needs more than 5 minutes, so the grace is never below 300 s, whatever the setting says.
    v_status := case when v_late <= greatest((private.setting('late.grace_s') #>> '{}')::integer, 300)
        then 'on_time'::public.late_status
      when v_late <= (private.setting('late.full_refund_after_s') #>> '{}')::integer then 'half'::public.late_status
      else 'full'::public.late_status end;
    v_late := greatest(v_late, 0);
  end if;
  -- 03 §3.10: a recorded lateness only rises. A replacement never lowers it, so it never voids or shrinks the mark; the
  -- driver's contest is the remedy. (late_status orders on_time < half < full.)
  if v.late_by_s is not null then
    v_status := case when v_late is null then v.late_status else greatest(v_status, v.late_status) end;
    v_late := greatest(v_late, v.late_by_s);
  end if;

  update public.trips as t set late_status = v_status, late_by_s = v_late where t.id = v.id;
  update public.bookings as b set late_by_s = greatest(b.late_by_s, v_late)
  where b.trip_id = v.id and b.status = 'completed' and (
    -- T-LATE-5: a replacement moves the seats already measured and, after the auto-close, the seats it completed
    -- (03 §3.10's scope; those have no `arrived` event, only `auto_closed`, and the driver's evidence came after it).
    -- A seat its passenger completed by their own tap stays unmeasured, as before.
    b.late_by_s is not null and exists (select 1 from public.arrival_events as o
      where o.booking_id = b.id and o.kind = 'arrived' and o.source in ('driver_tap', 'geofence'))
    or exists (select 1 from public.arrival_events as c
      join public.arrival_events as l on l.trip_id = c.trip_id and l.id > c.id and l.booking_id is null
        and l.kind = 'arrived' and l.source in ('driver_tap', 'geofence')
      where c.booking_id = b.id and c.kind = 'auto_closed')
    or exists (select 1 from public.arrival_events as e
      where e.booking_id = b.id and e.kind = 'arrived' and e.source in ('driver_tap', 'geofence')
        and (e.client_event_id = v_cid or exists (select 1 from public.arrival_events as l
          where l.trip_id = e.trip_id and l.booking_id is null and l.kind = 'arrived'
            and l.client_event_id = e.client_event_id))));
  get diagnostics v_seats = row_count;

  if v_status in ('half', 'full') and v_seats > 0 and v.driver_id is not null then
    v_minutes := pg_catalog.ceil(v_late / 60.0)::smallint;
    insert into public.reliability_events (user_id, role, kind, trip_id, minutes_late, status, contest_until, created_at)
    values (v.driver_id, 'driver', 'late_arrival', v.id, v_minutes, 'pending',
      p_now + pg_catalog.make_interval(mins => (private.setting('contest.window') #>> '{}')::integer), p_now)
    on conflict do nothing returning id into v_mark;
    if v_mark is null then
      update public.reliability_events as r set minutes_late = v_minutes
      where r.kind = 'late_arrival' and r.trip_id = v.id and r.status = 'pending';
    else
      -- 03 §3.10: the driver and each passenger on board are told. private.emit stays silent when the caller is the
      -- recipient, so a tap by the driver tells the passengers only.
      perform private.emit('late_arrival.marked', v.driver_id, jsonb_build_object('trip_id', v.id, 'side', 'driver',
        'minutes', v_minutes, 'late_status', v_status::text, 'campus_id', v.campus_id),
        'late_arrival.marked:' || v.id::text || ':' || v.driver_id::text);
      for v_passenger in select b.id, b.passenger_id from public.bookings as b
        where b.trip_id = v.id and b.late_by_s is not null and b.status = 'completed' and b.passenger_id is not null
        order by b.id
      loop
        perform private.emit('late_arrival.marked', v_passenger.passenger_id, jsonb_build_object('trip_id', v.id,
          'booking_id', v_passenger.id, 'side', 'passenger', 'minutes', v_minutes, 'late_status', v_status::text,
          'campus_id', v.campus_id), 'late_arrival.marked:' || v.id::text || ':' || v_passenger.passenger_id::text);
      end loop;
    end if;
  end if;
  return v_status;
end;
$$;


create or replace function public.report_arrival(p_trip_id uuid, p_booking_ids uuid[], p_source text,
  p_client_event_id uuid, p_client_ts timestamptz, p_evidence jsonb default '{}', p_confirm_early boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_evidence jsonb := coalesce(p_evidence, '{}'::jsonb);
  v_client_ts timestamptz;
  v_effective timestamptz;
  v_early_ts timestamptz;
  v_flags public.arrival_flag[] := '{}'::public.arrival_flag[];
  v_dwell integer;
  v_floor_s integer;
  v_factor numeric;
  v public.trips;
  v_id uuid;
  v_status public.booking_status;
  v_passenger uuid;
  v_early boolean;
  v_mark public.reliability_events;
  v_completed uuid[] := '{}'::uuid[];
  v_disputed uuid[] := '{}'::uuid[];
  v_verify uuid[] := '{}'::uuid[];
  v_replaces boolean := false;
begin
  perform private.assert_not_deleted(v_uid);
  if p_client_event_id is null then
    perform private.invalid_input('client_event_id', 'required');
  end if;
  if p_source is null or p_source not in ('driver_tap', 'geofence') then
    perform private.invalid_input('source', 'allowed');
  end if;
  if jsonb_typeof(v_evidence) <> 'object' or not private.arrival_evidence_ok(v_evidence) then
    perform private.invalid_input('evidence', 'allowed');
  end if;
  if p_source = 'geofence' then
    -- 03 §4.7: the geofence is a trip-level signal, behind the live-location kill switch (the one flag Core reads).
    if not private.feature('live_location') or p_booking_ids is not null then
      perform private.invalid_input('source', 'not_available');
    end if;
    if not (v_evidence ? 'dwell_s') then
      perform private.invalid_input('dwell_s', 'required');
    end if;
  end if;
  if p_booking_ids is not null and (cardinality(p_booking_ids) = 0 or cardinality(p_booking_ids) > 8
      or array_position(p_booking_ids, null) is not null) then
    perform private.invalid_input('booking_ids', 'allowed');
  end if;
  select * into v from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- 03 §1.8: the trip, then its bookings in id order.
  perform 1 from public.trips as t where t.id = v.id for update;
  if p_source = 'geofence' and v.direction <> 'to_campus' then
    perform private.invalid_input('source', 'not_available'); -- a from_campus trip ends in drop-offs
  end if;
  if v_now < v.departure_at then
    raise exception using errcode = 'PT409', message = 'too_early',
      detail = json_build_object('opens_at', v.departure_at)::text, hint = 'errors.too_early';
  end if;
  if exists (select 1 from public.arrival_events as e where e.trip_id = v.id
      and e.client_event_id = p_client_event_id) then
    -- A replay: the current state of the seats the call stored an event for.
    select coalesce(array_agg(b.id order by b.id) filter (where b.status = 'completed'), '{}'),
      coalesce(array_agg(b.id order by b.id) filter (where b.status = 'disputed'), '{}')
    into v_completed, v_disputed
    from public.bookings as b
    where b.id in (select e.booking_id from public.arrival_events as e where e.trip_id = v.id
      and e.client_event_id = p_client_event_id and e.kind = 'arrived');
    return jsonb_build_object('completed_booking_ids', to_jsonb(v_completed), 'disputed_booking_ids',
      to_jsonb(v_disputed), 'trip_status', (select t.status from public.trips as t where t.id = v.id),
      'late_status', (select case when t.status in ('arrived', 'completed') then t.late_status::text end
        from public.trips as t where t.id = v.id));
  end if;
  perform private.advance_trip(v.id, v_now);
  select * into v from public.trips as t where t.id = v.id;
  -- 03 §3.10, T-LATE-5: within late.reevaluate_window of the arrival, a trip-level call of a higher priority than the
  -- evidence A came from is still taken: a clean geofence over anything but a clean geofence, the driver's evidence over
  -- none (a passenger's tap or the auto-close). A contested or decided mark is staff's: its figures no longer move.
  -- A geofence replaces only with what the phone's detector sends (arrival-detector.ts: inside the zone, its accuracy
  -- and both flags seen), so a dwell alone replaces nothing. The client can still make these up: an accepted limit.
  -- coalesce: a null late_status reads as « replaces nothing ».
  v_replaces := coalesce(v.status = 'arrived' and p_booking_ids is null and v.direction = 'to_campus'
    and v.latest_arrival_at is not null
    and v_now <= v.arrived_at + pg_catalog.make_interval(
      mins => (private.setting('late.reevaluate_window') #>> '{}')::integer)
    and not exists (select 1 from public.reliability_events as r
      where r.trip_id = v.id and r.kind = 'late_arrival' and r.status <> 'pending')
    and (v.late_status = 'not_measured'
      or p_source = 'geofence'
        -- The incoming geofence is clean (the flags the event would be stored with) and none is stored yet.
        and not (coalesce(v_evidence ->> 'dist_bucket', '') in ('le2000', 'gt2000')
          or coalesce((v_evidence ->> 'mocked_seen')::boolean, false)
          or coalesce((v_evidence ->> 'teleport_seen')::boolean, false)
          or least(coalesce(p_client_ts, v_now), v_now) < v.departure_at + pg_catalog.make_interval(
            secs => (private.setting('arrival.too_early_floor_s') #>> '{}')::integer))
        and not exists (select 1 from public.arrival_events as e
          where e.trip_id = v.id and e.booking_id is null and e.kind = 'arrived' and e.source = 'geofence'
            and not (e.flags && array['too_early', 'far', 'mocked', 'teleport']::public.arrival_flag[])))
    -- It also carries a device time the server believes: without one the receipt would read as the arrival (§3.9).
    and (p_source <> 'geofence' or v_evidence ->> 'dist_bucket' = 'le150'
      and v_evidence ->> 'acc_bucket' in ('le20', 'le50') and v_evidence ?& array['mocked_seen', 'teleport_seen']
      and p_client_ts is not null and p_client_ts >= v_now - pg_catalog.make_interval(
        secs => (private.setting('arrival.client_ts_trust_s') #>> '{}')::integer)),
    false);
  if v.status <> 'in_progress' and not v_replaces then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v.status, 'allowed', array['in_progress'])::text,
      hint = 'errors.invalid_state';
  end if;
  if p_booking_ids is not null and exists (select 1 from unnest(p_booking_ids) as x (id)
      where not exists (select 1 from public.bookings as b where b.id = x.id and b.trip_id = v.id)) then
    perform private.invalid_input('booking_ids', 'not_on_trip');
  end if;
  perform 1 from public.bookings as b
  where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
  order by b.id for update;

  -- 02 §6.10.2's effective_ts, the device's time never later than the receipt (T-ARR-8), and a device time that
  -- reaches us more than arrival.client_ts_trust_s after its stamp is not believed: it is stored as no device time, so
  -- effective_ts is the receipt and a backdated stamp cannot make an arrival read on time. 03 §3.9's offline_late is
  -- the 30-minute reading of the same gap, information only.
  v_client_ts := case when p_client_ts is null then null
    when v_now - p_client_ts > pg_catalog.make_interval(
      secs => (private.setting('arrival.client_ts_trust_s') #>> '{}')::integer) then null else p_client_ts end;
  v_effective := least(coalesce(v_client_ts, v_now), v_now);
  -- 03 §3.9 too_early reads the device's time as sent: a stamp that is not believed for the lateness cannot turn an early
  -- tap into a plain one (only a null stamp reads as now, as before).
  v_early_ts := least(coalesce(p_client_ts, v_now), v_now);
  -- 03 §3.9 red flags the server sets from the device's evidence (taps too); too_early is added per event below.
  if v_evidence ->> 'dist_bucket' in ('le2000', 'gt2000') then
    v_flags := v_flags || array['far']::public.arrival_flag[];
  end if;
  if coalesce((v_evidence ->> 'mocked_seen')::boolean, false) then
    v_flags := v_flags || array['mocked']::public.arrival_flag[];
  end if;
  if coalesce((v_evidence ->> 'teleport_seen')::boolean, false) then
    v_flags := v_flags || array['teleport']::public.arrival_flag[];
  end if;
  if p_client_ts is not null and v_now - p_client_ts > interval '30 minutes' then
    v_flags := v_flags || array['offline_late']::public.arrival_flag[];
  end if;
  if p_source = 'geofence' then
    -- 04 §6.2: dwell_s is the seconds since the entry, in 10 s steps; the device's claim is capped (a long dwell
    -- would backdate A, up to 600 s) by arrival.dwell_max_s, itself rounded down to a 10 s step.
    v_dwell := least((v_evidence ->> 'dwell_s')::integer,
      (private.setting('arrival.dwell_max_s') #>> '{}')::integer);
    v_evidence := jsonb_set(v_evidence, '{dwell_s}', to_jsonb(v_dwell - v_dwell % 10));
  end if;

  -- 03 §3.9 too_early, checked over every seat the tap stores an event for (the live seats and the driver_no_show
  -- seats whose mark still waits, as the loop below) and, for the trip-level tap, the floor, before anything is
  -- stored.
  v_floor_s := (private.setting('arrival.too_early_floor_s') #>> '{}')::integer;
  v_factor := (private.setting('arrival.too_early_leg_factor') #>> '{}')::numeric;
  v_early := (p_booking_ids is null and v_early_ts < v.departure_at + pg_catalog.make_interval(secs => v_floor_s))
    or exists (select 1 from public.bookings as b
      where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
        and (b.status in ('confirmed', 'boarded') or b.status = 'driver_no_show' and exists (
          select 1 from public.reliability_events as r where r.booking_id = b.id and r.kind = 'no_show'
            and r.role = 'driver' and r.status = 'pending' and r.contest_until > v_now))
        and v_early_ts < v.departure_at
          + pg_catalog.make_interval(secs => greatest(v_floor_s, v_factor * coalesce(b.leg_duration_s, 0))));
  if v_early and not coalesce(p_confirm_early, false) then
    raise exception using errcode = 'PT409', message = 'confirm_early_required',
      detail = json_build_object('field', 'arrival')::text, hint = 'errors.confirm_early_required';
  end if;

  for v_id, v_status, v_passenger, v_early in
    select b.id, b.status, b.passenger_id, v_early_ts < v.departure_at
        + pg_catalog.make_interval(secs => greatest(v_floor_s, v_factor * coalesce(b.leg_duration_s, 0)))
    from public.bookings as b
    where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
      and b.status in ('confirmed', 'boarded', 'driver_no_show')
    order by b.id
  loop
    if v_status = 'driver_no_show' then
      -- BK-13: only while the driver's mark still waits; a mark already decided leaves the seat as it is.
      select * into v_mark from public.reliability_events as r
      where r.booking_id = v_id and r.kind = 'no_show' and r.role = 'driver'
      for update;
      if not found or v_mark.status <> 'pending' or v_mark.contest_until <= v_now then
        continue;
      end if;
    end if;
    insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, client_ts,
      received_at, flags, evidence)
    values (v.id, v_id, 'arrived', p_source, v_uid, p_client_event_id, v_client_ts, v_now,
      case when v_early then array['too_early']::public.arrival_flag[] || v_flags else v_flags end, v_evidence);
    if v_status = 'driver_no_show' then
      perform private.open_dispute(v_id, 'conflicting_no_show', null, 'system', null, null, null, v_mark.id, v_now);
      v_disputed := v_disputed || v_id;
    else
      perform private.complete_booking(v_id, p_source::public.arrival_source, v_now);
      v_completed := v_completed || v_id;
      v_verify := v_verify || v_passenger;
      if v_passenger is not null then
        perform private.emit('arrival.recorded', v_passenger, jsonb_build_object('trip_id', v.id, 'booking_id', v_id,
          'campus_id', v.campus_id, 'direction', v.direction), 'arrival.recorded:' || v_id::text);
      end if;
    end if;
  end loop;
  if p_booking_ids is null then
    insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, client_ts,
      received_at, flags, evidence, late_by_s)
    values (v.id, null, 'arrived', p_source, v_uid, p_client_event_id, v_client_ts, v_now,
      case when v_early_ts < v.departure_at + pg_catalog.make_interval(secs => v_floor_s)
        then array['too_early']::public.arrival_flag[] || v_flags else v_flags end, v_evidence,
      case when v.direction = 'to_campus' and v.latest_arrival_at is not null
          and (v.arrival_source is distinct from 'cron' or v_client_ts is not null)
        then greatest(pg_catalog.floor(extract(epoch from v_effective - v.latest_arrival_at))::integer, 0) end);
  end if;

  if v_replaces then
    perform private.evaluate_late(v.id, v_now); -- the trip stays as it arrived; only A and what follows from it move
  else
    v.status := private.arrive_trip(v.id, p_source::public.arrival_source, v_now);
  end if;
  perform private.broadcast('trip:' || v.id::text, 'trip.updated', jsonb_build_object('trip_id', v.id,
    'edit_seq', v.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = v.id)));
  perform private.mark_verified_all(v_verify, v_now);
  return jsonb_build_object('completed_booking_ids', to_jsonb(v_completed), 'disputed_booking_ids',
    to_jsonb(v_disputed), 'trip_status', v.status,
    'late_status', (select case when t.status in ('arrived', 'completed') then t.late_status::text end
        from public.trips as t where t.id = v.id));
end;
$$;
revoke all on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean)
  from public, anon, service_role;
grant execute on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean) to authenticated;
comment on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean) is
  '03 §4.7 + §3.10: the driver''s « Arrived » (tap or geofence) and « Dropped off »; within 15 minutes a better source replaces the arrival instant.';
revoke all on function private.evaluate_late(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.evaluate_late(uuid, timestamptz) is
  '03 §3.10: the late status from the best arrival evidence; after the auto-close only a believed device time measures.';
