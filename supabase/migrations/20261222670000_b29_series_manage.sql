-- B29 series management, part a (03 §3.2 SE-2, SE-3, SE-4, §4.2 "Series management", §1.8, DL-17; 02 §6.3.1;
-- BUILD-STEPS B29): the driver pauses, resumes or ends a weekly series. Skip and restore of one date are the next
-- part; standing bookings (SB-2 to SB-4) come with B37, which re-creates these functions.

-- B36's one-occurrence cancel, re-created with p_push_operation: a bulk call passes one id, so private.emit queues
-- one push per recipient for the whole operation (DL-17) while each cancelled trip keeps its inbox row.
drop function private.cancel_trip_core(uuid, uuid, public.cancel_reason, text, boolean, timestamptz);

create function private.cancel_trip_core(p_trip_id uuid, p_driver uuid, p_reason_code public.cancel_reason,
  p_reason_text text, p_ack_late boolean, p_now timestamptz, p_push_operation uuid default null) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_uid constant uuid := p_driver;
  v_now constant timestamptz := p_now;
  v_trip public.trips;
  v_late boolean;
  v_live integer;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_told uuid[] := '{}';
begin
  -- 03 §1.8: the trip (3), its passengers in ascending id (4), the requests (5), the bookings (6).
  select * into v_trip from public.trips as t where t.id = p_trip_id for update;
  if v_trip.driver_id is distinct from v_uid then
    perform private.not_found('trip_id');
  end if;
  if v_trip.status not in ('scheduled', 'boarding') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_trip.status, 'allowed', array['scheduled', 'boarding'])::text,
      hint = 'errors.invalid_state';
  end if;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = v_trip.id and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded')
    order by b.id for update;
  select count(*) into v_live from public.bookings as b
  where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded');

  v_late := v_live > 0 and private.driver_cancel_is_late(v_trip.departure_at,
      (private.setting('cancel.driver_late_before') #>> '{}')::integer, v_now)
    and not private.holiday_exempt(p_reason_code, v_trip.departure_at, v_trip.campus_id);
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  if v_late and not coalesce(p_ack_late, false) then
    perform private.late_not_acknowledged();
  end if;
  perform private.check_driver_reason(p_reason_code, p_reason_text, v_late);

  -- TR-5.
  update public.trips as t set status = 'cancelled', cancelled_at = v_now, cancelled_by = 'member',
    cancel_reason_code = p_reason_code, cancel_reason_text = p_reason_text, late_cancel = v_late
  where t.id = v_trip.id;
  v_ctx := jsonb_strip_nulls(jsonb_build_object('trip_id', v_trip.id, 'campus_id', v_trip.campus_id,
    'direction', v_trip.direction, 'late', v_late, 'reason_code', case when v_late then p_reason_code end,
    'reason_text', case when v_late then p_reason_text end));
  for v_id, v_who in
    select b.id, b.passenger_id from public.bookings as b
    where b.trip_id = v_trip.id and b.status in ('confirmed', 'boarded') order by b.id
  loop
    perform private.end_booking(v_id, 'cancelled_by_driver', 'trip_cancelled', p_reason_text, v_late, v_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text,
        p_push_key => 'series:' || p_push_operation::text || ':' || v_who::text); -- null outside a bulk call
      v_told := v_told || v_who;
    end if;
  end loop;
  for v_id, v_who in
    select r.id, r.passenger_id from public.ride_requests as r
    where r.trip_id = v_trip.id and r.status = 'pending' order by r.id
  loop
    perform private.cancel_request(v_id, 'trip_cancelled', v_now);
    if v_who is not null and not (v_who = any (v_told)) then
      perform private.emit('trip.cancelled', v_who, v_ctx, 'trip.cancelled:' || v_trip.id::text || ':' || v_who::text,
        p_push_key => 'series:' || p_push_operation::text || ':' || v_who::text); -- null outside a bulk call
      v_told := v_told || v_who;
    end if;
  end loop;
  if v_late then
    insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, lead_s, reason_text, status,
      created_at)
    values (v_uid, 'driver', 'late_cancel', v_trip.id, null,
      floor(extract(epoch from v_trip.departure_at - v_now))::integer, p_reason_text, 'confirmed', v_now);
  end if;
  perform private.broadcast('trip:' || v_trip.id::text, 'trip.updated',
    jsonb_build_object('trip_id', v_trip.id, 'edit_seq', v_trip.edit_seq,
      'route_version', (select t.route_version from public.trips as t where t.id = v_trip.id)));
  return jsonb_build_object('late', v_late, 'refunded_bookings', v_live);
end;
$$;
revoke all on function private.cancel_trip_core(uuid, uuid, public.cancel_reason, text, boolean, timestamptz, uuid)
  from public, anon, authenticated, service_role;

-- SE-2 and SE-4 with p_cancel_materialised: TR-5 on each of the series' occurrences not yet departed (before
-- p_before when the pause has an end date; a detached one is still the series' date). The caller holds the series
-- lock. Everything the cancels touch is locked before the first one, in 03 §1.8's order across all the trips: the
-- trips (3), their passengers (4), the pending requests (5), the live bookings (6). Locking trip by trip deadlocked
-- with a requester's block_user. Requesters' user locks are not taken, as cancel_trip takes none: with them this
-- deadlocked with a requester's own suspension. A late occurrence without the ack or a reason rolls the call back.
create function private.cancel_series_trips(p_series uuid, p_driver uuid, p_before date,
  p_reason_code public.cancel_reason, p_reason_text text, p_ack_late boolean, p_now timestamptz) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  v_operation constant uuid := gen_random_uuid();
  v_ids uuid[];
  v_id uuid;
  v_who uuid;
  v_one jsonb;
  v_late boolean := false;
  v_refunded integer := 0;
begin
  select coalesce(array_agg(l.id order by l.id), '{}') into v_ids
  from (select t.id from public.trips as t
    where t.series_id = p_series and t.status in ('scheduled', 'boarding') and t.departure_at > p_now
      and (p_before is null or t.occurrence_date < p_before)
    order by t.id for update) as l;
  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = any (v_ids) and b.status in ('confirmed', 'boarded') and b.passenger_id is not null
    order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = any (v_ids) and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = any (v_ids) and b.status in ('confirmed', 'boarded')
    order by b.id for update;
  foreach v_id in array v_ids loop
    v_one := private.cancel_trip_core(v_id, p_driver, p_reason_code, p_reason_text, p_ack_late, p_now, v_operation);
    v_late := v_late or (v_one ->> 'late')::boolean;
    v_refunded := v_refunded + (v_one ->> 'refunded_bookings')::integer;
  end loop;
  return jsonb_build_object('cancelled_trip_ids', to_jsonb(v_ids), 'late', v_late, 'refunded_bookings', v_refunded);
end;
$$;
revoke all on function private.cancel_series_trips(uuid, uuid, date, public.cancel_reason, text, boolean, timestamptz)
  from public, anon, authenticated, service_role;

-- The caller's own series, locked (03 §1.8 level 2), in one of p_allowed; anyone else's is not_found.
create function private.lock_own_series(p_series uuid, p_driver uuid, p_allowed public.series_status[])
returns public.trip_series
language plpgsql volatile set search_path = ''
as $$
declare
  v_series public.trip_series;
begin
  select * into v_series from public.trip_series as s where s.id = p_series and s.driver_id = p_driver
  for no key update; -- not FOR UPDATE: a cancel that updates a trip twice takes FOR KEY SHARE here (trip, then series)
  if not found then
    perform private.not_found('series_id');
  end if;
  if not (v_series.status = any (p_allowed)) then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_series.status, 'allowed', p_allowed)::text, hint = 'errors.invalid_state';
  end if;
  return v_series;
