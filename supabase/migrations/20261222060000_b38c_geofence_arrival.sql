-- B38c part 2a, the geofence source (03 §3.9, §3.10, §4.7 report_arrival; 04 §6.1, §6.2, §6.3; 08 L-2; 02 §6.10.2).
-- Recorded, no money (the refunds are X6's). No coordinate is read or stored: the device sends buckets only.
--
-- report_arrival takes source 'geofence': the driver's phone, inside the live-location task, reports that the car
-- entered the trip's own campus zone. Only a trip-level call on a to_campus trip, only while features.live_location is
-- on, and evidence.dwell_s (the seconds since the entry) is required; the server caps it (arrival.dwell_max_s). The
-- stored event is what the tap's is, with source 'geofence': private.evaluate_late (part 1) already measures A from it.
--
-- The server now flags every event, taps too (03 §3.9): far (dist_bucket le2000 or gt2000), mocked (mocked_seen),
-- teleport (teleport_seen) and offline_late (the device's time more than 30 minutes before the receipt, information
-- only). A device time received more than arrival.client_ts_trust_s after its stamp is not believed: effective_ts is the
-- receipt, so a backdated tap cannot read on time (part 1's MEDIUM). Until part 2b's open_contest, a mark has no
-- remedy for an honest offline driver whose stamp was not believed.
--
-- Also here: arrival_events.late_by_s (set at insert only, as the table is append-only) and the kind 'departed'
-- (04 §6.2, widened only; its writer is the ETA calibration's, later). Expand only. Not here: seats dropped off one by
-- one on a to_campus trip stay unmeasured (part 1's LOW; its own part, in evaluate_late), the 15-minute replacement
-- (T-LATE-5), open_contest for late_arrival and the revival of a voided mark (part 2b).

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
select r.key, r.value::jsonb, r.value_schema::jsonb, 'staff'::public.setting_visibility, true, split_part(r.key, '.', 1),
  'Core', 'settings.' || r.key || '.help'
from (values
  ('arrival.client_ts_trust_s', '120', '{"type":"integer","unit":"seconds","minimum":0}'),
  ('arrival.dwell_max_s', '120', '{"type":"integer","unit":"seconds","minimum":0,"maximum":600}')
) as r (key, value, value_schema);

alter table public.arrival_events add column late_by_s integer;
alter table public.arrival_events add constraint arrival_events_late_by_s_chk check (late_by_s >= 0);
alter table public.arrival_events drop constraint arrival_events_kind_chk;
alter table public.arrival_events add constraint arrival_events_kind_chk check (kind in ('at_pickup', 'boarded',
  'departed', 'absent_marked', 'driver_no_show_reported', 'arrived', 'passenger_confirmed', 'auto_closed',
  'interrupted', 'contest_opened'));

-- 03 §4.7 report_arrival as B38's part 2c wrote it, plus the geofence source, the flags, the device-time rule, the
-- dwell cap, late_by_s on the trip-level event and late_status in the answer. The signature, the grants and the callers are unchanged.
create or replace function public.report_arrival(p_trip_id uuid, p_booking_ids uuid[], p_source text,
  p_client_event_id uuid, p_client_ts timestamptz, p_evidence jsonb default '{}', p_confirm_early boolean default false)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid constant uuid := (select auth.uid());
  v_now constant timestamptz := now();
  v_evidence jsonb := coalesce(p_evidence, '{}'::jsonb);
  v_client_ts timestamptz;
  v_effective timestamptz;
  v_early_ts timestamptz;
  v_flags public.arrival_flag[] := '{}'::public.arrival_flag[];
  v_dwell integer;
  v_floor_s integer;
  v_factor numeric;
  v public.trips;
  v_id uuid;
  v_status public.booking_status;
  v_passenger uuid;
  v_early boolean;
  v_mark public.reliability_events;
  v_completed uuid[] := '{}'::uuid[];
  v_disputed uuid[] := '{}'::uuid[];
  v_verify uuid[] := '{}'::uuid[];
begin
  perform private.assert_not_deleted(v_uid);
  if p_client_event_id is null then
    perform private.invalid_input('client_event_id', 'required');
  end if;
  if p_source is null or p_source not in ('driver_tap', 'geofence') then
    perform private.invalid_input('source', 'allowed');
  end if;
  if jsonb_typeof(v_evidence) <> 'object' or not private.arrival_evidence_ok(v_evidence) then
    perform private.invalid_input('evidence', 'allowed');
  end if;
  if p_source = 'geofence' then
    -- 03 §4.7: the geofence is a trip-level signal, behind the live-location kill switch (the one flag Core reads).
    if not private.feature('live_location') or p_booking_ids is not null then
      perform private.invalid_input('source', 'not_available');
    end if;
    if not (v_evidence ? 'dwell_s') then
      perform private.invalid_input('dwell_s', 'required');
    end if;
  end if;
  if p_booking_ids is not null and (cardinality(p_booking_ids) = 0 or cardinality(p_booking_ids) > 8
      or array_position(p_booking_ids, null) is not null) then
    perform private.invalid_input('booking_ids', 'allowed');
  end if;
  select * into v from public.trips as t where t.id = p_trip_id and t.driver_id = v_uid;
  if not found then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'trip_id')::text, hint = 'errors.not_found';
  end if;

  -- 03 §1.8: the trip, then its bookings in id order.
  perform 1 from public.trips as t where t.id = v.id for update;
  if p_source = 'geofence' and v.direction <> 'to_campus' then
    perform private.invalid_input('source', 'not_available'); -- a from_campus trip ends in drop-offs
  end if;
  if v_now < v.departure_at then
    raise exception using errcode = 'PT409', message = 'too_early',
      detail = json_build_object('opens_at', v.departure_at)::text, hint = 'errors.too_early';
  end if;
  if exists (select 1 from public.arrival_events as e where e.trip_id = v.id
      and e.client_event_id = p_client_event_id) then
    -- A replay: the current state of the seats the call stored an event for.
    select coalesce(array_agg(b.id order by b.id) filter (where b.status = 'completed'), '{}'),
      coalesce(array_agg(b.id order by b.id) filter (where b.status = 'disputed'), '{}')
    into v_completed, v_disputed
    from public.bookings as b
    where b.id in (select e.booking_id from public.arrival_events as e where e.trip_id = v.id
      and e.client_event_id = p_client_event_id and e.kind = 'arrived');
    return jsonb_build_object('completed_booking_ids', to_jsonb(v_completed), 'disputed_booking_ids',
      to_jsonb(v_disputed), 'trip_status', (select t.status from public.trips as t where t.id = v.id),
      'late_status', (select case when t.status in ('arrived', 'completed') then t.late_status::text end
        from public.trips as t where t.id = v.id));
  end if;
  perform private.advance_trip(v.id, v_now);
  select * into v from public.trips as t where t.id = v.id;
  if v.status <> 'in_progress' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('field', 'trip', 'state', v.status, 'allowed', array['in_progress'])::text,
      hint = 'errors.invalid_state';
  end if;
  if p_booking_ids is not null and exists (select 1 from unnest(p_booking_ids) as x (id)
      where not exists (select 1 from public.bookings as b where b.id = x.id and b.trip_id = v.id)) then
    perform private.invalid_input('booking_ids', 'not_on_trip');
  end if;
  perform 1 from public.bookings as b
  where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
  order by b.id for update;

  -- 02 §6.10.2's effective_ts, the device's time never later than the receipt (T-ARR-8), and a device time that
  -- reaches us more than arrival.client_ts_trust_s after its stamp is not believed: it is stored as no device time, so
  -- effective_ts is the receipt and a backdated stamp cannot make an arrival read on time. 03 §3.9's offline_late is
  -- the 30-minute reading of the same gap, information only.
  v_client_ts := case when p_client_ts is null then null
    when v_now - p_client_ts > pg_catalog.make_interval(
      secs => (private.setting('arrival.client_ts_trust_s') #>> '{}')::integer) then null else p_client_ts end;
  v_effective := least(coalesce(v_client_ts, v_now), v_now);
  -- 03 §3.9 too_early reads the device's time as sent: a stamp that is not believed for the lateness cannot turn an early
  -- tap into a plain one (only a null stamp reads as now, as before).
  v_early_ts := least(coalesce(p_client_ts, v_now), v_now);
  -- 03 §3.9 red flags the server sets from the device's evidence (taps too); too_early is added per event below.
  if v_evidence ->> 'dist_bucket' in ('le2000', 'gt2000') then
    v_flags := v_flags || array['far']::public.arrival_flag[];
  end if;
  if coalesce((v_evidence ->> 'mocked_seen')::boolean, false) then
    v_flags := v_flags || array['mocked']::public.arrival_flag[];
  end if;
  if coalesce((v_evidence ->> 'teleport_seen')::boolean, false) then
    v_flags := v_flags || array['teleport']::public.arrival_flag[];
  end if;
  if p_client_ts is not null and v_now - p_client_ts > interval '30 minutes' then
    v_flags := v_flags || array['offline_late']::public.arrival_flag[];
  end if;
  if p_source = 'geofence' then
    -- 04 §6.2: dwell_s is the seconds since the entry, in 10 s steps; the device's claim is capped (a long dwell
    -- would backdate A, up to 600 s) by arrival.dwell_max_s, itself rounded down to a 10 s step.
    v_dwell := least((v_evidence ->> 'dwell_s')::integer,
      (private.setting('arrival.dwell_max_s') #>> '{}')::integer);
    v_evidence := jsonb_set(v_evidence, '{dwell_s}', to_jsonb(v_dwell - v_dwell % 10));
  end if;

  -- 03 §3.9 too_early, checked over every seat the tap stores an event for (the live seats and the driver_no_show
  -- seats whose mark still waits, as the loop below) and, for the trip-level tap, the floor, before anything is
  -- stored.
  v_floor_s := (private.setting('arrival.too_early_floor_s') #>> '{}')::integer;
  v_factor := (private.setting('arrival.too_early_leg_factor') #>> '{}')::numeric;
  v_early := (p_booking_ids is null and v_early_ts < v.departure_at + pg_catalog.make_interval(secs => v_floor_s))
    or exists (select 1 from public.bookings as b
      where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
        and (b.status in ('confirmed', 'boarded') or b.status = 'driver_no_show' and exists (
          select 1 from public.reliability_events as r where r.booking_id = b.id and r.kind = 'no_show'
            and r.role = 'driver' and r.status = 'pending' and r.contest_until > v_now))
        and v_early_ts < v.departure_at
          + pg_catalog.make_interval(secs => greatest(v_floor_s, v_factor * coalesce(b.leg_duration_s, 0))));
  if v_early and not coalesce(p_confirm_early, false) then
    raise exception using errcode = 'PT409', message = 'confirm_early_required',
      detail = json_build_object('field', 'arrival')::text, hint = 'errors.confirm_early_required';
  end if;

  for v_id, v_status, v_passenger, v_early in
    select b.id, b.status, b.passenger_id, v_early_ts < v.departure_at
        + pg_catalog.make_interval(secs => greatest(v_floor_s, v_factor * coalesce(b.leg_duration_s, 0)))
    from public.bookings as b
    where b.trip_id = v.id and (p_booking_ids is null or b.id = any (p_booking_ids))
      and b.status in ('confirmed', 'boarded', 'driver_no_show')
    order by b.id
  loop
    if v_status = 'driver_no_show' then
      -- BK-13: only while the driver's mark still waits; a mark already decided leaves the seat as it is.
      select * into v_mark from public.reliability_events as r
      where r.booking_id = v_id and r.kind = 'no_show' and r.role = 'driver'
      for update;
      if not found or v_mark.status <> 'pending' or v_mark.contest_until <= v_now then
        continue;
      end if;
    end if;
    insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, client_ts,
      received_at, flags, evidence)
    values (v.id, v_id, 'arrived', p_source, v_uid, p_client_event_id, v_client_ts, v_now,
      case when v_early then array['too_early']::public.arrival_flag[] || v_flags else v_flags end, v_evidence);
    if v_status = 'driver_no_show' then
      perform private.open_dispute(v_id, 'conflicting_no_show', null, 'system', null, null, null, v_mark.id, v_now);
      v_disputed := v_disputed || v_id;
    else
      perform private.complete_booking(v_id, p_source::public.arrival_source, v_now);
      v_completed := v_completed || v_id;
      v_verify := v_verify || v_passenger;
      if v_passenger is not null then
        perform private.emit('arrival.recorded', v_passenger, jsonb_build_object('trip_id', v.id, 'booking_id', v_id,
          'campus_id', v.campus_id, 'direction', v.direction), 'arrival.recorded:' || v_id::text);
      end if;
    end if;
  end loop;
  if p_booking_ids is null then
    insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, client_ts,
      received_at, flags, evidence, late_by_s)
    values (v.id, null, 'arrived', p_source, v_uid, p_client_event_id, v_client_ts, v_now,
      case when v_early_ts < v.departure_at + pg_catalog.make_interval(secs => v_floor_s)
        then array['too_early']::public.arrival_flag[] || v_flags else v_flags end, v_evidence,
      case when v.direction = 'to_campus' and v.latest_arrival_at is not null
        then greatest(pg_catalog.floor(extract(epoch from v_effective - v.latest_arrival_at))::integer, 0) end);
  end if;

  v.status := private.arrive_trip(v.id, p_source::public.arrival_source, v_now);
  perform private.broadcast('trip:' || v.id::text, 'trip.updated', jsonb_build_object('trip_id', v.id,
    'edit_seq', v.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = v.id)));
  perform private.mark_verified_all(v_verify, v_now);
  return jsonb_build_object('completed_booking_ids', to_jsonb(v_completed), 'disputed_booking_ids',
    to_jsonb(v_disputed), 'trip_status', v.status,
    'late_status', (select case when t.status in ('arrived', 'completed') then t.late_status::text end
        from public.trips as t where t.id = v.id));
end;
$$;
revoke all on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean)
  from public, anon, service_role;
grant execute on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean) to authenticated;
comment on function public.report_arrival(uuid, uuid[], text, uuid, timestamptz, jsonb, boolean) is
  '03 §4.7 + B38c part 2a: the driver''s « Arrived » (tap or geofence) and « Dropped off »; flags, effective_ts and the late status.';

-- 06 §9.4 Detail as 20261218090000 has it, with one change: a geofence event is the driver's phone's, so its source reads
-- `driver` and not `system` (the moderator must not take the device's claim for the server's). 06 §9.4 wants a label
-- of its own, « on-device geofence »; that is a console string, owed.
create or replace function public.admin_get_dispute(p_dispute_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  d public.disputes;
  v_trip public.trips;
  v_booking public.bookings;
  v_campus text;
  v_here timestamptz;
  v_absent timestamptz;
  v_timeline jsonb;
begin
  select * into d from public.disputes as x where x.id = p_dispute_id;
  -- 06 R-11: a party to the contest does not even learn it exists, and no audit row is written (as admin_get_report).
  if not found or private.is_dispute_party(v_actor, d.opened_by, d.against_user_id, d.trip_id) then
    raise exception using errcode = 'PT404', message = 'not_found',
      detail = json_build_object('field', 'dispute_id')::text, hint = 'errors.not_found';
  end if;
  perform private.audit(v_actor, 'dispute.view', 'dispute', d.id::text, jsonb_build_object('subject', d.subject));
  select * into v_trip from public.trips as t where t.id = d.trip_id;
  select c.code into v_campus from public.campuses as c where c.id = v_trip.campus_id;
  select * into v_booking from public.bookings as b where b.id = d.booking_id;

  -- 03 DL-1: did the driver's « I'm here » come before « Absent »? Null when no « Absent » was marked.
  select min(e.received_at) filter (where e.kind = 'at_pickup'), min(e.received_at) filter (where e.kind = 'absent_marked')
  into v_here, v_absent
  from public.arrival_events as e where e.booking_id = d.booking_id;

  select coalesce(jsonb_agg(z.j order by z.at, z.ord), '[]'::jsonb) into v_timeline
  from (
    select b.confirmed_at as at, 0::bigint as ord,
      jsonb_build_object('kind', 'accepted', 'source', 'system', 'at', b.confirmed_at) as j
    from public.bookings as b where b.id = d.booking_id
    union all
    select b.window_start_at, 1,
      jsonb_build_object('kind', 'promised_pickup', 'source', 'system', 'at', b.window_start_at,
        'window_end_at', b.window_end_at)
    from public.bookings as b where b.id = d.booking_id
    union all
    select v_trip.latest_arrival_at, 2,
      jsonb_build_object('kind', 'promised_arrival', 'source', 'system', 'at', v_trip.latest_arrival_at)
    where v_trip.latest_arrival_at is not null
    union all
    select e.received_at, 10 + e.id,
      jsonb_build_object(
        'kind', e.kind,
        'source', case e.source when 'driver_tap' then 'driver' when 'geofence' then 'driver' when 'passenger_tap' then 'passenger'
          else 'system' end,
        'at', e.received_at,
        'flags', to_jsonb(e.flags),
        -- 02 DM-10: the three buckets only, whatever the column holds; never a coordinate.
        'evidence', (select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb)
                     from jsonb_each(e.evidence) as k where k.key in ('dist_bucket', 'acc_bucket', 'dwell_s')))
    from (select a.* from public.arrival_events as a
          where a.trip_id = d.trip_id and (a.booking_id is null or a.booking_id = d.booking_id)
          order by a.received_at, a.id limit 200) as e
  ) as z;

  return jsonb_build_object(
    'id', d.id,
    'subject', d.subject,
    'status', d.status,
    'decision', d.decision,
    'decision_detail', d.decision_detail,
    'opened_at', d.opened_at,
    'window_ends_at', d.window_ends_at,
    'opened_role', d.opened_role,
    'reason_code', d.reason_code,
    'note', d.note,
    'resolved_at', d.resolved_at,
    'resolved_by', private.console_user_chip(d.resolved_by),
    'resolution_reason', d.resolution_reason,
    'contester', private.console_user_chip(d.opened_by),
    'other_party', private.console_user_chip(d.against_user_id),
    'contester_history', case when d.opened_by is null then null
      else private.console_dispute_history(d.opened_by, d.id) end,
    'other_party_history', case when d.against_user_id is null then null
      else private.console_dispute_history(d.against_user_id, d.id) end,
    'trip', jsonb_build_object('id', v_trip.id, 'direction', v_trip.direction, 'status', v_trip.status,
      'departure_at', v_trip.departure_at, 'latest_arrival_at', v_trip.latest_arrival_at, 'campus_code', v_campus),
    'booking', case when v_booking.id is null then null else jsonb_build_object(
      'id', v_booking.id, 'status', v_booking.status, 'window_start_at', v_booking.window_start_at,
      'window_end_at', v_booking.window_end_at, 'confirmed_at', v_booking.confirmed_at) end,
    'reliability_event', (select jsonb_build_object('kind', r.kind, 'role', r.role, 'status', r.status,
        'created_at', r.created_at, 'contest_until', r.contest_until)
      from public.reliability_events as r where r.id = d.reliability_event_id),
    -- 06 §9.4 Decision: p_marks of admin_resolve_dispute must list exactly these (the booking's disputed no-show marks,
    -- the same set and order that function locks), each answered with {event_id, decision}. The trip role only.
    'pending_marks', coalesce((select jsonb_agg(jsonb_build_object('event_id', r.id, 'role', r.role) order by r.id)
      from public.reliability_events as r
      where r.booking_id = d.booking_id and r.kind = 'no_show' and r.status = 'disputed'), '[]'::jsonb),
    'at_pickup_before_absent', case when v_absent is null then null else coalesce(v_here < v_absent, false) end,
    'timeline', v_timeline,
    'related', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'subject', r.subject, 'status', r.status,
        'decision', r.decision, 'opened_role', r.opened_role) order by r.opened_at, r.id)
      from public.disputes as r where d.booking_id is not null and r.booking_id = d.booking_id and r.id <> d.id),
      '[]'::jsonb));
end;
$$;
revoke all on function public.admin_get_dispute(uuid) from public, anon, service_role;
grant execute on function public.admin_get_dispute(uuid) to authenticated;
comment on function public.admin_get_dispute(uuid) is
  'One contest with its timeline and its pending marks (06 §9.4): moderator or admin with MFA; audited as dispute.view; not_found, and no audit row, for a party to the contest (06 R-11); no e-mail, no member role, no coordinate (evidence buckets only).';
