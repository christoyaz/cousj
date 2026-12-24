-- B37 part 1b (design 03 §3.18, SB-4): a member's deletion ends their standing weekly seats, and those on a deleted driver's
-- series, before the profile is deleted (a live seat needs its passenger, so the delete's set null would fail the table's
-- check). private.deletion_effects is account deletion's own (20261223480000, with the series, trip and user locks), copied
-- whole with one block added, between the trips it cancels and the seats it cancels; its result keeps its three counts.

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
  v_other uuid;
begin
  perform 1 from public.trip_series as s where s.driver_id = p_uid and s.status in ('active', 'paused') order by s.id for no key update;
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
    v_other := case when v_sb.passenger_id = p_uid then v_sb.driver_id else v_sb.passenger_id end;
    perform private.tell_seat_ended(v_sb.id, v_other);
  end loop;
  for v_id in select s.booking_id from private.sanction_seats(p_uid, 'infinity') as s order by s.booking_id loop
    perform 1 from public.bookings as b where b.id = v_id for update;
    perform private.end_booking(v_id, 'cancelled_by_passenger', 'member_choice', null, false, p_now);
    perform private.emit('booking.cancelled_by_passenger', b.driver_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', t.id, 'campus_id', t.campus_id, 'direction', t.direction,
        'late', false), 'booking.cancelled_by_passenger:' || v_id::text)
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id and b.driver_id is not null;
    perform private.broadcast('trip:' || t.id::text, 'trip.updated', jsonb_build_object('trip_id', t.id,
      'edit_seq', t.edit_seq, 'route_version', t.route_version))
    from public.bookings as b join public.trips as t on t.id = b.trip_id where b.id = v_id;
    v_seats := v_seats + 1;
  end loop;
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
revoke all on function private.deletion_effects(uuid, timestamptz) from public, anon, authenticated, service_role;
comment on function private.deletion_effects(uuid, timestamptz) is
  'B43, 03 §3.18: ends what a scheduled deletion ends at once (trips and seats not yet started, requests, pins, series), taking the series locks FOR NO KEY UPDATE, the trips, then the user locks in one ascending pass (03 §1.8); a trip or seat that appeared meanwhile stops the call with invalid_state, reason seat_appeared (retry).';