end;
$$;
revoke all on function private.lock_own_series(uuid, uuid, public.series_status[])
  from public, anon, authenticated, service_role;

-- SE-2. p_until is the Beirut date the series runs again from (null: until resumed). A suspension has already
-- paused the driver's series, so a suspended driver finds nothing active to pause.
create function public.pause_trip_series(p_series_id uuid, p_until date default null,
  p_cancel_materialised boolean default false, p_reason_code public.cancel_reason default null,
  p_reason_text text default null, p_ack_late boolean default false, p_client_request_id uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_cancelled jsonb := '{"cancelled_trip_ids": [], "late": false, "refunded_bookings": 0}'::jsonb;
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'pause_trip_series', p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'until', p_until::text,
      'cancel_materialised', coalesce(p_cancel_materialised, false), 'reason_code', p_reason_code,
      'reason_text', p_reason_text, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  perform private.lock_own_series(p_series_id, v_uid, array['active']::public.series_status[]);
  if not isfinite(p_until) or p_until <= (v_now at time zone 'Asia/Beirut')::date then
    perform private.invalid_input('until', 'future');
  end if;
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  if coalesce(p_cancel_materialised, false) then
    v_cancelled := private.cancel_series_trips(p_series_id, v_uid, p_until, p_reason_code, p_reason_text, p_ack_late, v_now);
  end if;
  update public.trip_series as s set status = 'paused', paused_until = p_until where s.id = p_series_id;
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'status', 'paused', 'paused_until', p_until) || v_cancelled);
end;
$$;
revoke all on function public.pause_trip_series(uuid, date, boolean, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.pause_trip_series(uuid, date, boolean, public.cancel_reason, text, boolean, uuid)
  to authenticated;
comment on function public.pause_trip_series(uuid, date, boolean, public.cancel_reason, text, boolean, uuid) is
  'B29, 03 §3.2 SE-2: the driver pauses a weekly series, optionally cancelling its trips not yet departed (late rules apply).';

-- SE-3 with the inline materialisation: it makes trips, so the caller must be able to drive and hold the current
-- live-location consent, as publish_trip asks; a series past its end date is left for the job to end.
create function public.resume_trip_series(p_series_id uuid, p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_response jsonb;
  v_series public.trip_series;
  v_made uuid[];
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'resume_trip_series', p_client_request_id,
    jsonb_build_object('series_id', p_series_id));
  if v_response is not null then
    return v_response;
  end if;
  v_series := private.lock_own_series(p_series_id, v_uid, array['paused']::public.series_status[]);
  perform private.assert_driver(v_uid);
  if v_series.ends_on < (now() at time zone 'Asia/Beirut')::date then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', 'ends_on_passed')::text, hint = 'errors.invalid_state';
  end if;
  if not private.has_consent(v_uid, 'live_location', private.consent_version('live_location')) then
    raise exception using errcode = 'PT409', message = 'live_consent_required',
      detail = json_build_object('purpose', 'live_location')::text, hint = 'errors.live_consent_required';
  end if;
  update public.trip_series as s set status = 'active', paused_until = null where s.id = p_series_id;
  v_made := private.materialise_series(p_series_id, now());
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'status', 'active', 'trip_ids', to_jsonb(v_made)));
end;
$$;
revoke all on function public.resume_trip_series(uuid, uuid) from public, anon, service_role;
grant execute on function public.resume_trip_series(uuid, uuid) to authenticated;
comment on function public.resume_trip_series(uuid, uuid) is
  'B29, 03 §3.2 SE-3: the driver resumes a paused weekly series; the dates inside the publish horizon are made at once.';

