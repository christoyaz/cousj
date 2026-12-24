-- B40, 03 DL-17 and §1.8: the cancellations of one suspension, ban or deletion request give each recipient one push,
-- and a suspension stops whole when a seat appeared while it waited for its locks. Grants are unchanged.
-- replaces: private.sanction_notify 20261219230000
-- replaces: private.suspend_effects 20261225335500
-- replaces: private.deletion_effects 20261225303000
-- replaces: private.deletion_cancel_trip 20261222410000
create or replace function private.sanction_notify(p_event text, p_to uuid, p_ctx jsonb, p_key text) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_claims constant text := current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  -- DL-17: the cancellations of one call (one transaction) give each recipient one push; each keeps its inbox row.
  perform private.emit(p_event, p_to, p_ctx, p_key, p_push_key => case
    when p_event in ('booking.cancelled_by_system', 'request.cancelled', 'series_booking.ended')
    then 'sanction:' || pg_catalog.pg_current_xact_id()::text || ':' || p_to::text end);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
end;
$$;

create or replace function private.suspend_effects(p_uid uuid, p_until timestamptz, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_seat record;
  v_locked uuid[];
begin
  -- 03 §1.8: the member's series (2) first, as materialise_series takes it, then the trips (3) in ascending id before the
  -- member's own lock (4) and what hangs below it.
  -- NO KEY UPDATE on the series: it still shuts out materialise_series, and a driver's cancel that holds the trip can
  -- still take the foreign key's KEY SHARE on the series.
  -- B37 (03 §1.8 level 2): and every series where the member holds a live standing seat, in the same ascending pass.
  perform 1 from public.trip_series as s
  where (s.driver_id = p_uid and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
  v_locked := array(select private.sanction_trips(p_uid, p_until)
    union select s.trip_id from private.sanction_seats(p_uid, p_until) as s);
  perform 1 from public.trips as t where t.id = any (v_locked) order by t.id for update;
  -- Level 4 in one pass, in ascending id (03 §1.8): the member and everyone booked on a trip this will cancel. Taking
  -- the member's lock first and a passenger's inside moderation_cancel_trip could deadlock with a driver's cancel.
  for v_id in
    select p_uid
    union
    select b.passenger_id from public.bookings as b
    where b.trip_id in (select private.sanction_trips(p_uid, p_until)) and b.status in ('confirmed', 'boarded')
      and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_id));
  end loop;
  -- A seat or a trip that appeared while a lock was awaited is on a trip not locked above, and a trip lock taken now
  -- would come after the user locks (03 §1.8): the whole call stops and is tried again, as deletion_effects does.
  if exists (select 1 from (select private.sanction_trips(p_uid, p_until) as x
      union select s.trip_id from private.sanction_seats(p_uid, p_until) as s) as n where not (n.x = any (v_locked))) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'seat_appeared')::text, hint = 'errors.invalid_state';
  end if;
  for v_id in select private.sanction_trips(p_uid, p_until) order by 1 loop
    perform private.moderation_cancel_trip(v_id, p_now);
  end loop;
  for v_id in
    select s.booking_id from private.sanction_seats(p_uid, p_until) as s order by s.booking_id
  loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_system', null::public.cancel_reason, null, false, p_now);
    perform private.sanction_notify('booking.cancelled_by_system', t.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'departure_at', t.departure_at), 'booking.cancelled_by_system:' || v_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
  end loop;
  for v_id in
    select r.id from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r
  loop
    perform private.cancel_request(v_id, 'party_inactive', p_now);
  end loop;
  update public.passenger_requests as p set status = 'cancelled' where p.passenger_id = p_uid and p.status = 'open';
  -- B37 (SB-4): a ban ends the member's own standing seats as a passenger, the driver told as for any ended seat; a suspension
  -- changes none (see the header). The series of the seats are held above. A seat already ended keeps its first ending.
  if p_until = 'infinity' then
    for v_seat in
      select sb.id, sb.driver_id from public.series_bookings as sb
      where sb.passenger_id = p_uid and sb.status in ('active', 'paused') order by sb.id for no key update of sb
    loop
      perform private.end_standing_seat(v_seat.id, 'ended_by_passenger', p_now, false);
      -- Sent as the other sanction notices are (private.sanction_notify clears the caller's claims for the call): through
      -- private.emit directly, a driver who had blocked the moderator, or the moderator as the driver, would get no notice.
      perform private.sanction_notify('series_booking.ended', v_seat.driver_id,
        jsonb_build_object('series_booking_id', sb.id, 'series_id', sb.series_id, 'campus_id', s.campus_id, 'direction', s.direction),
        'series_booking.ended:' || sb.id::text)
      from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id
      where sb.id = v_seat.id and v_seat.driver_id is not null;
    end loop;
  end if;
  -- Series: active ones pause until the day after the end (Beirut); one already paused keeps its date (the driver's own pause
  -- is never ended early by a lift, and materialise_series makes nothing for a member who is not active).
  if p_until = 'infinity' then
    -- A ban has no end (03 §3.17): the series end for good (SE-4), their future trips were cancelled above.
    -- Their standing seats end here, before the series, so that the notice shares the ban's one push (DL-17); the
    -- series trigger (private.trip_series_standing_seats) then finds none left. The series rows are held above.
    for v_id in
      select sb.id from public.series_bookings as sb
      where sb.series_id in (select s.id from public.trip_series as s where s.driver_id = p_uid and s.status in ('active', 'paused'))
        and sb.status in ('active', 'paused')
      order by sb.id for no key update of sb
    loop
      perform private.end_standing_seat(v_id, 'series_ended', p_now, false);
      perform private.sanction_notify('series_booking.ended', sb.passenger_id,
        jsonb_build_object('series_booking_id', sb.id, 'series_id', sb.series_id, 'campus_id', s.campus_id,
          'direction', s.direction), 'series_booking.ended:' || sb.id::text)
      from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id
      where sb.id = v_id and sb.passenger_id is not null;
    end loop;
    update public.trip_series as s set status = 'ended', ended_at = p_now, paused_until = null
    where s.driver_id = p_uid and s.status in ('active', 'paused');
  else
    update public.trip_series as s set status = 'paused',
      paused_until = ((p_until at time zone 'Asia/Beirut')::date + 1)
    where s.driver_id = p_uid and s.status = 'active';
  end if;
  -- A trip that goes on (in progress, or arrived) loses its live sharing; a cancelled one ended with its cancel.
  for v_id in
    select s.trip_id from public.live_sessions as s join public.trips as t on t.id = s.trip_id
    where t.driver_id = p_uid and s.ended_at is null and t.status <> 'cancelled' order by s.trip_id
  loop
    perform private.end_live_sessions(v_id, 'switched_off', p_now);
  end loop;
  -- A passenger's live seat on a trip that goes on (confirmed or boarded) would keep watching: that trip's session ends
  -- with roster_changed (the same reason as a seat that leaves the roster; live_end_reason has no sanction value).
  for v_id in
    select distinct s.trip_id from public.live_sessions as s join public.bookings as b on b.trip_id = s.trip_id
    where b.passenger_id = p_uid and b.status in ('confirmed', 'boarded') and s.ended_at is null order by s.trip_id
  loop
    perform private.end_live_sessions(v_id, 'roster_changed', p_now);
  end loop;
  if p_until = 'infinity' then
    -- 02 §6.7.3: banned outranks every suspension; recompute_account_status leaves a banned account alone.
    update public.profile_private as pp set account_status = 'banned', suspended_until = null, status_changed_at = p_now
    where pp.user_id = p_uid and pp.account_status in ('active', 'suspended');
    perform private.broadcast('user:' || p_uid::text, 'account.changed', jsonb_build_object('status', 'banned'));
  else
    perform private.recompute_account_status(p_uid, p_now);
  end if;
end;
$$;

create or replace function private.deletion_effects(p_uid uuid, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
  v_trips integer := 0;
  v_seats integer := 0;
  v_requests integer := 0;
  v_n integer;
  v_locked uuid[];
  v_sb public.series_bookings;
  v_ended uuid[] := '{}';
begin
  -- B37 (§1.8 level 2): the member's own live series and every series where the member holds a live standing seat, in one ascending
  -- pass, before any trip or user lock (the series' pause, resume and end take its seats and then a user lock).
  perform 1 from public.trip_series as s
  where (s.driver_id = p_uid and s.status in ('active', 'paused'))
    or s.id in (select sb.series_id from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status in ('active', 'paused'))
  order by s.id for no key update of s;
  v_locked := array(select x from (select private.sanction_trips(p_uid, 'infinity') as x
    union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) as y order by x);
  perform 1 from public.trips as t where t.id = any (v_locked) order by t.id for update;
  -- 03 §1.8 level 4: every user lock the cancellations will need (the member's, and each passenger's of a trip to cancel) is
  -- taken here, in one ascending pass, before anything is cancelled: a driver's interrupt_trip locks its passengers in ascending
  -- order, so the member's own lock taken first (and a lower-id passenger's later, in deletion_cancel_trip) could deadlock with it.
  for v_id in
    select u.id from (
      select p_uid as id
      union
      select b.passenger_id from public.bookings as b
      where b.trip_id in (select x from private.sanction_trips(p_uid, 'infinity') as x
          where x not in (select r from private.running_trips(p_uid) as r))
        and b.status in ('confirmed', 'boarded') and b.passenger_id is not null) as u order by u.id
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_id));
  end loop;
  -- A seat or a trip that appeared while a user lock was awaited (an accept that held the member's lock committed first) is on a
  -- trip not locked above, and a trip lock taken now would come after the user locks (03 §1.8 puts trips first): it could deadlock
  -- with a driver's cancel of that trip, which holds the trip and wants the member's lock. The whole call is rolled back (a refusal, invalid_state
  -- with the reason seat_appeared) and tried again instead (the job runs hourly; a request is retried by the app): nothing is left half done.
  if exists (select 1 from (select private.sanction_trips(p_uid, 'infinity') as x
        union select s.trip_id from private.sanction_seats(p_uid, 'infinity') as s) as n where not (n.x = any (v_locked))) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('reason', 'seat_appeared')::text, hint = 'errors.invalid_state';
  end if;
  for v_id in select x from private.sanction_trips(p_uid, 'infinity') as x
    where x not in (select r from private.running_trips(p_uid) as r) order by 1 loop
    perform private.deletion_cancel_trip(v_id, p_now);
    v_trips := v_trips + 1;
  end loop;
  -- B37 (03 §3.18, SB-4; §1.8 level 6, before the bookings; the result keeps its three counts, which the audit catalogue's
  -- account.deletion_requested lists): the member's standing seats end with it, and so do those on the
  -- series of a deleted driver, which end below. The other side is told. A deleted passenger's seat rows go with the profile
  -- (a trigger on profiles), so a block they made leaves no pickup behind for the one they blocked.
  -- The member's own series are locked above; a seat of theirs on another driver's series is locked here without that series
  -- (trips, user locks, then the seat: a subset of the §1.8 chain, which no path takes the other way round). The member's pending
  -- requests first (§1.8 level 5): a driver's deletion takes a passenger's request in deletion_cancel_trip and then its standing
  -- seat, so taking them the other way round here would deadlock with it.
  perform 1 from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r;
  for v_id in
    select sb.id from public.series_bookings as sb
    where sb.status in ('active', 'paused')
      and (sb.passenger_id = p_uid or sb.series_id in (select s.id from public.trip_series as s where s.driver_id = p_uid))
    order by sb.id for update of sb
  loop
    select * into v_sb from public.series_bookings as sb where sb.id = v_id;
    -- The reason says nothing about the account (03 §3.18): the passenger's own choice, or the series' end for the driver's.
    perform private.end_standing_seat(v_id, case when v_sb.passenger_id = p_uid then 'ended_by_passenger' else 'series_ended' end,
      p_now, false);
    v_ended := v_ended || v_sb.id;
  end loop;
  for v_id in select s.booking_id from private.sanction_seats(p_uid, 'infinity') as s order by s.booking_id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
    perform private.emit('booking.cancelled_by_passenger', b.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'late', false), 'booking.cancelled_by_passenger:' || v_id::text,
      p_push_key => 'deletion:' || pg_catalog.pg_current_xact_id()::text || ':' || p_uid::text || ':' || b.driver_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id and b.driver_id is not null;
    perform private.broadcast('trip:' || t.id::text, 'trip.updated', jsonb_build_object('trip_id', t.id,
      'edit_seq', t.edit_seq, 'route_version', t.route_version))
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
    v_seats := v_seats + 1;
  end loop;
  -- The standing seats' notices, after the bookings' so that the one push a recipient gets is the more urgent one (DL-17).
  perform private.emit('series_booking.ended', y.other,
    jsonb_build_object('series_booking_id', y.id, 'series_id', y.series_id, 'campus_id', y.campus_id,
      'direction', y.direction), 'series_booking.ended:' || y.id::text,
    p_push_key => 'deletion:' || pg_catalog.pg_current_xact_id()::text || ':' || p_uid::text || ':' || y.other::text)
  from (select sb.id, sb.series_id, s.campus_id, s.direction,
      case when sb.passenger_id = p_uid then sb.driver_id else sb.passenger_id end as other
    from public.series_bookings as sb join public.trip_series as s on s.id = sb.series_id
    where sb.id = any (v_ended) order by sb.id) as y
  where y.other is not null;
  for v_id in
    select r.id from public.ride_requests as r where r.passenger_id = p_uid and r.status = 'pending' order by r.id for update of r
  loop
    perform private.cancel_request(v_id, 'party_inactive', p_now);
    v_requests := v_requests + 1;
  end loop;
  update public.passenger_requests as p set status = 'cancelled' where p.passenger_id = p_uid and p.status = 'open';
  get diagnostics v_n = row_count;
  v_requests := v_requests + v_n;
  update public.trip_series as s set status = 'ended', ended_at = p_now, paused_until = null
  where s.driver_id = p_uid and s.status in ('active', 'paused');
  return jsonb_build_object('trips_cancelled', v_trips, 'seats_cancelled', v_seats, 'requests_cancelled', v_requests);
end;
$$;

create or replace function private.deletion_cancel_trip(p_trip_id uuid, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_trip public.trips;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_told uuid[] := '{}';
begin
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if not found or v_trip.status not in ('scheduled', 'boarding') then
    return;
  end if;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = p_trip_id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') order by b.id for update;
  update public.trips as t set status = 'cancelled', cancelled_at = p_now, cancelled_by = 'member',
    cancel_reason_code = 'other', late_cancel = false where t.id = p_trip_id;
  v_ctx := jsonb_build_object('trip_id', p_trip_id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
    'late', false);
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = p_trip_id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    perform private.end_booking(v_id, 'cancelled_by_driver', 'trip_cancelled', null, false, p_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || p_trip_id::text || ':' || v_who::text,
        p_push_key => 'deletion:' || pg_catalog.pg_current_xact_id()::text || ':' || v_trip.driver_id::text || ':'
          || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r where r.trip_id = p_trip_id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', p_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || p_trip_id::text || ':' || v_who::text,
        p_push_key => 'deletion:' || pg_catalog.pg_current_xact_id()::text || ':' || v_trip.driver_id::text || ':'
          || v_who::text);
      v_told := v_told || v_who;
    end if;
  end loop;
  perform private.broadcast('trip:' || p_trip_id::text, 'trip.updated', jsonb_build_object('trip_id', p_trip_id,
    'edit_seq', v_trip.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = p_trip_id)));
end;
$$;
