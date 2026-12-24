-- B37 part 3b (design 03 §3.6 renewal step, DL-8, SB-1, SB-3; 02 §6.4.4): the standing weekly seats renew in the transaction
-- that materialises the occurrence.
--  * private.renew_series_bookings(trip, now): for each active standing seat of the trip's series on the trip's weekday, in
--    pickup order, a confirmed booking with its stop between the two ends (the destination moves up one), a conversation (the
--    bookings trigger), booking.renewed. Skipped, silently: a seat with a booking on the trip already (also a cancelled one,
--    so "only this day" stays cancelled), a passenger who is not an active member, a block between the two (a notice would show
--    it; the seat stays and is hidden by its policy), no free seat, an overlap with the passenger's other booking or trip.
--    The legs and ETAs of the stops are not recomputed here: the route is left 'stale' for B15's recompute, as a stop removal
--    does (B36). No wallet yet (X6): payment_mode stays 'none', no price.
--  * private.materialise_series re-created from 20261217040000: the driver's and the standing passengers' user locks in one
--    ascending pass, the renewal on each new occurrence, and a catch-up over the series' earlier occurrences (SB-1's "every other
--    already-materialised occurrence", SB-3's resume).
-- Not here: the notice of a skipped week (a new notification kind and its app text), the price and the hold (X6), the unfunded
-- renewals, suspension and ban hooks, retention, the export, end_series_booking and the weekly scope of cancel (parts 3c and 4).

create function private.renew_series_bookings(p_trip uuid, p_now timestamptz, p_catch_up boolean default false) returns integer
language plpgsql volatile set search_path = ''
as $$
declare
  v_t public.trips;
  v_sb public.series_bookings;
  v_n integer := 0;
  v_to boolean;
  v_eta timestamptz;
  v_seq smallint;
  v_booking uuid;
  v_stop uuid;
  v_leg integer;
  v_series public.trip_series;
  v_date date;
  v_req uuid;
  v_req_row public.ride_requests;
  v_sib public.trips;
