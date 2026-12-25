-- replaces: private.push_catalogue 20261217090000
-- replaces: private.renew_series_bookings 20261225343000
-- B37 part 8e-2 (design 03 §3.6 renewal step 2, §3.20; the coordinator's decision of 25 Dec 2026, decisions log): a week that the
-- standing seat's renewal could not book is told in-app, once per seat and date (the dedupe key), in words that name no cause.
--  * booking.renewal_skipped to the passenger (the generic trip-update push, normal priority; the words never name why) and
--    series_booking.week_skipped to the driver (in-app; no name, no seat, no booking, and a dedupe key that is a hash of the seat
--    and date; ctx seat_open says whether "it is open to other passengers" may be shown: false when the car is full after every
--    standing seat has been tried, or the trip is not running at its time, the same for every cause).
--  * Told for: a suspended passenger, no free seat, an overlap or the same need, an occurrence the driver moved to another time that
--    day. Told to nobody for: a block either way (the seat is hidden by its policy and a notice would show it; it decides even when
--    something else is also true), a booking of the passenger on the trip in any status (a day they cancelled, a seat the driver
--    removed, the second run), a date the driver skipped and a holiday (no trip is made, so the renewal does not run), and an
--    occurrence the driver moved to another day (it keeps its date; its seats are those of that date).
--  * private.push_catalogue is the text of 20261217090000 (the newest) with the two rows added; private.renew_series_bookings is
--    20261225343000's with its early return for a moved occurrence and its skip line turned into the cause above; the new
--    private.notify_week_skipped sends the two notices with the caller's claims cleared, as the renewed notice does.
create or replace function private.push_catalogue(p_event text) returns jsonb
language sql immutable parallel safe set search_path = ''
as $$
  select case when c.key is null then null
    else jsonb_build_object('push', c.key is not null and c.key <> '', 'generic_key', nullif(c.key, ''),
      'priority', c.priority) end
  from (select p_event as event) as e
  left join (values
    ('request.created', 'push.request', 'high'),
    ('request.accepted', 'push.trip_update', 'high'), ('request.declined', 'push.trip_update', 'high'),
    ('request.expired', 'push.trip_update', 'high'), ('request.cancelled', 'push.trip_update', 'high'),
    ('request.withdrawn', '', 'normal'), ('request.auto_withdrawn', '', 'normal'),
    ('request.needs_funds', 'push.action_needed', 'high'),
    ('invite.created', 'push.invite', 'high'),
    ('invite.accepted', 'push.trip_update', 'normal'), ('invite.declined', 'push.trip_update', 'normal'),
    ('invite.expired', 'push.trip_update', 'normal'),
    ('trip.edited', 'push.trip_update', 'high'), ('trip.route_changed', 'push.trip_update', 'high'),
    ('trip.cancelled', 'push.trip_update', 'high'), ('trip.started', 'push.trip_update', 'high'),
    ('trip.materialised', '', 'normal'), ('series.holiday_skipped', '', 'normal'),
    ('series.conflict_skipped', '', 'normal'),
    ('trip.holiday_prompt', 'push.action_needed', 'normal'),
    ('booking.cancelled_by_passenger', 'push.trip_update', 'high'),
    ('booking.removed_by_driver', 'push.trip_update', 'high'),
    ('booking.cancelled_by_system', 'push.trip_update', 'high'),
    ('booking.renewed', '', 'normal'),
    ('booking.renewal_needs_funds', 'push.action_needed', 'high'),
    ('booking.renewal_skipped', 'push.trip_update', 'normal'), ('series_booking.week_skipped', '', 'normal'),
    ('series_booking.ended', 'push.trip_update', 'normal'),
    ('reminder.t60', 'push.reminder_60', 'high'), ('reminder.t15', 'push.reminder_15', 'high'),
    ('driver.at_pickup', 'push.trip_update', 'high'),
    ('noshow.marked', 'push.action_needed', 'high'), ('driver_no_show.reported', 'push.action_needed', 'high'),
    ('late_arrival.marked', 'push.action_needed', 'high'),
    ('arrival.recorded', 'push.trip_update', 'normal'),
    ('contest.opened', 'push.action_needed', 'high'), ('contest.resolved', 'push.trip_update', 'high'),
    ('message.new', 'push.message', 'normal'),
    ('rating.requested', 'push.rating', 'low'), ('rating.revealed', '', 'normal'),
    ('wallet.topup_completed', 'push.wallet', 'normal'), ('wallet.topup_failed', 'push.wallet', 'normal'),
    ('wallet.released', 'push.wallet', 'normal'), ('wallet.refunded', '', 'normal'),
    ('wallet.release_blocked', 'push.wallet', 'normal'), ('wallet.withdrawal_completed', 'push.wallet', 'normal'),
    ('wallet.withdrawal_failed', 'push.wallet', 'normal'), ('wallet.disabled', 'push.wallet', 'normal'),
    ('moderation.warned', 'push.account', 'high'), ('moderation.suspended', 'push.account', 'high'),
    ('moderation.banned', 'push.account', 'high'), ('moderation.lifted', 'push.account', 'high'),
    ('report.received', '', 'normal'), ('report.closed', '', 'normal'),
    ('export.ready', 'push.account', 'normal'), ('content.removed', 'push.account', 'normal'),
    ('trip.security_cancelled', 'push.trip_update', 'high'),
    ('live.started', '', 'normal'),
    ('vehicle.review_decided', 'push.account', 'normal'),
    ('wallet.hold_created', '', 'normal'),
    ('saved_search.match', 'push.trip_update', 'normal'),
    ('staff.report_new', 'push.staff', 'normal'), ('staff.report_escalated', 'push.staff', 'normal'),
    ('staff.contest_new', 'push.staff', 'normal'), ('staff.admin_granted', 'push.staff', 'normal'),
    ('staff.fuel_price_pending', 'push.staff', 'normal'), ('staff.release_blocked', 'push.staff', 'normal'),
    ('staff.wallet_invariants_red', 'push.staff', 'normal'), ('staff.core_invariants_red', 'push.staff', 'normal')
  ) as c (event, key, priority) on c.event = e.event
$$;

-- The two notices of a week the renewal could not book (the caller's claims are cleared for them, as for booking.renewed: an admin's
-- call can be the caller, and emit drops a notice to the caller or to a member who blocked the caller). Once per seat and date.
create function private.notify_week_skipped(p_seat uuid, p_trip uuid, p_open boolean, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_sb public.series_bookings;
  v_t public.trips;
  v_claims text;
  v_key text;
begin
  select * into v_sb from public.series_bookings as sb where sb.id = p_seat;
  select * into v_t from public.trips as t where t.id = p_trip;
  if v_sb.id is null or v_t.id is null or v_sb.passenger_id is null then
    return;
  end if;
  v_key := p_seat::text || ':' || v_t.occurrence_date::text;
  v_claims := current_setting('request.jwt.claims', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  perform private.emit('booking.renewal_skipped', v_sb.passenger_id,
    jsonb_build_object('trip_id', p_trip, 'series_booking_id', p_seat, 'campus_id', v_t.campus_id, 'direction', v_t.direction),
    'booking.renewal_skipped:' || v_key, p_now);
  perform private.emit('series_booking.week_skipped', v_t.driver_id,
    jsonb_build_object('trip_id', p_trip, 'campus_id', v_t.campus_id, 'direction', v_t.direction, 'seat_open', p_open),
    'series_booking.week_skipped:' || pg_catalog.md5(v_key), p_now);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
end;
$$;
revoke all on function private.notify_week_skipped(uuid, uuid, boolean, timestamptz) from public, anon, authenticated, service_role;
comment on function private.notify_week_skipped(uuid, uuid, boolean, timestamptz) is
  'B37 8e-2, 03 §3.6 step 2: the passenger and the driver are told once, in words that name no cause, that a standing seat''s week was not booked; the caller''s claims are cleared for the two notices.';

create or replace function private.renew_series_bookings(p_trip uuid, p_now timestamptz, p_catch_up boolean default false) returns integer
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
  v_claims text;
  v_moved boolean;
  v_why text;
  v_skipped uuid[] := '{}';
  v_seat uuid;
  v_open boolean;
begin
  select * into v_t from public.trips as t where t.id = p_trip;
  if not found or v_t.series_id is null or v_t.detached or v_t.status <> 'scheduled' or v_t.departure_at <= p_now then
    return 0;
  end if;
  select * into v_series from public.trip_series as s where s.id = v_t.series_id;
  -- Review round 1: only an occurrence as the series schedules it. A driver who moved the occurrence (another day or time)
  -- never booked the passenger onto the new time; nothing marks such a trip detached, so it is compared with the series.
  -- (8e-2: a time moved within the day is no longer a silent return: the seats of that weekday are told that their week was not
  -- booked. An occurrence moved to another day still returns, silent: its seats are those of the date it keeps, not of the day it
  -- was moved to.)
  if (v_t.departure_at at time zone v_series.tz)::date is distinct from v_t.occurrence_date then
    return 0;
  end if;
  v_moved := v_t.departure_at is distinct from (v_t.occurrence_date + v_series.local_departure_time) at time zone v_series.tz;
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
    -- Why the week is not booked, in the order that matters (8e-2, 03 §3.6 step 2): a booking of the passenger on the trip, whatever
    -- its status (a day they cancelled, a seat the driver removed, the second run), and a block either way (the seat is hidden by
    -- its policy; a notice would show the block, whatever else is also true) are told to nobody. Any other cause is told to both
    -- sides in words that name none: the driver's carries seat_open = false when the car is full or the trip is not running at that
    -- time, since "open to other passengers" is then untrue.
    v_why := case
      when exists (select 1 from public.bookings as b where b.trip_id = p_trip and b.passenger_id = v_sb.passenger_id) then 'booked'
      when private.is_blocked_between(v_t.driver_id, v_sb.passenger_id) then 'block'
      when v_moved then 'moved'
      when not private.is_active_member(v_sb.passenger_id) then 'inactive'
      when v_t.seats_booked >= v_t.seats_total or not exists (select 1 from public.trip_stops as s
        where s.trip_id = p_trip and s.kind = 'destination' and s.status <> 'removed' and s.seq < 5) then 'full'
      when private.user_has_overlap(v_sb.passenger_id, v_t.departure_at, v_t.window_end_at)
        or private.user_has_booking_same_need(v_sb.passenger_id, v_t.direction, v_date) then 'clash'
    end;
    if v_why is not null then
      if v_why not in ('booked', 'block') then
        v_skipped := v_skipped || v_sb.id; -- told after the loop, from the trip as it ends up
      end if;
      continue;
    end if;
    v_eta := v_t.departure_at + make_interval(secs => v_sb.pickup_offset_s);
    v_leg := case when v_to then greatest(0, extract(epoch from v_t.planned_arrival_at - v_eta)::integer)
      else v_sb.pickup_offset_s end;
    begin
      -- A pending request of the passenger for the same need is left alone (it fails at its accept with booking_conflict, which
      -- checks the same need): withdrawing it here would lock requests across trips in an order a driver's deletion or suspension,
      -- which cancel trip by trip, can cross (review round 3). The passenger's open pin for the need is matched below.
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
    -- The caller's claims are cleared for the notice (as private.sanction_notify does): an admin's save of the calendar can
    -- be the caller, and emit drops a notice to the caller or to a member who blocked the caller.
    v_claims := current_setting('request.jwt.claims', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    perform private.emit('booking.renewed', v_sb.passenger_id,
      jsonb_build_object('trip_id', p_trip, 'booking_id', v_booking, 'campus_id', v_t.campus_id, 'direction', v_t.direction),
      'booking.renewed:' || v_booking::text, p_now);
    perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    v_n := v_n + 1;
  end loop;
  select * into v_t from public.trips as t where t.id = p_trip;
  -- The driver's second sentence ("It's open to other passengers.") is true, whatever the cause, only when the car still has a
  -- free seat after every standing seat of the occurrence has been tried, and the trip runs at its time: so it is the same for
  -- every cause (a suspended passenger's week in a full car says no more than an overlap does).
  v_open := not v_moved and v_t.seats_booked < v_t.seats_total and exists (select 1 from public.trip_stops as s
    where s.trip_id = p_trip and s.kind = 'destination' and s.status <> 'removed' and s.seq < 5);
  foreach v_seat in array v_skipped loop
    perform private.notify_week_skipped(v_seat, p_trip, v_open, p_now);
  end loop;
  if v_n > 0 then
    perform private.broadcast('trip:' || p_trip::text, 'trip.updated',
      jsonb_build_object('trip_id', p_trip, 'edit_seq', v_t.edit_seq, 'route_version', v_t.route_version));
  end if;
  return v_n;
end;
$$;
revoke all on function private.renew_series_bookings(uuid, timestamptz, boolean) from public, anon, authenticated, service_role;
comment on function private.renew_series_bookings(uuid, timestamptz, boolean) is
  'B37, 03 §3.6, DL-8: the standing seats of the trip''s series on its weekday get their booking and stop; the series row, the trip row and the user locks are the caller''s.';
