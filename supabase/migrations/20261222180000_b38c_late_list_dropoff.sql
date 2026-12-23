-- B38c, the late mark for a trip whose passengers get off at listed drop-offs (design 03 §3.10, §3.16, §4.7 report_arrival;
-- the "Held back" item of the geofence-arrival work, 22 Dec 2026). The app sends no list today (its « Arrived » is the
-- trip-level tap), so this closes an API-level gap: a driver's client can drop the seats off by list (the demo seed does not).
--
-- The fault: private.evaluate_late measured a to_campus trip only from a TRIP-level `arrived` arrival_event (the driver's
-- « Arrived » tap or the geofence). A driver who drops passengers off with `report_arrival(p_booking_ids => list)` stores
-- one event per seat and no trip-level one, so the trip arrived `not_measured`: no band, no mark, no late figure on the
-- seats, however late the car was, and dropping the seats off one by one avoided the measurement altogether.
--
-- The fix is in evaluate_late alone. When the trip arrived by the driver's tap (`arrival_source = 'driver_tap'`) and has
-- no trip-level event, the call that arrived the trip (the latest per-seat `arrived` event of source driver_tap, by id,
-- which follows the trip's row lock) is the driver's « arrived » for it: its received_at is the first event (the 15-minute window of §3.10 runs from it) and its effective_ts is `A`, as for a tap; its
-- client_event_id picks the seats of that call, and the rest is part 1's (bands, the driver's one pending mark, the
-- notices to the seats of that call). A seat the driver dropped off earlier on its own call keeps no figure, as today.
-- Design 03 §3.10 and 04 §6.3 said only a trip-level « Arrived » measures; they are amended in this change (a list that
-- arrives the trip is priority 2's equal), with one guard that keeps the old reading where it mattered: a list whose
-- seat events carry the `far`, `mocked` or `teleport` flag (report_arrival sets them from the evidence, 03 §3.9) is a
-- drop-off along the way, not the arrival, and leaves the trip unmeasured. A trip-level tap flagged far is still
-- measured, because there the driver claims the arrival. The flags come from the evidence the driver's client sends, so a
-- client that sends `far` on a list avoids the mark; that is no regression (every list was unmeasured before).
--
-- What does NOT change, on purpose: no trip-level event is written for a list. The live session's end reason is derived
-- from the presence of one (private.live_stop_reason: a driver_tap arrival with a trip-level event is `campus_reached`,
-- else `last_dropoff`), so a list drop-off still ends the sharing as `last_dropoff`, as 03 §3.16 has it (a test pins it).
-- A trip arrived by a passenger's tap (confirm_arrival) or by the auto-close has another arrival_source and stays
-- `not_measured` (T-LATE-6, DL-12); from_campus trips stay unmeasured; a trip with a trip-level event behaves as before.
-- No table, column, grant or policy changes; the function keeps its owner-only privileges.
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
  select min(e.received_at) into v_first from public.arrival_events as e
  where e.trip_id = v.id and e.booking_id is null and e.kind = 'arrived' and e.source in ('driver_tap', 'geofence');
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
      order by c.clean desc, a, e.id limit 1) as x;
    v_late := pg_catalog.floor(extract(epoch from v_a - v.latest_arrival_at))::integer;
    -- 02 §6.8.1: a mark needs more than 5 minutes, so the grace is never below 300 s, whatever the setting says.
    v_status := case when v_late <= greatest((private.setting('late.grace_s') #>> '{}')::integer, 300)
        then 'on_time'::public.late_status
      when v_late <= (private.setting('late.full_refund_after_s') #>> '{}')::integer then 'half'::public.late_status
      else 'full'::public.late_status end;
    v_late := greatest(v_late, 0);
  end if;

  update public.trips as t set late_status = v_status, late_by_s = v_late where t.id = v.id;
  update public.bookings as b set late_by_s = v_late
  where b.trip_id = v.id and b.status = 'completed' and exists (select 1 from public.arrival_events as e
    where e.booking_id = b.id and e.kind = 'arrived' and e.source in ('driver_tap', 'geofence')
      and (e.client_event_id = v_cid or exists (select 1 from public.arrival_events as l
        where l.trip_id = e.trip_id and l.booking_id is null and l.kind = 'arrived'
          and l.client_event_id = e.client_event_id)));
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
  else
    update public.reliability_events as r set status = 'voided', resolved_at = p_now
    where r.kind = 'late_arrival' and r.trip_id = v.id and r.status = 'pending';
  end if;
  return v_status;
end;
$$;

revoke all on function private.evaluate_late(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.evaluate_late(uuid, timestamptz) is
  'B38c, 03 §3.10, 04 §6.3: measures a to_campus trip''s arrival against its promise from the stored trip-level events, or, for a trip arrived by the driver''s list drop-offs, from the last call''s seat events (not flagged far, mocked or teleport); owner only.';
