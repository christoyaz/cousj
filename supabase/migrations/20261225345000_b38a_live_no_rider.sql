-- Live location review, 23 Dec 2026 (design 08 L-5, 03 §3.16): on a trip from a campus, sharing is over once no live
-- seat's passenger can watch (a seat of a blocked or suspended passenger stays on a running trip, and does not count).
-- Before this, when the only passenger cancelled, was marked absent, blocked or was blocked after Start trip, the
-- driver's app was asked to restart and went on sending its position until the time limit. Both functions are
-- re-created from their latest text (20261220230000, 20261225344600); grants and triggers are unchanged.
-- replaces: private.notify_live_ended 20261220230000
-- replaces: public.start_live_session 20261225344600
create or replace function private.notify_live_ended(p_session_id uuid, p_driver_id uuid, p_reason public.live_end_reason)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.broadcast('live:' || p_session_id::text, 'live.ended',
    jsonb_build_object('session_id', p_session_id, 'reason', 'ended'));
  -- A null driver (their account gone) has no app to restart; the watchers' live.ended above is all there is to send.
  -- From a campus, a roster change that leaves no live seat is the end of the sharing, not a restart (08 L-5): the
  -- rest of the drive is usually home, and nobody is left to see it. To a campus it goes on to the campus, where the
  -- geofence arrival is detected.
  if p_reason = 'roster_changed' and p_driver_id is not null and exists (
      select 1 from public.live_sessions as s join public.trips as t on t.id = s.trip_id
      where s.id = p_session_id and (t.direction = 'to_campus' or exists (select 1 from public.bookings as b
        where b.trip_id = t.id and b.status in ('confirmed', 'boarded') and private.is_active_member(b.passenger_id)
          and not private.is_blocked_between(p_driver_id, b.passenger_id)))) then
    perform private.broadcast('user:' || p_driver_id::text, 'live.restart',
      jsonb_build_object('session_id', p_session_id));
  end if;
end;
$$;
revoke all on function private.notify_live_ended(uuid, uuid, public.live_end_reason)
  from public, anon, authenticated, service_role;
comment on function private.notify_live_ended(uuid, uuid, public.live_end_reason) is
  'B38a: tells a session''s topic it ended, and the driver to restart after a roster change while someone is left to share with.';

create or replace function public.start_live_session(p_trip_id uuid) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := pg_catalog.now();
  v_trip public.trips;
  v_old public.live_sessions;
  v_expires timestamptz;
  v_id uuid;
  v_passenger uuid;
  v_max integer;
begin
  perform private.assert_active_member(v_uid);
  select * into v_trip from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid for update;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  -- L3: lock the kill switch's row first (a switch-off UPDATE waits for this transaction, and live_ends_switch then ends
  -- the session inserted below); the flag is read after the lock, so a switch-off that committed meanwhile is seen.
  perform 1 from public.app_settings as s where s.key = 'features.live_location' for share;
  if not private.feature('live_location') then
    perform private.invalid_input('live_location', 'not_available');
  end if;
  -- Before the trip's state: a published trip not yet started asks again at Start trip (03 §3.16, T-START-2).
  if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
    raise exception using errcode = 'PT409', message = 'live_consent_required',
      detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
  end if;
  if v_trip.status <> 'in_progress' or v_trip.driver_started_at is null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['in_progress'],
        'rule', 'driver_not_started')::text, hint = 'errors.invalid_state';
  end if;

  if v_trip.direction = 'from_campus' and not exists (select 1 from public.bookings as b
      where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') and private.is_active_member(b.passenger_id)
        and not private.is_blocked_between(v_uid, b.passenger_id)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'seats', 'state', 'none_live', 'allowed', array['live'],
        'rule', 'nothing_to_share')::text, hint = 'errors.invalid_state';
  end if;

  select * into v_old from public.live_sessions as s where s.trip_id = v_trip.id and s.ended_at is null;
  if found and v_old.expires_at > v_now then
    return jsonb_build_object('session_id', v_old.id, 'topic', 'live:' || v_old.id::text,
      'expires_at', v_old.expires_at);
  end if;
  v_expires := least(coalesce(v_trip.latest_arrival_at, v_trip.planned_arrival_at) + interval '30 minutes',
    v_now + interval '2 hours');
  if v_expires <= v_now then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v_trip.status, 'allowed', array['in_progress'],
        'rule', 'sharing_window_over')::text, hint = 'errors.invalid_state';
  end if;
  -- 08 §14.2: limits.live_starts_per_trip (the trip row is locked above, so two starts cannot both be the last one).
  -- An open session was returned above and is not a new start. A session the server ended (a roster change, L-6, or
  -- the kill switch) does not count: the app must start again, and a passenger could use up the driver's starts.
  v_max := (private.setting('limits.live_starts_per_trip') #>> '{}')::integer;
  if (select count(*) from public.live_sessions as s where s.trip_id = v_trip.id
      and (s.end_reason is null or s.end_reason not in ('roster_changed', 'switched_off'))) >= v_max then
    raise exception using errcode = 'PT429', message = 'rate_limited',
      detail = json_build_object('limit', 'limits.live_starts_per_trip', 'max', v_max)::text,
      hint = 'errors.rate_limited';
  end if;
  if v_old.id is not null then
    update public.live_sessions as s set ended_at = v_now, end_reason = 'cap' where s.id = v_old.id;
  end if;
  insert into public.live_sessions (trip_id, driver_id, consent_version, started_at, expires_at)
  values (v_trip.id, v_uid, private.consent_version('live_location'), v_now, v_expires)
  returning id into v_id;
  for v_passenger in
    select b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
      and not private.is_blocked_between(v_uid, b.passenger_id)
    order by b.passenger_id
  loop
    perform private.emit('live.started', v_passenger,
      jsonb_build_object('trip_id', v_trip.id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction),
      'live.started:' || v_id::text || ':' || v_passenger::text);
  end loop;
  return jsonb_build_object('session_id', v_id, 'topic', 'live:' || v_id::text, 'expires_at', v_expires);
end;
$$;
revoke all on function public.start_live_session(uuid) from public, anon, service_role;
grant execute on function public.start_live_session(uuid) to authenticated;
comment on function public.start_live_session(uuid) is
  'B38a, 03 §3.16, §4.7: the trip''s driver opens the live session of a running trip they started; locks the kill switch''s row first; tells the live seats (live.started, in-app); metadata only; refused from a campus with no live seat.';
