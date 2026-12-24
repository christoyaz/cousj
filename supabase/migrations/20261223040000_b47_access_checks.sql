-- Two access checks. Design 02 DM-7 and §6.4.3 on the driver's reads of trip stops (the trip_stops policy and
-- get_trip), and design 06 R-11 on admin_resolve_dispute. get_trip is as 20261222270000 wrote it and
-- admin_resolve_dispute as 20261222110000 wrote it, but for those two checks.

-- True when the caller's trip has a line or a leg that still runs through the stop of a member a block separates
-- them from, and that stop is no longer driven to: the trip is past in_progress, or the stop is removed and the route
-- not yet recomputed. A running trip's live stops never count. It reads the caller alone (auth.uid()).
create function private.rls_trip_line_through_blocked(p_trip uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.trips as t join public.trip_stops as h on h.trip_id = t.id
    where t.id = p_trip and h.owner_id = any ((select private.rls_block_set())::uuid[])
      and (t.status not in ('scheduled', 'boarding', 'in_progress') or (h.status = 'removed' and t.route_status = 'stale')))
$$;
revoke all on function private.rls_trip_line_through_blocked(uuid) from public, anon, service_role;
grant execute on function private.rls_trip_line_through_blocked(uuid) to authenticated;
comment on function private.rls_trip_line_through_blocked(uuid) is
  'RLS helper (02 DM-7, §6.4.3): the trip''s line or legs still run through a blocked member''s past or removed stop.';

-- The driver reads no stop row at all while a leg would place a blocked member's stop (a leg is measured from it, as
-- for the passenger branch; get_trip still lists the other stops, without legs), and never a blocked member's stop
-- that is no longer driven to.
alter policy trip_stops_select on public.trip_stops using (
  (private.rls_trip_driver(trip_id) and not private.rls_trip_line_through_blocked(trip_id)
    and (owner_id is null or not (owner_id = any ((select private.rls_block_set())::uuid[]))
      or (status <> 'removed' and exists (select 1 from public.trips as t
            where t.id = trip_id and t.status in ('scheduled', 'boarding', 'in_progress')))))
  or (private.rls_trip_participant(trip_id) and status <> 'removed' and private.rls_trip_stops_shown(trip_id)));

create or replace function public.get_trip(p_trip_id uuid) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v public.trips;
  v_campus public.campuses;
  v_driver public.profiles;
  v_request public.ride_requests;
  v_booking public.bookings;
  v_pickup public.trip_stops;
  v_found boolean;