begin
  select * into v_t from public.trips as t where t.id = p_trip;
  if not found or v_t.series_id is null or v_t.detached or v_t.status <> 'scheduled' or v_t.departure_at <= p_now then
    return 0;
  end if;
  select * into v_series from public.trip_series as s where s.id = v_t.series_id;
  -- Review round 1: only an occurrence as the series schedules it. A driver who moved the occurrence (another day or time)
  -- never booked the passenger onto the new time; nothing marks such a trip detached, so it is compared with the series.
  if v_t.departure_at is distinct from (v_t.occurrence_date + v_series.local_departure_time) at time zone v_series.tz then
    return 0;
  end if;
  v_date := (v_t.departure_at at time zone 'Asia/Beirut')::date;
  v_to := v_t.direction = 'to_campus';
  for v_sb in
    select sb.* from public.series_bookings as sb
    where sb.series_id = v_t.series_id and sb.status = 'active' and sb.passenger_id is not null
      and sb.weekday = extract(isodow from v_date)::smallint
    order by sb.pickup_offset_s, sb.passenger_id, sb.id
    for update of sb
  loop
    select * into v_t from public.trips as t where t.id = p_trip;
    continue when v_t.seats_booked >= v_t.seats_total
      or exists (select 1 from public.bookings as b where b.trip_id = p_trip and b.passenger_id = v_sb.passenger_id)
      or not private.is_active_member(v_sb.passenger_id)
      or private.is_blocked_between(v_t.driver_id, v_sb.passenger_id)
      or private.user_has_overlap(v_sb.passenger_id, v_t.departure_at, v_t.window_end_at)
      or private.user_has_booking_same_need(v_sb.passenger_id, v_t.direction, v_date)
      or not exists (select 1 from public.trip_stops as s
        where s.trip_id = p_trip and s.kind = 'destination' and s.status <> 'removed' and s.seq < 5);
    v_eta := v_t.departure_at + make_interval(secs => v_sb.pickup_offset_s);
    v_leg := case when v_to then greatest(0, extract(epoch from v_t.planned_arrival_at - v_eta)::integer)
      else v_sb.pickup_offset_s end;
    begin
      -- As accept_ride_request does (§1.8 level 5, before the booking): the passenger's other pending requests for the same
      -- need are withdrawn and their drivers told; the passenger's open pin for it is matched below.
      for v_req in
        select r.id from public.ride_requests as r join public.trips as t on t.id = r.trip_id
        where r.passenger_id = v_sb.passenger_id and r.status = 'pending' and t.direction = v_t.direction
          and (t.departure_at at time zone 'Asia/Beirut')::date = v_date
        order by r.id for update of r
      loop
        update public.ride_requests as r set status = 'withdrawn', closed_reason = 'sibling_accepted', decided_at = p_now
        where r.id = v_req and r.status = 'pending' returning * into v_req_row;
        if found and v_req_row.driver_id is not null then
          select * into v_sib from public.trips as t where t.id = v_req_row.trip_id;
          perform private.emit('request.auto_withdrawn', v_req_row.driver_id,
            jsonb_build_object('request_id', v_req_row.id, 'trip_id', v_req_row.trip_id, 'campus_id', v_sib.campus_id,
              'direction', v_sib.direction), 'request.auto_withdrawn:' || v_req_row.id::text, p_now);
        end if;
      end loop;
      insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s, window_start_at,
        window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot, series_booking_id, free_cancel_until)
      values (p_trip, v_sb.passenger_id, v_t.driver_id, 'confirmed', v_sb.pickup_label, v_sb.pickup_offset_s, v_t.departure_at,
        v_t.window_end_at, p_now, v_t.edit_seq, v_leg, private.rules_snapshot(), v_sb.id,
        -- A seat added to an occurrence that was already open (the catch-up), or made inside the late-cancel window, is free to
        -- cancel until the departure: the passenger had no chance to refuse it, and a late cancel would count against them.
        case when p_catch_up or p_now > v_t.departure_at - make_interval(hours => (private.setting('cancel.passenger_late_before') #>> '{}')::integer)
          then v_t.departure_at end)
      returning id into v_booking;
      -- The stop goes where its time puts it among the other pickups or drop-offs; the stops from there up, the campus stop
      -- last, move up one (from the highest, as the seq key holds 0-5).
      select 1 + coalesce(max(s.seq), 0) into v_seq from public.trip_stops as s
      where s.trip_id = p_trip and s.status <> 'removed' and s.kind in ('pickup', 'dropoff') and s.planned_eta_at <= v_eta;
      for v_stop in
        select s.id from public.trip_stops as s where s.trip_id = p_trip and s.status <> 'removed' and s.seq >= v_seq
        order by s.seq desc
      loop
        update public.trip_stops as s set seq = s.seq + 1 where s.id = v_stop;
      end loop;
      insert into public.trip_stops (trip_id, seq, kind, owner_id, booking_id, point, label, planned_eta_at, promised_at)
      values (p_trip, v_seq, case when v_to then 'pickup' else 'dropoff' end::public.stop_kind, v_sb.passenger_id, v_booking,
        v_sb.pickup_point, v_sb.pickup_label, v_eta, case when v_to then v_eta end)
      returning id into v_stop;
    exception when exclusion_violation or unique_violation then
      continue; -- a concurrent seat of the passenger (bookings_no_overlap, bookings_live_key): the week is skipped
    end;
    update public.passenger_requests as p set status = 'matched', matched_booking_id = v_booking
    where p.passenger_id = v_sb.passenger_id and p.status = 'open' and p.direction = v_t.direction and p.local_date = v_date;
    update public.bookings as b set pickup_stop_id = v_stop where b.id = v_booking;
    update public.trips as t set seats_booked = t.seats_booked + 1, route_version = t.route_version + 1,
      route_status = case when t.route_status = 'ready' then 'stale'::public.route_status else t.route_status end
    where t.id = p_trip;
    perform private.emit('booking.renewed', v_sb.passenger_id,
      jsonb_build_object('trip_id', p_trip, 'booking_id', v_booking, 'campus_id', v_t.campus_id, 'direction', v_t.direction),
      'booking.renewed:' || v_booking::text, p_now);
    v_n := v_n + 1;
  end loop;
  if v_n > 0 then
    select * into v_t from public.trips as t where t.id = p_trip;
    perform private.broadcast('trip:' || p_trip::text, 'trip.updated',
      jsonb_build_object('trip_id', p_trip, 'edit_seq', v_t.edit_seq, 'route_version', v_t.route_version));
  end if;
  return v_n;
end;
$$;
revoke all on function private.renew_series_bookings(uuid, timestamptz, boolean) from public, anon, authenticated, service_role;
comment on function private.renew_series_bookings(uuid, timestamptz, boolean) is
  'B37, 03 §3.6, DL-8: the standing seats of the trip''s series on its weekday get their booking and stop; the series row, the trip row and the user locks are the caller''s.';

create or replace function private.materialise_series(p_series_id uuid, p_now timestamptz) returns uuid[]
language plpgsql set search_path = ''
as $$
declare
  v_series public.trip_series;
  v_lead interval;
  v_horizon timestamptz;
  v_from date;
  v_to date;
  v_day date;
  v_dep timestamptz;
  v_latest timestamptz;
  v_planned timestamptz;
  v_window_end timestamptz;
  v_trip uuid;
  v_made uuid[] := '{}';
  v_kind public.series_exception_kind;
  v_uid uuid;
  v_catch uuid[] := '{}';
begin
  select * into v_series from public.trip_series as s where s.id = p_series_id for no key update;
  if not found or v_series.status <> 'active' then
    return v_made;
  end if;
  if not private.is_active_member(v_series.driver_id)
    or not exists (select 1 from public.attestations as a
      where a.user_id = v_series.driver_id and a.kind = 'driver_licence_insurance' and a.withdrawn_at is null
        and (a.valid_until is null or a.valid_until > p_now))
    or not exists (select 1 from public.campuses as c where c.id = v_series.campus_id and c.active)
    -- Review round 1 (B29 rebuild): publish_trip's live-location consent (B28, the student's "Keep 8 Oct
    -- rule"), asked again at each run, so a withdrawal or a newer notice stops new occurrences.
    or not private.has_consent(v_series.driver_id, 'live_location', private.consent_version('live_location')) then
    return v_made;
  end if;
  v_lead := make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer);
  -- B37, 03 §1.8 (review round 1): the series row is held; then the trips the catch-up below may book onto (level 3, ascending), and
  -- only then the user locks (level 4): cancel_booking, remove_passenger, cancel_trip and the driver's edits take their trip first.
  if exists (select 1 from public.series_bookings as sb where sb.series_id = v_series.id and sb.status = 'active') then
    v_catch := array(select t.id from public.trips as t
      where t.series_id = v_series.id and t.status = 'scheduled' and not t.detached and t.departure_at > p_now + v_lead
      order by t.id for update of t);
  end if;
  -- publish_trip's lock: the overlap read and the insert see the driver's trips whole. With the standing passengers' locks the
  -- renewal needs, in one ascending pass, since accept_ride_request takes its two in ascending order and the driver's alone
  -- first would deadlock with it. The passengers cannot change under the series row. (The hourly job takes the locks of every
  -- series it runs in one pass first, below its own change: 20261223350000's job_materialise_series.)
  for v_uid in
    select u.id from (select v_series.driver_id as id
      union select sb.passenger_id from public.series_bookings as sb
        where sb.series_id = v_series.id and sb.status = 'active' and sb.passenger_id is not null) as u
    order by u.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  end loop;
  -- §1.8 level 5, review round 2: the standing passengers' pending requests, ascending, before any renewal withdraws one (a
  -- driver's cancel_trip locks a trip's pending requests ascending without the requesters' user locks).
  perform 1 from public.ride_requests as r
  where r.status = 'pending' and r.passenger_id in (select sb.passenger_id from public.series_bookings as sb
    where sb.series_id = v_series.id and sb.status = 'active')
  order by r.id for update of r;
  v_horizon := private.publish_horizon_end(p_now);
  v_from := greatest(v_series.starts_on, (p_now at time zone v_series.tz)::date);
  v_to := least(coalesce(v_series.ends_on, 'infinity'::date), (v_horizon at time zone v_series.tz)::date);
  for v_day in select v_from + n from generate_series(0, v_to - v_from) as n loop
    continue when not (extract(isodow from v_day)::smallint = any (v_series.weekdays));
    v_dep := (v_day + v_series.local_departure_time) at time zone v_series.tz; -- DST-safe (03 §1.5)
    continue when v_dep <= p_now + v_lead or v_dep > v_horizon;
    continue when exists (select 1 from public.trip_series_exceptions as x
      where x.series_id = v_series.id and x.local_date = v_day and x.kind = 'skip');
    continue when exists (select 1 from public.trips as t where t.series_id = v_series.id and t.occurrence_date = v_day);
    v_latest := (v_day + v_series.local_latest_arrival_time) at time zone v_series.tz;
    v_planned := v_dep + make_interval(secs => v_series.route_duration_s);
    v_window_end := coalesce(v_latest, v_planned, v_dep + interval '2 hours') + interval '30 minutes';
    v_kind := null;
    v_trip := null;
    if v_series.skip_holidays and private.is_holiday(v_day, v_series.campus_id)
      and not exists (select 1 from public.trip_series_exceptions as x
        where x.series_id = v_series.id and x.local_date = v_day and x.kind = 'holiday_override') then
      v_kind := 'holiday_skip';
    -- B33's helper over the occurrence's whole window (the range trips_no_overlap holds, 02 §6.3.3): the driver's
    -- live trips and the driver's own live seats as a passenger (DL-18, any campus).
    elsif private.user_has_overlap(v_series.driver_id, v_dep, v_window_end) then
      v_kind := 'conflict_skip';
    else
      begin
        insert into public.trips (series_id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
          departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_version, notes)
        values (v_series.id, v_day, v_series.driver_id, v_series.campus_id, v_series.direction, v_series.home_pin,
          v_series.home_label, v_dep, v_latest, v_planned, v_window_end,
          v_series.seats_total, 1, v_series.notes)
        on conflict (series_id, occurrence_date) where series_id is not null do nothing
        returning id into v_trip;
      exception when exclusion_violation then
        v_kind := 'conflict_skip'; -- trips_no_overlap (02 §6.3.3), the backstop against a concurrent publish
      end;
    end if;
    if v_kind is not null then
      insert into public.trip_series_exceptions (series_id, local_date, kind)
      values (v_series.id, v_day, v_kind)
      on conflict on constraint trip_series_exceptions_key do nothing
      returning id into v_trip;
      if v_trip is not null then
        perform private.emit(case v_kind when 'holiday_skip' then 'series.holiday_skipped'
            else 'series.conflict_skipped' end, v_series.driver_id,
          jsonb_build_object('series_id', v_series.id, 'local_date', v_day),
          concat_ws(':', 'series.' || v_kind, v_series.id, v_day));
      end if;
      continue;
    end if;
    continue when v_trip is null; -- made by a concurrent run: idempotent
    perform private.copy_series_route(v_series.id, v_trip);
    perform private.renew_series_bookings(v_trip, p_now); -- 03 §3.6, DL-8: in this transaction, before anyone else sees the trip
    perform private.emit('trip.materialised', v_series.driver_id,
      jsonb_build_object('trip_id', v_trip, 'series_id', v_series.id, 'local_date', v_day),
      'trip.materialised:' || v_trip);
    v_made := v_made || v_trip;
  end loop;
  -- B37, SB-1, SB-3: the occurrences made earlier that a standing seat has no booking on yet (a seat made by an accept, or
  -- brought back by a resume); their trips were locked above, ascending.
  foreach v_trip in array v_catch loop
    perform private.renew_series_bookings(v_trip, p_now, true);
  end loop;
  if cardinality(v_made) > 0 then
    update public.trip_series as s
    set materialised_through = greatest(s.materialised_through,
      (select max(t.occurrence_date) from public.trips as t where t.id = any (v_made)))
    where s.id = v_series.id;
  end if;
  return v_made;
end;
$$;
revoke all on function private.materialise_series(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.materialise_series(uuid, timestamptz) is
  '03 §3.2, §3.6: one series'' dates inside the horizon, each with its route, its standing seats renewed (B37) in the same transaction; then the earlier occurrences a standing seat has no booking on.';

-- 03 §1.8 (review round 1): the job runs every due series in one transaction, so the locks must be taken for all of them in the
-- level order and, within a level, ascending: the due series (skip locked, as before), then the trips a catch-up may book onto,
-- then the user locks of every driver and standing passenger of those series, ascending. Per series, as the function above takes
-- them, the locks would ascend only inside one series, and a second series' lower-id passenger waited for after a higher-id one
-- deadlocked with an accept of that pair. The end-date step is 20261223320000's.
create or replace function private.job_materialise_series(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_made integer := 0;
  v_errors text[] := '{}';
  v_series public.trip_series;
  v_due uuid;
  v_ids uuid[];
  v_uid uuid;
  v_lead interval;
begin
  insert into private.job_runs (job, started_at) values ('materialise-series', pg_catalog.clock_timestamp())
  returning id into v_run;

  -- SE-4: ends_on has passed (03 §3.2); the standing bookings end with it (the trigger on trip_series.status, B37).
  for v_due in
    select s.id from public.trip_series as s
    where s.status in ('active', 'paused') and s.ends_on < (p_now at time zone s.tz)::date
    order by s.id for no key update skip locked
  loop
    update public.trip_series as s set status = 'ended', paused_until = null, ended_at = p_now where s.id = v_due;
  end loop;

  v_lead := make_interval(mins => (private.setting('trip.publish_min_lead') #>> '{}')::integer);
  -- Review round 1 (Opus): the drivers' advisory locks are taken in ascending driver id (03 §1.8), as accept_ride_request takes
  -- its two, so the job and an accept never wait on each other in a cycle.
  v_ids := array(
    select s.id from public.trip_series as s
    where s.status = 'active'
       or (s.status = 'paused' and s.paused_until is not null and s.paused_until <= (p_now at time zone s.tz)::date)
    order by s.driver_id, s.id
    for no key update skip locked);
  perform 1 from public.trips as t
  where t.series_id = any (v_ids)
    and t.series_id in (select sb.series_id from public.series_bookings as sb where sb.status in ('active', 'paused'))
    and t.status = 'scheduled' and not t.detached and t.departure_at > p_now + v_lead
  order by t.id for update of t;
  for v_uid in
    select u.id from (
      select s.driver_id as id from public.trip_series as s where s.id = any (v_ids)
      union select sb.passenger_id from public.series_bookings as sb
        where sb.series_id = any (v_ids) and sb.status in ('active', 'paused') and sb.passenger_id is not null) as u
    order by u.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_uid));
  end loop;
  -- Level 5: the pending requests of those standing passengers, ascending over all the series (review round 2).
  perform 1 from public.ride_requests as r
  where r.status = 'pending' and r.passenger_id in (select sb.passenger_id from public.series_bookings as sb
    where sb.series_id = any (v_ids) and sb.status in ('active', 'paused'))
  order by r.id for update of r;

  for v_series in
    select * from public.trip_series as s where s.id = any (v_ids) order by s.driver_id, s.id
  loop
    begin
      if v_series.status = 'paused' then
        update public.trip_series as s set status = 'active', paused_until = null where s.id = v_series.id; -- SE-3
      end if;
      v_made := v_made + cardinality(private.materialise_series(v_series.id, p_now));
    exception when others then
      v_errors := v_errors || (v_series.id::text || ': ' || sqlstate);
    end;
  end loop;

  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_made,
    error = nullif(array_to_string(v_errors, '; '), '')
  where r.id = v_run;
  return v_made;
end;
$$;
revoke all on function private.job_materialise_series(timestamptz) from public, anon, authenticated, service_role;
comment on function private.job_materialise_series(timestamptz) is
  '03 §3.2, §6: the hourly job. SE-4 first (each due series ended on its own, ascending); then the due series, the trips a standing seat may be booked onto and every user lock of those series are taken in the level order, ascending, before each series runs materialise_series in its own block.';
