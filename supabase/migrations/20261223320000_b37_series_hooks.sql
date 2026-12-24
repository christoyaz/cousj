-- B37 part 3a (design 03 §3.6 SB-2, SB-3, SB-4; §4.9; §1.8): the standing weekly seats follow their series and their pair.
--  * private.end_standing_seat: the one place a seat ends (reason, ended_at, the other side told or not).
--  * trip_series.status trigger: paused pauses the series' active standing seats (SB-2); active again resumes the paused
--    ones whose passenger is an active member with no block to the driver (SB-3); ended ends the live ones with the
--    reason series_ended and tells the passenger (SB-4). A trigger, because every path moves a series' status: the
--    driver's pause, resume and end, a suspension that pauses the driver's series, the end-date job, deletion.
--    The caller holds the series row (FOR NO KEY UPDATE) before the status moves, so these writers are serialised.
--  * public.block_user re-created from 20261216220000 with the pair's standing seats ended after its bookings, silently,
--    with the neutral reason party_inactive.
-- Not here: suspension and ban of a member (their own threads' functions; part 3 follows them once those land), the
-- renewal, the fill, retention, the export, end_series_booking, get_series_booking and the weekly scope of cancel.

create function private.end_standing_seat(p_id uuid, p_reason text, p_now timestamptz, p_tell boolean) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_sb public.series_bookings;
begin
  update public.series_bookings as sb set status = 'ended', ended_at = p_now, ended_reason = p_reason
  where sb.id = p_id and sb.status in ('active', 'paused')
  returning * into v_sb;
  if not found then
    return;
  end if;
  if p_tell and v_sb.passenger_id is not null then
    perform private.emit('series_booking.ended', v_sb.passenger_id,
      jsonb_build_object('series_booking_id', v_sb.id, 'series_id', v_sb.series_id, 'campus_id', s.campus_id,
        'direction', s.direction), 'series_booking.ended:' || v_sb.id::text)
    from public.trip_series as s where s.id = v_sb.series_id;
  end if;
end;
$$;
revoke all on function private.end_standing_seat(uuid, text, timestamptz, boolean) from public, anon, authenticated, service_role;
comment on function private.end_standing_seat(uuid, text, timestamptz, boolean) is
  'B37, 03 SB-4: ends one live standing seat (no-op when ended); p_tell tells the passenger series_booking.ended.';

create function private.trip_series_standing_seats() returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_who uuid;
begin
  -- The members of the series' live standing seats, the driver included, are locked first and ascending (§1.8 level 4):
  -- block_user takes the pair's user locks before it touches a seat, and a resume goes on to make trips (which take the
  -- driver's lock), so seats locked first would deadlock with it (review round 1). Then the seats, ascending.
  for v_who in
    select x from (select new.driver_id as x
      union select sb.passenger_id from public.series_bookings as sb
        where sb.series_id = new.id and sb.status in ('active', 'paused') and sb.passenger_id is not null) as m
    where x is not null order by x
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.series_bookings as sb
  where sb.series_id = new.id and sb.status in ('active', 'paused') order by sb.id for update of sb;
  if new.status = 'paused' then
    update public.series_bookings as sb set status = 'paused' where sb.series_id = new.id and sb.status = 'active';
  elsif new.status = 'active' and old.status = 'paused' then
    -- Only seats whose two members are active and not blocked come back (a suspended driver's series resumes, its seats wait).
    update public.series_bookings as sb set status = 'active'
    where sb.series_id = new.id and sb.status = 'paused' and sb.passenger_id is not null
      and private.is_active_member(sb.passenger_id) and private.is_active_member(sb.driver_id)
      and not private.is_blocked_between(sb.driver_id, sb.passenger_id);
  elsif new.status = 'ended' then
    for v_id in
      select sb.id from public.series_bookings as sb where sb.series_id = new.id and sb.status in ('active', 'paused')
      order by sb.id
    loop
      perform private.end_standing_seat(v_id, 'series_ended', coalesce(new.ended_at, now()), true);
    end loop;
  end if;
  return null;
end;
$$;
revoke all on function private.trip_series_standing_seats() from public, anon, authenticated, service_role;
create trigger trip_series_standing_seats after update of status on public.trip_series
  for each row when (old.status is distinct from new.status) execute function private.trip_series_standing_seats();

-- 03 §4.9, DL-9, B37: block_user is 20261216220000's, word for word but for the lines marked B37.
create or replace function public.block_user(p_user_id uuid, p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_seat uuid;
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_who uuid;
  v_id uuid;
  v_trip public.trips;
  v_req public.ride_requests;
  v_notification uuid;
  v_bookings integer := 0;
  v_requests integer := 0;
  v_trips uuid[] := '{}'::uuid[];
  v_none constant jsonb := jsonb_build_object('blocked', true, 'cancelled_bookings', 0, 'cancelled_requests', 0);
begin
  perform private.assert_active_member(v_uid);
  v_response := private.idem_begin(v_uid, 'block_user', p_client_request_id, jsonb_build_object('user_id', p_user_id));
  if v_response is not null then
    return v_response;
  end if;
  perform private.check_block_target(v_uid, p_user_id);
  if exists (select 1 from public.blocks as k where k.blocker_id = v_uid and k.blocked_id = p_user_id) then
    return private.idem_finish(v_uid, p_client_request_id, v_none);
  end if;
  perform private.rl_hit('block_user', v_uid::text, (private.setting('limits.blocks_per_day') #>> '{}')::integer,
    interval '1 day');

  -- 03 §1.8: the trips (level 3) of the shared bookings, ascending, collected without a lock first.
  perform 1 from public.trips as t
  where t.id in (select s.trip_id from private.block_shared_bookings(v_uid, p_user_id, v_now) as s)
  order by t.id for update;
  -- Both members (level 4), ascending: two crossing blocks of one pair wait for each other here.
  for v_who in select x from unnest(array[v_uid, p_user_id]) as x order by x loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  -- Under the caller's lock, a concurrent block of the same pair has committed or not started.
  if exists (select 1 from public.blocks as k where k.blocker_id = v_uid and k.blocked_id = p_user_id) then
    return private.idem_finish(v_uid, p_client_request_id, v_none);
  end if;
  -- The pending requests (level 5), the bookings (level 6), the threads (6½), each ascending.
  perform 1 from public.ride_requests as r
  where r.status = 'pending'
    and ((r.passenger_id = v_uid and r.driver_id = p_user_id) or (r.passenger_id = p_user_id and r.driver_id = v_uid))
  order by r.id for update;
  perform 1 from public.bookings as b
  where b.id in (select s.booking_id from private.block_shared_bookings(v_uid, p_user_id, v_now) as s)
  order by b.id for update;
  perform 1 from public.conversations as c
  where (c.driver_id = v_uid and c.passenger_id = p_user_id) or (c.driver_id = p_user_id and c.passenger_id = v_uid)
  order by c.id for update;

  insert into public.blocks (blocker_id, blocked_id, created_at) values (v_uid, p_user_id, v_now);

  -- 02 §6.5.1 ("a block sets it to now"), 03 §3.15: every thread of the pair, before the cancels below.
  update public.conversations as c
  set read_only_at = least(c.read_only_at, v_now), closed_reason = coalesce(c.closed_reason, 'blocked')
  where (c.driver_id = v_uid and c.passenger_id = p_user_id) or (c.driver_id = p_user_id and c.passenger_id = v_uid);

  -- RQ-6: the pending requests between them, either way (invites with B32).
  for v_req in
    select r.* from public.ride_requests as r
    where r.status = 'pending'
      and ((r.passenger_id = v_uid and r.driver_id = p_user_id) or (r.passenger_id = p_user_id and r.driver_id = v_uid))
    order by r.id
  loop
    perform private.cancel_request(v_req.id, 'party_inactive', v_now);
    v_requests := v_requests + 1;
    -- 03 RQ-6: request.cancelled in-app to the passenger when the passenger is the other member (a driver's to-answer
    -- box simply loses the row). Written as private.emit writes it, without the push the catalogue gives a trip
    -- cancellation, and skipped as emit skips a member who blocked the actor.
    if v_req.passenger_id = p_user_id and not exists (select 1 from public.blocks as k
        where k.blocker_id = p_user_id and k.blocked_id = v_uid) then
      v_notification := null;
      insert into public.notifications (user_id, type, ctx, dedupe_key)
      select p_user_id, 'request.cancelled', jsonb_build_object('request_id', v_req.id, 'trip_id', t.id,
          'campus_id', t.campus_id, 'direction', t.direction, 'departure_at', t.departure_at),
        'request.cancelled:' || v_req.id::text
      from public.trips as t where t.id = v_req.trip_id
      on conflict (dedupe_key) do nothing
      returning id into v_notification;
      if v_notification is not null then
        perform private.broadcast('user:' || p_user_id::text, 'notification.created',
          jsonb_build_object('notification_id', v_notification));
      end if;
    end if;
  end loop;

  -- DL-9, BK-11: the shared future active bookings, re-read under the locks.
  for v_id in
    select s.booking_id from private.block_shared_bookings(v_uid, p_user_id, v_now) as s order by s.booking_id
  loop
    select t.* into v_trip from public.trips as t join public.bookings as b on b.trip_id = t.id where b.id = v_id;
    perform private.end_booking(v_id, 'cancelled_by_system', null::public.cancel_reason, null, false, v_now);
    v_bookings := v_bookings + 1;
    perform private.emit('booking.cancelled_by_system', p_user_id,
      jsonb_build_object('booking_id', v_id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction, 'departure_at', v_trip.departure_at),
      'booking.cancelled_by_system:' || v_id::text);
    perform private.audit(v_uid, 'block.system_cancel', 'booking', v_id::text,
      jsonb_build_object('trip_id', v_trip.id, 'booking_id', v_id));
    if not (v_trip.id = any (v_trips)) then
      v_trips := v_trips || v_trip.id;
    end if;
  end loop;
  -- B37 (03 §3.6 SB-4, block): the standing weekly seats between them end, with no notice (it would show the block), and with the neutral reason party_inactive (as a request closes, 02 §6.4.3): a
  -- reason 'blocked' would read as a block once the blocker unblocks and the row shows again. After the bookings (03 §1.8 as the
  -- series trigger takes them: bookings, then seats), the seats locked by this update, ascending.
  for v_seat in
    select sb.id from public.series_bookings as sb
    where sb.status in ('active', 'paused')
      and ((sb.passenger_id = v_uid and sb.driver_id = p_user_id) or (sb.passenger_id = p_user_id and sb.driver_id = v_uid))
    order by sb.id
  loop
    perform private.end_standing_seat(v_seat, 'party_inactive', v_now, false);
  end loop;
  for v_id in select x from unnest(v_trips) as x order by x loop
    perform private.broadcast('trip:' || v_id::text, 'trip.updated', (select jsonb_build_object('trip_id', t.id,
      'edit_seq', t.edit_seq, 'route_version', t.route_version) from public.trips as t where t.id = v_id));
  end loop;

  return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('blocked', true,
    'cancelled_bookings', v_bookings, 'cancelled_requests', v_requests));
end;
$$;
revoke all on function public.block_user(uuid, uuid) from public, anon, service_role;
grant execute on function public.block_user(uuid, uuid) to authenticated;
comment on function public.block_user(uuid, uuid) is
  'B39, 03 §4.9, DL-9: the caller blocks a member it met; shared future bookings end as system cancellations. B37: their standing weekly seats end too, silently.';