begin
  perform private.assert_active_member(v_uid);
  select * into v from public.trips as t where t.id = p_trip_id;
  v_found := found;
  -- 02 §5.3 rls_trip_passenger: a seat of the caller's on the trip in any status but a cancelled one (no
  -- awaiting_funds before X6). bookings_live_key allows one confirmed or boarded seat per trip; the newest wins.
  if v_found and v.driver_id is distinct from v_uid then
    select * into v_booking from public.bookings as b
    where b.trip_id = p_trip_id and b.passenger_id = v_uid
      and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')
    order by b.confirmed_at desc limit 1;
  end if;
  -- A booked passenger: unless a block separates them from the driver, either way (DM-7, as the requester's). A
  -- requester's request must still be ahead of its expiry, as in the boxes and the count (round 1).
  if not v_found
    or (v.driver_id is distinct from v_uid
      and (v_booking.id is null or private.is_blocked_between(v_uid, v.driver_id))
      and (not private.rls_trip_linked(p_trip_id) or not private.rls_trip_requester(p_trip_id)
        or private.is_blocked_between(v_uid, v.driver_id)
        or not exists (select 1 from public.ride_requests as r where r.trip_id = p_trip_id and r.passenger_id = v_uid
                       and r.status = 'pending' and r.expires_at > now()))) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;
  select * into v_campus from public.campuses as c where c.id = v.campus_id;
  select * into v_driver from public.profiles as p where p.id = v.driver_id;

  if v.driver_id = v_uid then
    return jsonb_build_object(
      'relation', 'driver',
      'id', v.id,
      'status', v.status,
      'is_full', v.is_full,
      'direction', v.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
      'departure_at', v.departure_at,
      'latest_arrival_at', v.latest_arrival_at,
      'planned_arrival_at', v.planned_arrival_at,
      'seats_total', v.seats_total,
      'seats_left', v.seats_total - v.seats_booked,
      'edit_seq', v.edit_seq,
      'route_version', v.route_version,
      'route_status', v.route_status,
      'notes', v.notes,
      'route', case when not private.rls_trip_line_through_blocked(v.id)
        then extensions.st_asencodedpolyline(v.route_line::extensions.geometry, 5) end,
      'driver', jsonb_build_object('id', v_driver.id, 'first_name', v_driver.first_name,
        'last_name', v_driver.last_name, 'verified', private.is_verified(v_driver.id)),
      'stops', coalesce((
        select jsonb_agg(jsonb_build_object(
          'seq', s.seq, 'kind', s.kind, 'label', s.label,
          'point', case when s.point is not null then jsonb_build_object(
            'lat', extensions.st_y(s.point::extensions.geometry), 'lng', extensions.st_x(s.point::extensions.geometry)) end,
          'eta_at', s.planned_eta_at, 'promised_at', s.promised_at, 'status', s.status) order by s.seq)
        from public.trip_stops as s where s.trip_id = v.id and s.status <> 'removed'
          and (v.status in ('scheduled', 'boarding', 'in_progress') or s.owner_id is null or not (s.owner_id = any (private.block_set(v_uid))))), '[]'),
      'co_riders', '[]'::jsonb,
      -- 05 M26: the driver's count of pending requests (the To answer list holds them; its own invites are not there).
      'pending_requests_count', (select count(*) from public.ride_requests as r
        where r.trip_id = v.id and r.kind = 'request' and r.status = 'pending' and r.expires_at > now()),
      -- 03 §4.7, 05 M36: the trip's clock marks and, per seat, what the driver's buttons need.
      'boarding_at', v.boarding_at,
      'started_at', v.started_at,
      'arrived_at', v.arrived_at,
      -- S0-58, 03 TR-3: the driver's own Start trip tap, null until it (never the clock's started_at).
      'driver_started_at', v.driver_started_at,
      'seats', coalesce((
        select jsonb_agg(jsonb_build_object(
          'booking_id', y.id, 'status', y.status, 'pickup_seq', y.seq,
          -- 02 §7.1 person fields (full name, `verified`), null across a block or for a barred rider.
          'rider', private.person(v_uid, y.passenger_id),
          'at_pickup_at', y.at_pickup_at, 'boarded_at', y.boarded_at,
          -- 03 §4.7 get_pickup_code's three states, seen from the driver's side (DL-19): open (the driver may still type
          -- the code), used (it boarded the seat) or locked (five wrong codes, or the driver boarded the seat
          -- without it); null on a seat that is not live. The code itself is never here.
          'code_state', case when y.status not in ('confirmed', 'boarded') then null
            when y.pickup_code_at is not null then 'used'
            when y.wrong_tries >= 5 or y.without_code then 'locked'
            else 'open' end,
          'here_opens_at', y.pickup_at - interval '15 minutes',
          'absent_opens_at', y.pickup_at
            + pg_catalog.make_interval(mins => (private.setting('noshow.absent_after_pickup') #>> '{}')::integer))
          order by y.seq nulls last, y.confirmed_at, y.id)
        from (select b.*, s.seq, private.pickup_at(b.id) as pickup_at,
                coalesce(c.wrong_tries, 0) as wrong_tries, private.boarded_without_code(b) as without_code
              from public.bookings as b left join public.trip_stops as s on s.id = b.pickup_stop_id
                left join private.pickup_codes as c on c.booking_id = b.id
              where b.trip_id = v.id
                and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')) as y), '[]'));
  end if;

  -- The booked passenger (02 §7.1; 05 M26; 08 V-4): after acceptance every live stop at its exact point with its
  -- rider's full name and mark, so the route line through them shows nothing more and is given whole; the
  -- co-riders; the caller's own seat with its pickup's planned and promised times (the pickup range, 03 §3.7).
  -- Another rider is shown only where private.person shows one (DM-7: not across a block, nor suspended, banned
  -- or deleting); such a rider's stop is left out too, and the route with it (it runs through that stop). The conversation and
  -- the live session come with B35 and B38a; driver_started_at is here (the line above).
  if v_booking.id is not null then
    select * into v_pickup from public.trip_stops as s where s.id = v_booking.pickup_stop_id;
    return jsonb_build_object(
      'relation', 'passenger',
      'id', v.id,
      'status', v.status,
      'is_full', v.is_full,
      'direction', v.direction,
      'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
      'departure_at', v.departure_at,
      'latest_arrival_at', v.latest_arrival_at,
      'seats_left', v.seats_total - v.seats_booked,
      'edit_seq', v.edit_seq,
      'route_version', v.route_version,
      'notes', v.notes,
      -- The weekly line of the person card: the weekdays of this trip's own active series, nothing else of it.
      'series_weekdays', private.series_weekdays(v.id),
      'boarding_at', v.boarding_at,
      'started_at', v.started_at,
      'arrived_at', v.arrived_at,
      'driver_started_at', v.driver_started_at,
      'route', case when not exists (
          select 1 from public.trip_stops as h
          where h.trip_id = v.id and h.kind in ('pickup', 'dropoff')
            and (h.status <> 'removed' or v.route_status = 'stale'
                 or v.status not in ('scheduled', 'boarding', 'in_progress'))
            and private.person(v_uid, h.owner_id) is null)
        then extensions.st_asencodedpolyline(v.route_line::extensions.geometry, 5) end,
      'driver', private.person(v_uid, v.driver_id),
      'stops', coalesce((
        select jsonb_agg(jsonb_build_object(
          'seq', x.seq, 'kind', x.kind, 'label', x.label,
          'point', case when x.point is not null then jsonb_build_object(
            'lat', extensions.st_y(x.point::extensions.geometry), 'lng', extensions.st_x(x.point::extensions.geometry)) end,
          'eta_at', x.planned_eta_at, 'promised_at', x.promised_at, 'status', x.status, 'rider', x.rider) order by x.seq)
        from (select s.*, case when s.kind in ('pickup', 'dropoff') then private.person(v_uid, s.owner_id) end as rider
              from public.trip_stops as s where s.trip_id = v.id and s.status <> 'removed') as x
        where x.kind in ('origin', 'destination') or x.rider is not null), '[]'),
      'co_riders', coalesce((
        select jsonb_agg(y.rider order by y.seq nulls last, y.rider ->> 'id')
        from (select private.person(v_uid, b.passenger_id) as rider, s.seq
              from public.bookings as b left join public.trip_stops as s on s.id = b.pickup_stop_id
              where b.trip_id = v.id and b.passenger_id is distinct from v_uid
                and b.status in ('confirmed', 'boarded', 'completed', 'no_show', 'driver_no_show', 'disputed')) as y
        where y.rider is not null), '[]'),
      -- changed: a driver's edit the passenger has not acknowledged yet, as list_my_trips counts it (B36).
      'my_booking', jsonb_build_object(
        'id', v_booking.id, 'status', v_booking.status, 'pickup_label', v_booking.pickup_label,
        'planned_eta_at', v_pickup.planned_eta_at, 'promised_at', v_pickup.promised_at,
        'changed', v_booking.status = 'confirmed' and v_booking.edit_seq_seen < v.edit_seq,
        -- 03 §4.7: the caller's own seat only; « Driver didn't come » opens at the pickup + 15 min (BK-8).
        'at_pickup_at', v_booking.at_pickup_at, 'boarded_at', v_booking.boarded_at,
        'driver_report_opens_at', private.pickup_at(v_booking.id)
          + pg_catalog.make_interval(mins => (private.setting('noshow.driver_report_after_pickup') #>> '{}')::integer)));
  end if;

  -- The requester: its own pending request; the trip's two ends, origin then destination, kind, label and point
  -- only; the estimated pickup, the departure plus the route's share up to the pickup (as search_trips computes it),
  -- only while the line is the one its driver published (above).
  select * into v_request from public.ride_requests as r
  where r.trip_id = v.id and r.passenger_id = v_uid and r.status = 'pending' and r.expires_at > now()
  order by r.created_at desc limit 1;
  return jsonb_build_object(
    'relation', 'requester',
    'id', v.id,
    'status', v.status,
    'is_full', v.is_full,
    'direction', v.direction,
    'campus', jsonb_build_object('id', v_campus.id, 'code', v_campus.code, 'short_name', v_campus.short_name),
    'departure_at', v.departure_at,
    'latest_arrival_at', v.latest_arrival_at,
    'seats_left', v.seats_total - v.seats_booked,
    'edit_seq', v.edit_seq,
    'route_version', v.route_version,
    'notes', v.notes,
    'series_weekdays', private.series_weekdays(v.id),
    -- The route runs through the other riders' exact pickups (08 V-4, V-9): none for a requester. Interim, fail
    -- closed; waits for the student (doc item 19 (f); B33 part 2b review round 1).
    'route', null,
    -- The driver as every member read shows another member: null when suspended, banned or deleting (round 1).
    'driver', private.person(v_uid, v.driver_id),
    'ends', coalesce((
      select jsonb_agg(jsonb_build_object(
        'kind', s.kind, 'label', s.label,
        'point', case when s.point is not null then jsonb_build_object(
          'lat', extensions.st_y(s.point::extensions.geometry), 'lng', extensions.st_x(s.point::extensions.geometry)) end)
        order by case s.kind when 'origin' then 0 else 1 end)
      from public.trip_stops as s
      where s.trip_id = v.id and s.kind in ('origin', 'destination') and s.status <> 'removed'), '[]'),
    -- The other riders' pickups and drop-offs as search_trips shows them (BUILD-STEPS B30 S0-95, B31; 08 V-9).
    'stops', private.stop_view(v.id, private.setting('visibility.stops_before_acceptance') #>> '{}'),
    'my_request', jsonb_build_object(
      'id', v_request.id, 'status', v_request.status, 'pickup_label', v_request.pickup_label,
      'pickup', case when v_request.pickup_point is not null then jsonb_build_object(
        'lat', extensions.st_y(v_request.pickup_point::extensions.geometry),
        'lng', extensions.st_x(v_request.pickup_point::extensions.geometry)) end,
      'note', v_request.note, 'expires_at', v_request.expires_at),
    'est_pickup_eta_at', case
      when v.direction = 'to_campus' and v.route_line is not null and v.route_duration_s is not null
        and v_request.pickup_point is not null
        -- Interim, fail closed (doc item 19 (f)): none once a rider's stop has changed the line, since the share
        -- would be measured on a line through that rider's exact pickup.
        and v.route_version = 1
        and not exists (select 1 from public.trip_stops as rs
          where rs.trip_id = v.id and rs.kind in ('pickup', 'dropoff'))
      then v.departure_at + make_interval(secs => round(extensions.st_linelocatepoint(v.route_line::extensions.geometry,
        v_request.pickup_point::extensions.geometry) * v.route_duration_s)) end);
end;
$$;

revoke all on function public.get_trip(uuid) from public, anon, service_role;
grant execute on function public.get_trip(uuid) to authenticated;
comment on function public.get_trip(uuid) is
  'B28, B31, B33, B38, B38a, B29, 02 §7.1: the trip page of a member linked to the trip, the driver (with the trip day''s seats, each with its rider''s name), a booked passenger (every stop with names, 08 V-4; the trip day''s marks), both with driver_started_at, or a pending requester (no estimated pickup once the line changed, no driver_started_at); not_found otherwise.';

CREATE OR REPLACE FUNCTION public.admin_resolve_dispute(p_dispute_id uuid, p_decision dispute_decision, p_booking_status booking_status, p_driver_amount_minor integer, p_marks jsonb, p_reason text, p_user_message text, p_client_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('moderator'); -- 06 §5.2: a live staff role in good standing, and MFA
  v_now constant timestamptz := now();
  v_reason constant text := private.require_reason(p_reason);
  v_message constant text := nullif(btrim(p_user_message), '');
  v_given jsonb;
  v_expected jsonb;
  v_prior jsonb;
  d public.disputes;
  v_booking public.bookings;
  v_driver uuid;
  v_decisions text[];
  v_statuses public.booking_status[];
  v_outcome text;
  v_mark record;
  v_user uuid;
  v_claims text;
  v_response jsonb;
begin
  if p_client_request_id is null then
    perform private.invalid_input('client_request_id', 'required');
  end if;
  if p_decision is null then
    perform private.invalid_input('decision', 'required');
  end if;
  if p_booking_status is null and not exists (select 1 from public.disputes as x
      where x.id = p_dispute_id and x.subject = 'late_arrival') then
    perform private.invalid_input('booking_status', 'required'); -- a trip-level late-arrival contest fixes no booking
  end if;
  if p_driver_amount_minor is not null then
    perform private.invalid_input('driver_amount_minor', 'not_available'); -- X6's wallet; no money is held before it
  end if;
  if v_message is not null and not private.is_clean_text(v_message, 300) then
    perform private.invalid_input('user_message', 'clean_text_300');
  end if;
  begin -- the list of marks, normalised: [{event_id, decision}] in event order
    select coalesce(jsonb_agg(jsonb_build_object('event_id', (e ->> 'event_id')::bigint, 'decision', e ->> 'decision')
      order by (e ->> 'event_id')::bigint), '[]'::jsonb)
    into v_given from jsonb_array_elements(coalesce(p_marks, '[]'::jsonb)) as e;
  exception when others then
    perform private.invalid_input('marks', 'list');
  end;

  v_prior := private.idem_begin(v_actor, 'admin_resolve_dispute', p_client_request_id, jsonb_build_object(
    'dispute_id', p_dispute_id, 'decision', p_decision, 'booking_status', p_booking_status, 'marks', v_given,
    'reason', v_reason, 'user_message', v_message));
  if v_prior is not null then
    return v_prior;
  end if;

  select * into d from public.disputes as x where x.id = p_dispute_id;
  if not found then
    perform private.not_found('dispute_id');
  end if;
  select * into v_booking from public.bookings as b where b.id = d.booking_id;
  select t.driver_id into v_driver from public.trips as t where t.id = d.trip_id;
  -- A staff member who is a party (contester, other side, the trip's driver or any of its passengers) never decides.
  -- 06 §5.3 names the code involved_party; it is not in 03 §1.3 yet, so self_action_forbidden stands in (decisions log).
  if v_actor in (d.opened_by, d.against_user_id, v_booking.passenger_id, v_driver) or exists (
      select 1 from public.bookings as b where b.trip_id = d.trip_id and b.passenger_id = v_actor) then
    raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
  end if;

  -- 06 R-11: a moderator does not decide a contest that involves a staff member (any role row); an admin does.
  if exists (select 1 from public.user_roles as ur
        where ur.user_id in (d.opened_by, d.against_user_id, v_booking.passenger_id, v_driver))
     and not private.has_role(v_actor, 'admin') then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;

  -- 06 R-11: a moderator does not decide a contest that involves a staff member (any role row); an admin does.
  if exists (select 1 from public.user_roles as ur
        where ur.user_id in (d.opened_by, d.against_user_id, v_booking.passenger_id, v_driver))
     and not private.has_role(v_actor, 'admin') then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;

  if d.subject = 'late_arrival' then -- 03 §3.10: trip-level, no booking state to fix (B38c part 2b)
    if p_booking_status is not null then
      perform private.invalid_input('booking_status', 'not_applicable');
    end if;
    return private.idem_finish(v_actor, p_client_request_id, private.resolve_late_contest(v_actor, v_now, d.id,
      d.trip_id, p_decision, v_given, v_reason, v_message));
  end if;

  -- 03 §1.8: the trip, then the booking, then the conversation (6½), then the contest, then the marks.
  perform 1 from public.trips as t where t.id = d.trip_id for update;
  perform 1 from public.bookings as b where b.id = d.booking_id for update;
  perform 1 from public.conversations as c where c.booking_id = d.booking_id for update; -- level 6½
  select * into d from public.disputes as x where x.id = p_dispute_id for update;
  select * into v_booking from public.bookings as b where b.id = d.booking_id;
  -- A decided contest is final in v1 (06 §9.4); a trip-level contest (no booking) is the late arrival's, above.
  if d.status <> 'open' or d.booking_id is null or v_booking.status <> 'disputed' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', d.status, 'booking', coalesce(v_booking.status::text, 'none'))::text,
      hint = 'errors.invalid_state';
  end if;

  -- 03 §3.12, 06 §9.4: what each subject's decision may be, and the booking states each decision may end in.
  v_decisions := case d.subject when 'conflicting_no_show' then array['passenger_absent', 'driver_absent', 'both_void']
    else array['uphold', 'void'] end;
  if p_decision::text <> all (v_decisions) then
    perform private.invalid_input('decision', 'subject');
  end if;
  v_statuses := case
    when p_decision = 'passenger_absent' then array['no_show']::public.booking_status[]
    when p_decision = 'driver_absent' then array['driver_no_show']::public.booking_status[]
    when p_decision = 'uphold' and d.subject = 'passenger_no_show' then array['no_show']::public.booking_status[]
    when p_decision = 'uphold' and d.subject = 'driver_no_show' then array['driver_no_show']::public.booking_status[]
    else array['completed', 'cancelled_by_system']::public.booking_status[] end;
  if p_booking_status <> all (v_statuses) then
    perform private.invalid_input('booking_status', 'decision');
  end if;
  perform private.check_transition('bookings', 'disputed', p_booking_status::text); -- BK-14

  select coalesce(jsonb_agg(jsonb_build_object('event_id', r.id, 'decision', case
      when p_decision in ('uphold') or (p_decision = 'passenger_absent' and r.role = 'passenger')
        or (p_decision = 'driver_absent' and r.role = 'driver') then 'confirm' else 'void' end) order by r.id),
    '[]'::jsonb)
  into v_expected
  from (select x.id, x.role from public.reliability_events as x
        where x.booking_id = d.booking_id and x.kind = 'no_show' and x.status = 'disputed' order by x.id for update) as r;
  if v_given is distinct from v_expected then
    perform private.invalid_input('marks', 'match');
  end if;

  update public.disputes as x set status = 'decided', decision = p_decision, resolved_by = v_actor, resolved_at = v_now,
    resolution_reason = v_reason
  where x.id = d.id;
  perform private.release_dispute_hold(d.booking_id); -- 03 §3.12: the contest's hold ends; a report's stays
  for v_mark in select (e ->> 'event_id')::bigint as id, e ->> 'decision' as decision
    from jsonb_array_elements(v_expected) as e loop
    update public.reliability_events as r
    set status = case v_mark.decision when 'confirm' then 'confirmed'::public.reliability_status
        else 'voided'::public.reliability_status end,
      resolved_at = v_now, resolved_by = v_actor
    where r.id = v_mark.id;
  end loop;
  -- BK-14: the booking leaves 'disputed' (its seat and stop were settled when the contested state began).
  update public.bookings as b set status = p_booking_status, status_before_dispute = null,
    completed_at = case when p_booking_status = 'completed' then v_now else b.completed_at end,
    cancelled_at = case when p_booking_status = 'cancelled_by_system' then v_now else b.cancelled_at end
  where b.id = d.booking_id;

  -- 06 §9.4: both members get the outcome and the optional message, never the reason; a system contest is "decided".
  v_outcome := case when d.opened_by is null or d.subject not in ('passenger_no_show', 'driver_no_show') then 'decided'
    when p_decision = 'void' then 'accepted' else 'not_accepted' end;
  -- private.emit skips a recipient who blocked the acting member and staff are members: the outcome is sent as the
  -- system's (no acting member), so a block on the moderator never hides it. The claims come back right after.
  v_claims := current_setting('request.jwt.claims', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  for v_user in select distinct u.id from (values (v_booking.passenger_id), (v_driver)) as u (id)
    where u.id is not null order by u.id loop
    perform private.emit('contest.resolved', v_user,
      jsonb_build_object('dispute_id', d.id, 'trip_id', d.trip_id, 'booking_id', d.booking_id,
        'decision', p_decision, 'outcome', v_outcome) || case when v_message is null then '{}'::jsonb
        else jsonb_build_object('message', v_message) end,
      'contest.resolved:' || d.id::text || ':' || v_user::text);
  end loop;

  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);

  perform private.audit(v_actor, 'dispute.resolve', 'dispute', d.id::text,
    jsonb_build_object('subject', d.subject, 'decision', p_decision, 'booking_status', p_booking_status), v_reason);
  if p_booking_status = 'completed' then
    perform private.mark_verified_all(array[v_booking.passenger_id, v_driver], v_now); -- DL-19, 03 §1.8 level 10: last
  end if;
  v_response := jsonb_build_object('id', d.id, 'status', 'decided', 'decision', p_decision, 'resolved_at', v_now,
    'booking_status', p_booking_status, 'marks', v_expected);
  return private.idem_finish(v_actor, p_client_request_id, v_response);
end;
$function$;

revoke all on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer, jsonb,
  text, text, uuid) from public, anon, service_role;
grant execute on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer,
  jsonb, text, text, uuid) to authenticated;
comment on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer, jsonb,
  text, text, uuid) is
  'Decides one open contest (06 §9.4, BK-14): moderator or admin with MFA, a reason of 10 to 500 characters, never a party; decision, booking state and marks fixed together; Verified on a completion; contest.resolved to both; audited as dispute.resolve; idempotent on the client request id; the contest''s hold on the conversation ends unless a report names it; no money before X6. A trip-level late-arrival contest (B38c) takes no booking state (null) and tells the driver only.';
