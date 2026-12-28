-- replaces: public.accept_ride_request 20261225335400
-- B84, extra X6 (design 03 §1.3, §3.4, §4.5): a passenger whose test wallet cannot cover their share makes the accept
-- return insufficient_funds, committed, with the request still pending and the member who did not press Accept told. Until now the hold's
-- trigger refused the accept with an error, so the passenger heard nothing. With paid rides off nothing changes.
-- accept_ride_request is main's newest text (20261225335400) with the one block marked B84.

-- Would accepting this request set aside more than the passenger has? The share is the one the price lock will take
-- (20261225352900) and the two-demo-members rule the one of private.wallet_hold. Read only: no lock, no seeding (a
-- wallet not opened yet starts at 2000, as get_wallet_summary answers); the hold's own check settles a race.
create function private.wallet_short(p_request_id uuid) returns boolean
language sql stable set search_path = ''
as $$
  select coalesce((
    select least(q.amount_minor, coalesce(r.price_seen_minor, 0)) > coalesce(
      (select a.balance_minor from wallet.wallet_accounts as a
       where a.owner_id = r.passenger_id and a.kind = 'user_available' and a.currency = 'USD'), 2000)
    from public.ride_requests as r
    join public.trips as t on t.id = r.trip_id
    cross join lateral private.seat_price(t.id, 1 + (select count(*)::integer from public.bookings as b
      where b.trip_id = t.id and b.status in ('confirmed', 'boarded')), now()) as q
    where r.id = p_request_id
      and (select (s.value #>> '{}')::boolean from public.app_settings as s where s.key = 'wallet.enabled')
      and (select count(*) from public.profiles as p where p.id in (r.passenger_id, t.driver_id) and p.is_demo) = 2
  ), false)
$$;
revoke all on function private.wallet_short(uuid) from public, anon, authenticated, service_role;
comment on function private.wallet_short(uuid) is
  'B84, 03 §3.4: whether the passenger of a request has less available than the share its seat would set aside.';

create or replace function public.accept_ride_request(
  p_request_id uuid,
  p_route_quote_id uuid,
  p_ack_late_risk boolean default false,
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v public.ride_requests;
  v_trip public.trips;
  v_quote private.route_quotes;
  v_new jsonb;
  v_eta timestamptz;
  v_arrival timestamptz;
  v_window_end timestamptz;
  v_booking uuid;
  v_version integer;
  v_constraint text;
  v_member uuid;
  v_pin public.passenger_requests;
  v_date date;
  v_n integer;
  v_other uuid;
begin
  -- 1-2. An active member; a replay returns its stored response (03 §1.4).
  perform private.assert_active_member(v_uid);
  v_response := private.idem_begin(v_uid, 'accept_ride_request', p_client_request_id, jsonb_build_object(
    'request_id', p_request_id, 'route_quote_id', p_route_quote_id, 'ack_late_risk', coalesce(p_ack_late_risk, false)));
  if v_response is not null then
    return v_response;
  end if;

  -- 3. The request, unlocked (its kind, trip, passenger and pin never change), and only the counterpart goes on: the
  -- driver of a request's trip, the passenger of an invite. Anyone else gets not_found before any lock, so a
  -- stranger never holds another trip's lock; re-checked under the locks.
  select * into v from public.ride_requests as r where r.id = p_request_id;
  if not found
    or v.passenger_id is distinct from v_uid and v.kind = 'invite'
    or v.kind = 'request' and not exists (select 1 from public.trips as t where t.id = v.trip_id and t.driver_id = v_uid) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;

  -- B37 (03 §1.8 level 2): a weekly request's series first, FOR NO KEY UPDATE (FOR UPDATE would deadlock with a driver's cancel of
  -- the trip, which holds the trip and needs only KEY SHARE on its series), before the trip. The trip's series never changes
  -- after it is materialised except to null when the series row goes, so the unlocked read is safe; re-checked under the locks.
  if v.scope = 'weekly' then
    perform 1 from public.trip_series as s
    where s.id = (select t.series_id from public.trips as t where t.id = v.trip_id) for no key update;
  end if;
  -- 4-7. 03 §1.8: the trip (level 3); the passenger and the driver (level 4, in ascending id: a from-campus window
  -- that grows is checked against both members' other plans, review round 1); the caller still active (RC-18); the
  -- request (level 5).
  select * into v_trip from public.trips as t where t.id = v.trip_id for update;
  for v_member in
    select distinct m from unnest(array[v.passenger_id, v_trip.driver_id]) as m where m is not null order by m
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_member));
  end loop;
  perform private.assert_active_member(v_uid);
  -- An invite's pin, locked before the request as the pin's own removal does (it locks the pin, then updates the
  -- invites): the other order would deadlock with it.
  if v.kind = 'invite' and v.passenger_request_id is not null then
    select * into v_pin from public.passenger_requests as p where p.id = v.passenger_request_id for update;
  end if;
  select * into v from public.ride_requests as r where r.id = p_request_id for update;

  -- 8-9. Not the counterpart, or a block either way: not_found, as every read of the request answers (03 §1.3: never
  -- reveal a block; the part 2c review). Nothing is cancelled here: a raise commits nothing, and the cancel of a
  -- request a new block separates is the block's own (03 RQ-6).
  if (v.kind = 'invite' and v.passenger_id is distinct from v_uid)
    or (v.kind = 'request' and v_trip.driver_id is distinct from v_uid)
    or private.is_blocked_between(v_trip.driver_id, v.passenger_id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.not_found';
  end if;
  if v.status <> 'pending' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v.status, 'allowed', array['pending'])::text, hint = 'errors.invalid_state';
  end if;

  -- 10. Past its expiry: expired and the passenger told, committed and returned (T-RQ-5).
  if v_now >= v.expires_at then
    perform private.expire_request(v.id, v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'expired'));
  end if;

  -- 11. The other member no longer active (the passenger of a request, the driver of an invite): cancelled, committed
  -- and returned; nobody told. An invite whose pin is no longer open is cancelled the same way, pin_closed (the pin's
  -- own removal closes its invites, so this holds only for a race); fail closed.
  v_other := case v.kind when 'invite' then v_trip.driver_id else v.passenger_id end;
  if not private.is_active_member(v_other) then
    perform private.cancel_request(v.id, 'party_inactive', v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'unavailable'));
  end if;
  if v.kind = 'invite' and v_pin.status is distinct from 'open' then
    perform private.cancel_request(v.id, 'pin_closed', v_now);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'unavailable'));
  end if;

  -- 12-13. The trip still open, a free seat (a full trip keeps the request pending, 03 §3.4).
  if v_trip.status <> 'scheduled' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['scheduled'])::text,
      hint = 'errors.invalid_state';
  end if;
  if v_trip.seats_booked >= v_trip.seats_total then
    raise exception using errcode = 'PT409', message = 'seat_unavailable',
      detail = json_build_object('trip_id', v_trip.id)::text, hint = 'errors.seat_unavailable';
  end if;

  -- 14. DL-18: the passenger holds no seat for the same need, and no trip it drives or seat it holds meets this
  -- trip's window. The detail never names the passenger's other plans (they are not the driver's to know).
  if private.user_has_booking_same_need(v.passenger_id, v_trip.direction,
      (v_trip.departure_at at time zone 'Asia/Beirut')::date)
    or private.user_has_overlap(v.passenger_id, v_trip.departure_at, v_trip.window_end_at) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
  end if;

  -- 15. The request's own insert quote, or the invite's fresh invite quote of the passenger's own asking (03 §3.7;
  -- its new stop within 1 m of the pin): quote_unknown, route_changed, quote_mismatch, quote_expired.
  if v.kind = 'invite' then
    v_quote := private.check_invite_quote(p_route_quote_id, v_trip.id, v_pin.id, v_uid, v_now);
  else
    v_quote := private.check_insert_quote(p_route_quote_id, v_trip.id, v.id, v_now);
  end if;
  select s.x into v_new from jsonb_array_elements(v_quote.stops) as s (x) where s.x ->> 'stop_id' is null;
  v_eta := (v_new ->> 'eta_at')::timestamptz;
  v_arrival := (v_quote.stops -> (jsonb_array_length(v_quote.stops) - 1) ->> 'eta_at')::timestamptz;
  -- 02 §6.3.3: the trip's window after the insertion; a from-campus arrival may lengthen it, so the passenger's
  -- overlaps are checked again on the longer window, and the driver's own (DL-18: a seat the driver holds, or
  -- another trip it drives; review round 1). The riders already on the trip keep their bookings' window copies, as a
  -- driver's edit leaves them (03 §3.8; decisions log).
  v_window_end := coalesce(v_trip.latest_arrival_at, v_arrival, v_trip.departure_at + interval '2 hours')
    + interval '30 minutes';
  if v_window_end > v_trip.window_end_at
    and private.user_has_overlap(v.passenger_id, v_trip.departure_at, v_window_end) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
  end if;
  if v_window_end > v_trip.window_end_at
    and private.user_has_overlap(v_trip.driver_id, v_trip.departure_at, v_window_end, v_trip.id) then
    raise exception using errcode = 'PT409', message = 'booking_conflict',
      detail = json_build_object('field', 'route_quote_id')::text, hint = 'errors.booking_conflict';
  end if;

  -- 16. 03 §3.7: to the campus, a quote that breaks the promise needs the driver's acknowledgement (T-ST-2, T-ST-3);
  -- an invite's driver acknowledged when inviting, so the passenger acks nothing.
  if v.kind = 'request' and v_trip.direction = 'to_campus' and v_quote.breaks_promise
    and not coalesce(p_ack_late_risk, false) then
    raise exception using errcode = 'PT409', message = 'late_risk_not_acknowledged',
      detail = json_build_object('campus_eta_at', v_quote.campus_eta_at, 'latest_arrival_at', v_trip.latest_arrival_at,
        'late_by_s', coalesce(v_quote.late_by_s,
          greatest(0, extract(epoch from v_quote.campus_eta_at - v_trip.latest_arrival_at))::integer))::text,
      hint = 'errors.late_risk_not_acknowledged';
  end if;

  -- 03 DL-13, T-ST-7: a fresh quote that breaks the promise the invite quote kept, or a detour grown by more than
  -- invite.max_detour_growth_s, makes the invite stale: expired (route_changed), the driver told, outcome returned.
  if v.kind = 'invite' and (v_quote.detour_s - coalesce(v.detour_s, 0)
        > (private.setting('invite.max_detour_growth_s') #>> '{}')::integer
      or v_trip.direction = 'to_campus' and v_quote.breaks_promise and not coalesce(v.breaks_promise, false)) then
    update public.ride_requests as r set status = 'expired', closed_reason = 'route_changed', decided_at = v_now
    where r.id = v.id;
    perform private.emit('invite.expired', v_trip.driver_id,
      jsonb_build_object('request_id', v.id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction), 'invite.expired:' || v.id::text);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'invite_stale'));
  end if;

  -- B84, 03 §3.4: a passenger short of their share is an outcome, not an error: the request stays pending and the
  -- other side is told (emit drops the caller). A balance that drops after this is caught by the hold, which refuses the whole accept (PT402).
  if private.wallet_short(v.id) then
    perform private.emit('request.needs_funds', m.id,
      jsonb_build_object('request_id', v.id, 'trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
        'direction', v_trip.direction), 'request.needs_funds:' || v.id::text || ':' || m.id::text)
    from unnest(array[v.passenger_id, v_trip.driver_id]) as m (id);
    return private.idem_finish(v_uid, p_client_request_id, jsonb_build_object('outcome', 'insufficient_funds'));
  end if;

  -- The writes, in 03 §1.8's order: the siblings (level 5), the booking (6), the quote on the trip, the moved
  -- bookings and the stops (3, 6, 7). An overlap the checks above could not see (a concurrent seat of the
  -- passenger, or the driver's next trip meeting a longer from-campus window) is booking_conflict (03 §1.3: 23P01
  -- never reaches the client).
  -- RQ-2: the invite takes the pin's exact point and label now (S0-96); the apply below reads them from the request.
  v_date := (v_trip.departure_at at time zone 'Asia/Beirut')::date;
  if v.kind = 'invite' then
    update public.ride_requests as r set pickup_point = v_pin.pin, pickup_label = v_pin.pin_label where r.id = v.id;
    v.pickup_label := v_pin.pin_label;
  end if;
  -- RQ-4, PR-2: the passenger's other pending invites from a pin this seat matches are withdrawn, pin_matched, their
  -- drivers told in-app; the other pending requests and invites of the same need go in withdraw_siblings.
  with w as (
    update public.ride_requests as r set status = 'withdrawn', closed_reason = 'pin_matched', decided_at = v_now
    where r.passenger_id = v.passenger_id and r.id <> v.id and r.kind = 'invite' and r.status = 'pending'
      and exists (select 1 from public.passenger_requests as p where p.id = r.passenger_request_id and p.status = 'open'
        and p.direction = v_trip.direction and p.local_date = v_date)
    returning r.id, r.driver_id, r.trip_id)
  select count(*) into v_n from (
    select private.emit('request.auto_withdrawn', w.driver_id,
      jsonb_build_object('request_id', w.id, 'trip_id', w.trip_id, 'campus_id', t.campus_id, 'direction', t.direction),
      'request.auto_withdrawn:' || w.id::text, v_now)
    from w join public.trips as t on t.id = w.trip_id) as e;
  perform private.withdraw_siblings(v.id, v_now);
  begin
    insert into public.bookings (trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label,
      pickup_offset_s, window_start_at, window_end_at, confirmed_at, edit_seq_seen, leg_duration_s, rules_snapshot)
    values (v_trip.id, v.passenger_id, v_trip.driver_id, v.id, 'confirmed', v.pickup_label,
      extract(epoch from v_eta - v_trip.departure_at)::integer, v_trip.departure_at, v_window_end, v_now,
      v_trip.edit_seq,
      -- 02 §6.4.5: the time on board, from the quote: the pickup to the campus, or the campus to the drop-off.
      case when v_trip.direction = 'to_campus' then extract(epoch from v_arrival - v_eta)::integer
        else extract(epoch from v_eta - v_trip.departure_at)::integer end,
      private.rules_snapshot())
    returning id into v_booking;
    v_version := private.apply_insertion_quote(v_trip.id, v_quote.id, v_booking, v_now);
    -- B37, SB-1: a weekly request makes the standing seat beside its first booking (the other occurrences and the renewals: part 8e).
    if v.scope = 'weekly' then
      perform private.create_series_booking(v_booking, v.id);
    end if;
  exception
    when exclusion_violation or unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint in ('bookings_no_overlap', 'trips_no_overlap', 'bookings_live_key', 'bookings_ride_request_key',
        'series_bookings_live_key') then
        raise exception using errcode = 'PT409', message = 'booking_conflict',
          detail = json_build_object('field', 'request_id')::text, hint = 'errors.booking_conflict';
      end if;
      raise;
    when check_violation then
      -- A CHECK the quote check did not foresee: its message would hold the row, so only the field goes out.
      perform private.invalid_input('p_route_quote_id', 'check');
  end;
  update public.ride_requests as r set status = 'accepted', booking_id = v_booking, decided_at = v_now
  where r.id = v.id;
  -- PR-2: the passenger now holds a seat for this need, so its open pins for the direction and day are matched.
  update public.passenger_requests as p set status = 'matched', matched_booking_id = v_booking
  where p.passenger_id = v.passenger_id and p.status = 'open' and p.direction = v_trip.direction
    and p.local_date = v_date;

  -- 03 §3.20: the passenger is told (a push); the trail (03 §1.7); the open trip screens refresh (02 §7.2).
  perform private.emit(case v.kind when 'invite' then 'invite.accepted' else 'request.accepted' end,
    case v.kind when 'invite' then v_trip.driver_id else v.passenger_id end,
    jsonb_build_object('request_id', v.id, 'trip_id', v_trip.id, 'booking_id', v_booking, 'campus_id', v_trip.campus_id,
      'direction', v_trip.direction),
    case v.kind when 'invite' then 'invite.accepted:' else 'request.accepted:' end || v.id::text);
  perform private.audit(v_uid, 'booking.create', 'booking', v_booking::text, jsonb_build_object('trip_id', v_trip.id));
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq, 'route_version', v_version));
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('outcome', 'accepted', 'booking_id', v_booking, 'price_locked_minor', null));
end;
$$;
revoke all on function public.accept_ride_request(uuid, uuid, boolean, uuid) from public, anon, service_role;
grant execute on function public.accept_ride_request(uuid, uuid, boolean, uuid) to authenticated;
comment on function public.accept_ride_request(uuid, uuid, boolean, uuid) is
  'B33, B32, 03 §4.5: the driver accepts a pending seat request with its insert quote, the passenger a pending invite with a fresh invite quote; the booking, the stop and the route, the siblings withdrawn, the pin matched.';