-- SE-4, final. As pause, open to a suspended driver.
create function public.end_trip_series(p_series_id uuid, p_cancel_materialised boolean default false,
  p_reason_code public.cancel_reason default null, p_reason_text text default null, p_ack_late boolean default false,
  p_client_request_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_response jsonb;
  v_cancelled jsonb := '{"cancelled_trip_ids": [], "late": false, "refunded_bookings": 0}'::jsonb;
begin
  perform private.assert_not_deleted(v_uid);
  v_response := private.idem_begin(v_uid, 'end_trip_series', p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'cancel_materialised', coalesce(p_cancel_materialised, false),
      'reason_code', p_reason_code, 'reason_text', p_reason_text, 'ack_late', coalesce(p_ack_late, false)));
  if v_response is not null then
    return v_response;
  end if;
  perform private.lock_own_series(p_series_id, v_uid, array['active', 'paused']::public.series_status[]);
  perform private.check_driver_reason(p_reason_code, p_reason_text, false);
  if coalesce(p_cancel_materialised, false) then
    v_cancelled := private.cancel_series_trips(p_series_id, v_uid, null, p_reason_code, p_reason_text, p_ack_late, v_now);
  end if;
  update public.trip_series as s set status = 'ended', ended_at = v_now, paused_until = null where s.id = p_series_id;
  return private.idem_finish(v_uid, p_client_request_id,
    jsonb_build_object('series_id', p_series_id, 'status', 'ended') || v_cancelled);
end;
$$;
revoke all on function public.end_trip_series(uuid, boolean, public.cancel_reason, text, boolean, uuid)
  from public, anon, service_role;
grant execute on function public.end_trip_series(uuid, boolean, public.cancel_reason, text, boolean, uuid)
  to authenticated;
comment on function public.end_trip_series(uuid, boolean, public.cancel_reason, text, boolean, uuid) is
  'B29, 03 §3.2 SE-4: the driver ends a weekly series for good, optionally cancelling its trips not yet departed.';
