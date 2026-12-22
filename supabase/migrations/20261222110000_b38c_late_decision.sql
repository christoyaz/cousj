-- B38c part 2b-2, a staff member decides a late-arrival contest (03 §3.12 Resolution; 06 §9.4; DS-10).
-- admin_resolve_dispute: a trip-level late_arrival contest takes decision uphold (the mark is confirmed) or void (the
-- mark is voided), no booking state (p_booking_status must be null: no booking is frozen), and the marks must list
-- exactly the disputed mark. Only the driver is told (contest.resolved, outcome accepted when voided). admin_get_dispute
-- lists that disputed mark in pending_marks and its minutes_late. Both are main's bodies with these lines changed and
-- nothing else; the console's Decide panel and its client come next (the panel hides itself on a contest with no
-- booking). Recorded, no money: the refunds are X6's.

-- Decides the trip-level late-arrival contest: the caller (admin_resolve_dispute) has checked the staff role, the
-- reason, the message, the idempotency and that the staff member is no party. uphold confirms the mark, void voids it;
-- p_marks (normalised) must list exactly the disputed mark with the matching answer. The driver is told.
create function private.resolve_late_contest(p_actor uuid, p_now timestamptz, p_dispute_id uuid, p_trip_id uuid,
  p_decision public.dispute_decision, p_marks jsonb, p_reason text, p_message text) returns jsonb
language plpgsql volatile set search_path = ''
as $$
declare
  d public.disputes;
  v_driver uuid;
  v_expected jsonb;
  v_claims text;
begin
  perform 1 from public.trips as t where t.id = p_trip_id for update;
  select * into d from public.disputes as x where x.id = p_dispute_id for update;
  if d.status <> 'open' then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', d.status, 'booking', 'none')::text, hint = 'errors.invalid_state';
  end if;
  if p_decision::text <> all (array['uphold', 'void']) then
    perform private.invalid_input('decision', 'subject');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('event_id', r.id, 'decision',
      case p_decision when 'uphold' then 'confirm' else 'void' end) order by r.id), '[]'::jsonb)
  into v_expected
  from (select x.id from public.reliability_events as x
        where x.id = d.reliability_event_id and x.status = 'disputed' for update) as r;
  if p_marks is distinct from v_expected then
    perform private.invalid_input('marks', 'match');
  end if;

  update public.disputes as x set status = 'decided', decision = p_decision, resolved_by = p_actor,
    resolved_at = p_now, resolution_reason = p_reason
  where x.id = d.id;
  update public.reliability_events as r
  set status = case p_decision when 'uphold' then 'confirmed'::public.reliability_status
      else 'voided'::public.reliability_status end,
    resolved_at = p_now, resolved_by = p_actor
  where r.id = d.reliability_event_id and r.status = 'disputed';

  -- Sent as the system's (no acting member), so a block on the moderator never hides it; the claims come back after.
  select t.driver_id into v_driver from public.trips as t where t.id = d.trip_id;
  if v_driver is not null then
    v_claims := current_setting('request.jwt.claims', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    perform private.emit('contest.resolved', v_driver,
      jsonb_build_object('dispute_id', d.id, 'trip_id', d.trip_id, 'decision', p_decision,
        'outcome', case p_decision when 'void' then 'accepted' else 'not_accepted' end)
        || case when p_message is null then '{}'::jsonb else jsonb_build_object('message', p_message) end,
      'contest.resolved:' || d.id::text || ':' || v_driver::text);
    perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
  end if;
  perform private.audit(p_actor, 'dispute.resolve', 'dispute', d.id::text,
    jsonb_build_object('subject', d.subject, 'decision', p_decision, 'booking_status', null), p_reason);
  return jsonb_build_object('id', d.id, 'status', 'decided', 'decision', p_decision, 'resolved_at', p_now,
    'booking_status', null, 'marks', v_expected);
end;
$$;
revoke all on function private.resolve_late_contest(uuid, timestamptz, uuid, uuid, public.dispute_decision, jsonb,
  text, text) from public, anon, authenticated, service_role;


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
        'created_at', r.created_at, 'contest_until', r.contest_until, 'minutes_late', r.minutes_late)
      from public.reliability_events as r where r.id = d.reliability_event_id),
    -- 06 §9.4 Decision: p_marks of admin_resolve_dispute must list exactly these (the booking's disputed no-show marks,
    -- the same set and order that function locks), each answered with {event_id, decision}. The trip role only.
    -- A trip-level late-arrival contest lists its own disputed mark (B38c part 2b).
    'pending_marks', coalesce((select jsonb_agg(jsonb_build_object('event_id', r.id, 'role', r.role) order by r.id)
      from public.reliability_events as r
      where r.status = 'disputed' and (r.booking_id = d.booking_id and r.kind = 'no_show'
        or d.subject = 'late_arrival' and r.id = d.reliability_event_id)), '[]'::jsonb),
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


revoke all on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer, jsonb,
  text, text, uuid) from public, anon, service_role;
grant execute on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer,
  jsonb, text, text, uuid) to authenticated;
comment on function public.admin_resolve_dispute(uuid, public.dispute_decision, public.booking_status, integer, jsonb,
  text, text, uuid) is
  'Decides one open contest (06 §9.4, BK-14): moderator or admin with MFA, a reason of 10 to 500 characters, never a party; decision, booking state and marks fixed together; Verified on a completion; contest.resolved to both; audited as dispute.resolve; idempotent on the client request id; the contest''s hold on the conversation ends unless a report names it; no money before X6. A trip-level late-arrival contest (B38c) takes no booking state (null) and tells the driver only.';
