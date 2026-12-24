-- replaces: private.suspend_effects 20261224111000
-- B37 part 8h (design 03 §3.6 SB-2, SB-4, §3.17, §1.8): a member's own standing weekly seats (as the passenger) follow the member's
-- sanction. A ban ends them (SB-4, the reason ended_by_passenger: the driver reads the reason, and it must not say why the seat
-- ended; the passenger is not told, a sanction already tells them), a suspension pauses them (SB-2; the way back is the renewal's,
-- part 8e, as the series' own resume brings back only seats of active members). The member's series (as driver) were already
-- handled: a ban ends them and their seats with them, a suspension pauses them and their seats with them (the trigger of part 3a).
-- Lock order (03 §1.8): the series where the member holds a live seat are locked FOR NO KEY UPDATE with the member's own, in one
-- ascending pass, before any trip or user lock (the seats are then locked, ascending, as the series' own hooks do).
-- private.suspend_effects is 20261224111000's text (checked 25 Dec: no later migration re-creates it) with the changes marked B37.
-- Whoever lands after another migration re-creating it rebuilds from the first one's text.

create or replace function private.suspend_effects(p_uid uuid, p_until timestamptz, p_now timestamptz) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_id uuid;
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
  perform 1 from public.trips as t where t.id in (select private.sanction_trips(p_uid, p_until)
    union select s.trip_id from private.sanction_seats(p_uid, p_until) as s) order by t.id for update;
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
  -- B37 (SB-2, SB-4): the member's own standing seats as a passenger: a ban ends them, a suspension pauses them (no renewals; the
  -- renewal brings them back, part 8e). The series of the seats are held above. A seat already ended keeps its first ending.
  if p_until = 'infinity' then
    for v_id in
      select sb.id from public.series_bookings as sb
      where sb.passenger_id = p_uid and sb.status in ('active', 'paused') order by sb.id for no key update of sb
    loop
      perform private.end_standing_seat(v_id, 'ended_by_passenger', p_now, false);
    end loop;
  else
    perform 1 from public.series_bookings as sb where sb.passenger_id = p_uid and sb.status = 'active' order by sb.id for no key update of sb;
    update public.series_bookings as sb set status = 'paused' where sb.passenger_id = p_uid and sb.status = 'active';
  end if;
  -- Series: active ones pause until the day after the end (Beirut); one already paused keeps its date (the driver's own pause
  -- is never ended early by a lift, and materialise_series makes nothing for a member who is not active).
  if p_until = 'infinity' then
    -- A ban has no end (03 §3.17): the series end for good (SE-4), their future trips were cancelled above.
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
revoke all on function private.suspend_effects(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;
