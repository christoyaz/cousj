-- B40 (06 §9.3, §6.5; 03 §3.17; 02 §6.5.2): a moderator reads the conversation attached to a report
-- (admin_get_report_conversation) and removes one of its messages (admin_remove_message). A removed message is hidden
-- (hidden_at) and keeps its text for the staff read above: 02 says the body is overwritten, but the report's evidence
-- is frozen and may not hold the message, so overwriting could destroy the only copy (decisions log). The member's own
-- policy therefore stops returning hidden rows (audit 17 Dec, F2: a direct select gave the removed text back).

alter policy messages_select on public.messages using (
  hidden_at is null and private.rls_conversation_member(conversation_id));

-- audit_catalogue is replaced whole: main's list (as 20261222410000 left it) plus the two actions of this file.
create or replace function private.audit_catalogue() returns jsonb
language sql immutable set search_path = ''
as $$
  select '{
    "role.grant": {"fields": ["role"], "reason": true},
    "role.revoke": {"fields": ["role"], "reason": true},
    "role.bootstrap": {"fields": ["role"], "reason": true},
    "consent.grant": {"fields": ["purpose"], "reason": false},
    "consent.withdraw": {"fields": ["purpose"], "reason": false},
    "trip.publish": {"fields": ["campus_id", "direction"], "reason": false},
    "trip.edit": {"fields": ["edit_seq", "changed"], "reason": false},
    "booking.create": {"fields": ["trip_id"], "reason": false},
    "report.create": {"fields": ["target_kind"], "reason": false},
    "block.system_cancel": {"fields": ["trip_id", "booking_id"], "reason": false},
    "console.access_denied": {"fields": ["cause"], "reason": false},
    "console.session_start": {"fields": [], "reason": false},
    "user.search": {"fields": ["mode", "query_length", "result_ids"], "reason": false},
    "user.view": {"fields": [], "reason": false},
    "dispute.view": {"fields": ["subject"], "reason": false},
    "dispute.resolve": {"fields": ["subject", "decision", "booking_status"], "reason": true},
    "report.view": {"fields": [], "reason": false},
    "report.assign": {"fields": ["status", "assigned_to"], "reason": false},
    "report.dismiss": {"fields": ["status"], "reason": true},
    "report.escalate": {"fields": ["status"], "reason": true},
    "report.reopen": {"fields": ["status"], "reason": true},
    "moderation.warn": {"fields": ["suggested", "reports"], "reason": true},
    "moderation.suspend": {"fields": ["suggested", "ends_at", "trips_cancelled", "bookings_cancelled", "reports"],
      "reason": true},
    "moderation.ban": {"fields": ["suggested", "trips_cancelled", "bookings_cancelled", "reports"], "reason": true},
    "moderation.lift": {"fields": ["lifts_action_id"], "reason": true},
    "settings.update": {"fields": ["key", "old", "new", "version"], "reason": true},
    "export.requested": {"fields": [], "reason": false},
    "campus.create": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "campus.update": {"fields": ["code", "name", "short_name", "aliases", "address", "active", "sort",
      "reference_point_moved_m", "outline"], "reason": true},
    "place.create": {"fields": ["name", "kind", "locality", "district", "campus"], "reason": true},
    "place.update": {"fields": ["name", "locality", "district", "moved_m"], "reason": true},
    "place.activate": {"fields": ["active"], "reason": true},
    "place.deactivate": {"fields": ["active"], "reason": true},
    "account.deletion_requested": {"fields": ["trips_cancelled", "seats_cancelled", "requests_cancelled"], "reason": false},
    "report.conversation_view": {"fields": [], "reason": true},
    "moderation.remove_message": {"fields": ["content_ref"], "reason": true}
  }'::jsonb
$$;

-- 06 §9.3 "View full conversation": the newest 500 messages of the attached thread, oldest first, removed ones with
-- their text and marked. A reason, 20 calls an hour (06 §6.5) and one audit row each time; a party to the report gets
-- not_found, as from admin_get_report (06 R-11).
create function public.admin_get_report_conversation(p_report_id uuid, p_reason text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_reason constant text := private.require_reason(p_reason);
  v_report public.reports;
  v_count bigint;
  v_messages jsonb;
begin
  select r.* into v_report from public.reports as r where r.id = p_report_id;
  if not found or private.is_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id) then
    perform private.not_found('report_id');
  end if;
  if v_report.conversation_id is null then
    raise exception using errcode = 'PT409', message = 'conversation_not_attached',
      hint = 'errors.conversation_not_attached';
  end if;
  perform private.rl_hit('admin_get_report_conversation', v_actor::text, 20, interval '1 hour');

  select count(*) into v_count from public.messages as m where m.conversation_id = v_report.conversation_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id,
      'sender', case when x.sender_id is null then 'system'
        when x.sender_id = v_report.target_user_id then 'target'
        when x.sender_id = v_report.reporter_id then 'reporter' else 'other' end,
      'kind', x.kind, 'body', x.body, 'quick_reply_code', x.quick_reply_code, 'sent_at', x.created_at,
      'removed', x.hidden_at is not null) order by x.id), '[]'::jsonb)
  into v_messages
  from (select m.* from public.messages as m where m.conversation_id = v_report.conversation_id
        order by m.id desc limit 500) as x;

  perform private.audit(v_actor, 'report.conversation_view', 'report', v_report.id::text, '{}'::jsonb, v_reason);
  return jsonb_build_object('messages', v_messages, 'truncated', v_count > 500);
end;
$$;
revoke all on function public.admin_get_report_conversation(uuid, text) from public, anon, service_role;
grant execute on function public.admin_get_report_conversation(uuid, text) to authenticated;
comment on function public.admin_get_report_conversation(uuid, text) is
  'The conversation attached to a report (06 §9.3): moderator or admin with MFA, a reason, 20 calls an hour, never a party to the report; audited report.conversation_view.';

-- 06 §9.3 "Remove message": hides one member message of the report's own thread, records a remove_content action and
-- tells its author (content.removed). The report stays as it is: the decision on it is taken apart. Who may act is as
-- for the other decisions: the report taken (in_review, or escalated for an admin), no party, and an admin where the
-- report is about, or the message was written by, a staff member (06 §5.3).
create function public.admin_remove_message(
  p_report_id uuid, p_message_id bigint, p_reason text, p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
  v_reason constant text := private.require_reason(p_reason);
  v_report public.reports;
  v_message public.messages;
  v_response jsonb;
  v_action uuid;
begin
  v_response := private.idem_begin(v_actor, 'admin_remove_message', p_client_request_id,
    jsonb_build_object('report_id', p_report_id, 'message_id', p_message_id, 'reason', v_reason));
  if v_response is not null then
    return v_response;
  end if;
  select r.* into v_report from public.reports as r where r.id = p_report_id for update;
  if not found then
    perform private.not_found('report_id');
  end if;
  perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
  if v_report.status not in ('in_review', 'escalated') then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
      hint = 'errors.invalid_state';
  end if;
  if not v_admin and (v_report.status = 'escalated'
      or exists (select 1 from public.user_roles as ur where ur.user_id = v_report.target_user_id)) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if v_report.conversation_id is null then
    raise exception using errcode = 'PT409', message = 'conversation_not_attached',
      hint = 'errors.conversation_not_attached';
  end if;

  select m.* into v_message from public.messages as m
  where m.id = p_message_id and m.conversation_id = v_report.conversation_id for update;
  if not found then
    perform private.not_found('message_id');
  end if;
  if v_message.sender_id is null then
    perform private.invalid_input('message_id', 'member_message');
  end if;
  if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = v_message.sender_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;
  if v_message.hidden_at is not null then
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', 'removed', 'allowed', array['visible'])::text, hint = 'errors.invalid_state';
  end if;

  update public.messages as m set hidden_at = now() where m.id = v_message.id;
  insert into public.moderation_actions (target_user_id, moderator_id, action, content_kind, content_ref, report_ids,
    reason, client_request_id)
  values (v_message.sender_id, v_actor, 'remove_content', 'message', v_message.id::text, array[v_report.id], v_reason,
    p_client_request_id)
  returning id into v_action;
  perform private.audit(v_actor, 'moderation.remove_message', 'report', v_report.id::text,
    jsonb_build_object('content_ref', jsonb_build_array(null, v_message.id)), v_reason);
  perform private.sanction_notify('content.removed', v_message.sender_id, jsonb_build_object('action_id', v_action),
    'content.removed:' || v_action::text);
  return private.idem_finish(v_actor, p_client_request_id,
    jsonb_build_object('action_id', v_action, 'message_id', v_message.id));
end;
$$;
revoke all on function public.admin_remove_message(uuid, bigint, text, uuid) from public, anon, service_role;
grant execute on function public.admin_remove_message(uuid, bigint, text, uuid) to authenticated;
comment on function public.admin_remove_message(uuid, bigint, text, uuid) is
  'Removes a message of a report''s conversation (06 §9.3): moderator or admin with MFA, a reason, never a party to the report; hidden from both members, kept for staff; audited moderation.remove_message.';

-- 08 §20.10, Law 81 Art. 99: the reporter's export names this read too. export_data is 20261222120000's, word for word
-- but for the report branch of staff_access.
create or replace function private.export_data(p_uid uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'format', 'cousj-export/1',
    'generated_at', now(),
    -- 02 §6.1.1, §6.1.2: the profile and the private part. The e-mail is the one the identity provider gave at
    -- the latest sign-in (02 §6.1.3); the Verified mark's date is the member's own (OQ-ST-24).
    'account', (
      select jsonb_build_object(
        'first_name', p.first_name,
        'last_name', p.last_name,
        'email', (select l.email from private.identity_links as l where l.user_id = p.id
          order by l.last_sso_at desc nulls last limit 1),
        'faculty_code', p.faculty_code,
        'home_campus_code', (select c.code from public.campuses as c where c.id = p.home_campus_id),
        'verified_at', p.verified_at,
        'account_status', pp.account_status,
        'suspended_until', pp.suspended_until,
        'status_changed_at', pp.status_changed_at,
        'onboarded_at', pp.onboarded_at,
        'locale', pp.locale,
        'accept_invites', pp.accept_invites,
        'deletion_requested_at', pp.deletion_requested_at,
        'created_at', pp.created_at,
        'updated_at', pp.updated_at)
      from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
      where p.id = p_uid),
    -- Staff roles the member holds (user_roles.role, granted_at); who granted them and why stay with the admins.
    'staff_roles', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'granted_at', r.granted_at)
        order by r.granted_at, r.role), '[]')
      from public.user_roles as r where r.user_id = p_uid),
    'attestations', (
      select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'text_version', a.text_version,
          'attested_at', a.attested_at, 'valid_until', a.valid_until, 'withdrawn_at', a.withdrawn_at)
        order by a.attested_at, a.id), '[]')
      from public.attestations as a where a.user_id = p_uid),
    'consents', (
      select coalesce(jsonb_agg(jsonb_build_object('purpose', c.purpose, 'action', c.action,
          'text_version', c.text_version, 'source', c.source, 'at', c.created_at)
        order by c.created_at, c.id), '[]')
      from public.consents as c where c.user_id = p_uid),
    -- Who the member blocked is not listed: it would name another member. The count and the dates are the
    -- member's own.
    'blocks', (
      select coalesce(jsonb_agg(jsonb_build_object('at', b.created_at) order by b.created_at), '[]')
      from public.blocks as b where b.blocker_id = p_uid),
    -- Trips as the driver, with their stops of the driver and the campus; the passengers' stops stay out.
    'trips', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'trip_id', t.id,
          'series_id', t.series_id,
          'occurrence_date', t.occurrence_date,
          'campus_code', c.code,
          'direction', t.direction,
          'start_label', t.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(t.home_pin::extensions.geometry), extensions.st_y(t.home_pin::extensions.geometry)),
          'departure_at', t.departure_at,
          'latest_arrival_at', t.latest_arrival_at,
          'planned_arrival_at', t.planned_arrival_at,
          'seats_total', t.seats_total,
          'seats_booked', t.seats_booked,
          'status', t.status,
          'route_distance_m', t.route_distance_m,
          'route_duration_s', t.route_duration_s,
          'notes', t.notes,
          'boarding_at', t.boarding_at,
          'started_at', t.started_at,
          'driver_started_at', t.driver_started_at,
          'arrived_at', t.arrived_at,
          'completed_at', t.completed_at,
          'arrival_source', t.arrival_source,
          'late_status', t.late_status,
          'late_by_s', t.late_by_s,
          'cancelled_at', t.cancelled_at,
          'cancel_reason_code', t.cancel_reason_code,
          'cancel_reason_text', t.cancel_reason_text,
          'late_cancel', t.late_cancel,
          'created_at', t.created_at,
          'updated_at', t.updated_at,
          'stops', (
            select coalesce(jsonb_agg(jsonb_build_object('seq', s.seq, 'kind', s.kind, 'label', s.label,
                'point', case when s.point is not null then jsonb_build_array(
                  extensions.st_x(s.point::extensions.geometry), extensions.st_y(s.point::extensions.geometry)) end,
                'planned_eta_at', s.planned_eta_at, 'status', s.status) order by s.seq), '[]')
            from public.trip_stops as s
            where s.trip_id = t.id and (s.kind in ('origin', 'destination') or s.owner_id = p_uid)),
          'changes', (
            select coalesce(jsonb_agg(jsonb_build_object('edit_seq', ch.edit_seq, 'fields', ch.fields,
                'at', ch.created_at) order by ch.edit_seq), '[]')
            from public.trip_changes as ch where ch.trip_id = t.id))
        order by t.departure_at, t.id), '[]')
      from public.trips as t join public.campuses as c on c.id = t.campus_id
      where t.driver_id = p_uid),
    'trip_series', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'series_id', s.id,
          'campus_code', c.code,
          'direction', s.direction,
          'start_label', s.home_label,
          'start_point', jsonb_build_array(
            extensions.st_x(s.home_pin::extensions.geometry), extensions.st_y(s.home_pin::extensions.geometry)),
          'weekdays', s.weekdays,
          'local_departure_time', s.local_departure_time,
          'local_latest_arrival_time', s.local_latest_arrival_time,
          'tz', s.tz,
          'seats_total', s.seats_total,
          'notes', s.notes,
          'starts_on', s.starts_on,
          'ends_on', s.ends_on,
          'skip_holidays', s.skip_holidays,
          'status', s.status,
          'paused_until', s.paused_until,
          'ended_at', s.ended_at,
          'created_at', s.created_at,
          'updated_at', s.updated_at,
          'exceptions', (
            select coalesce(jsonb_agg(jsonb_build_object('local_date', x.local_date, 'kind', x.kind)
              order by x.local_date, x.id), '[]')
            from public.trip_series_exceptions as x where x.series_id = s.id))
        order by s.created_at, s.id), '[]')
      from public.trip_series as s join public.campuses as c on c.id = s.campus_id
      where s.driver_id = p_uid),
    -- The sharing sessions of the member's trips: when, under which notice, how they ended. Never a position.
    'live_sessions', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', l.trip_id, 'consent_version', l.consent_version,
          'started_at', l.started_at, 'expires_at', l.expires_at, 'ended_at', l.ended_at,
          'end_reason', l.end_reason) order by l.started_at, l.id), '[]')
      from public.live_sessions as l where l.driver_id = p_uid),
    -- Requests and invites as the passenger, each with its trip's campus, direction and time; the driver is not named.
    'requests', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'request_id', r.id,
          'kind', r.kind,
          'scope', r.scope,
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'pickup_label', r.pickup_label,
          'pickup_point', case when r.pickup_point is not null then jsonb_build_array(
            extensions.st_x(r.pickup_point::extensions.geometry), extensions.st_y(r.pickup_point::extensions.geometry)) end,
          'note', r.note,
          'status', r.status,
          'closed_reason', r.closed_reason,
          'expires_at', r.expires_at,
          'decided_at', r.decided_at,
          'booking_id', r.booking_id,
          'passenger_request_id', r.passenger_request_id,
          'created_at', r.created_at,
          'updated_at', r.updated_at)
        order by r.created_at, r.id), '[]')
      from public.ride_requests as r
      join public.trips as t on t.id = r.trip_id
      join public.campuses as c on c.id = t.campus_id
      where r.passenger_id = p_uid),
    -- The member's own "I need a ride" pins.
    'pins', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'pin_id', q.id,
          'campus_code', c.code,
          'direction', q.direction,
          'pin_label', q.pin_label,
          'pin_point', jsonb_build_array(
            extensions.st_x(q.pin::extensions.geometry), extensions.st_y(q.pin::extensions.geometry)),
          'time_kind', q.time_kind,
          'local_date', q.local_date,
          'local_time', q.local_time,
          'needed_at', q.needed_at,
          'note', q.note,
          'status', q.status,
          'matched_booking_id', q.matched_booking_id,
          'expires_at', q.expires_at,
          'created_at', q.created_at,
          'updated_at', q.updated_at)
        order by q.created_at, q.id), '[]')
      from public.passenger_requests as q join public.campuses as c on c.id = q.campus_id
      where q.passenger_id = p_uid),
    -- Bookings as the passenger. The driver is not named, and the driver's reason for a cancellation stays out.
    'bookings', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'booking_id', b.id,
          'status', b.status,
          'trip', jsonb_build_object('trip_id', t.id, 'campus_code', c.code, 'direction', t.direction,
            'departure_at', t.departure_at),
          'ride_request_id', b.ride_request_id,
          'pickup_label', b.pickup_label,
          'pickup_offset_s', b.pickup_offset_s,
          'window_start_at', b.window_start_at,
          'window_end_at', b.window_end_at,
          'confirmed_at', b.confirmed_at,
          'free_cancel_until', b.free_cancel_until,
          'at_pickup_at', b.at_pickup_at,
          'boarded_at', b.boarded_at,
          'completed_at', b.completed_at,
          'arrival_source', b.arrival_source,
          'late_by_s', b.late_by_s,
          'absent_marked_at', b.absent_marked_at,
          'driver_no_show_reported_at', b.driver_no_show_reported_at,
          'cancelled_at', b.cancelled_at,
          'cancel_reason_code', b.cancel_reason_code,
          'cancel_reason_text', case when b.status = 'cancelled_by_passenger' then b.cancel_reason_text end,
          'late_cancel', b.late_cancel,
          'created_at', b.created_at,
          'updated_at', b.updated_at)
        order by b.created_at, b.id), '[]')
      from public.bookings as b
      join public.trips as t on t.id = b.trip_id
      join public.campuses as c on c.id = t.campus_id
      where b.passenger_id = p_uid),
    -- The member's own arrival taps and detections, as the driver or as a passenger.
    'arrival_events', (
      select coalesce(jsonb_agg(jsonb_build_object('trip_id', e.trip_id, 'booking_id', e.booking_id,
          'kind', e.kind, 'source', e.source, 'client_ts', e.client_ts, 'received_at', e.received_at,
          'effective_ts', e.effective_ts, 'late_by_s', e.late_by_s, 'flags', e.flags, 'evidence', e.evidence)
        order by e.received_at, e.id), '[]')
      from public.arrival_events as e where e.actor_id = p_uid),
    -- Both sides' messages of the member's own conversations (08 §20.10); the other member is not named. As in the
    -- app, a conversation past its purge date is gone (a held one would show that a report exists), and a message the
    -- other member sent and a moderator hid stays out. The close and read-only dates are not shown: a block sets
    -- them, and they would say who blocked whom.
    'conversations', (
      select coalesce(jsonb_agg(jsonb_build_object(
          'conversation_id', v.id,
          'trip_id', v.trip_id,
          'booking_id', v.booking_id,
          'as', case when v.driver_id = p_uid then 'driver' else 'passenger' end,
          'opened_at', v.opened_at,
          'messages', (
            select coalesce(jsonb_agg(jsonb_build_object('mine', coalesce(m.sender_id = p_uid, false), 'kind', m.kind,
                'body', m.body, 'quick_reply_code', m.quick_reply_code, 'hidden_at', m.hidden_at,
                'at', m.created_at) order by m.created_at, m.id), '[]')
            from public.messages as m
            where m.conversation_id = v.id and (m.sender_id = p_uid or m.hidden_at is null)))
        order by v.opened_at, v.id), '[]')
      from public.conversations as v
      where p_uid in (v.driver_id, v.passenger_id) and v.purge_after > now()),
    -- The last 90 days of the inbox, with the context cut to the member's own ids, instants and codes.
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object('type', n.type, 'ctx', private.export_notification_ctx(n.ctx), 'read_at', n.read_at,
          'at', n.created_at) order by n.created_at, n.id), '[]')
      from public.notifications as n
      where n.user_id = p_uid and n.created_at > now() - interval '90 days'),
    -- The member's marks (no-shows, late cancellations, late arrivals), without who resolved them.
    'reliability_events', (
      select coalesce(jsonb_agg(jsonb_build_object('role', r.role, 'kind', r.kind, 'trip_id', r.trip_id,
          'booking_id', r.booking_id, 'lead_s', r.lead_s, 'minutes_late', r.minutes_late,
          'reason_text', r.reason_text, 'status', r.status, 'contest_until', r.contest_until,
          'resolved_at', r.resolved_at, 'at', r.created_at) order by r.created_at, r.id), '[]')
      from public.reliability_events as r where r.user_id = p_uid),
    -- Contests the member is a party to. The opener's note is the opener's: the other side, and a contest the system
    -- opened, do not get it.
    'disputes', (
      select coalesce(jsonb_agg(jsonb_build_object('dispute_id', d.id, 'subject', d.subject,
          'trip_id', d.trip_id, 'booking_id', d.booking_id,
          'as', case when d.opened_by = p_uid then 'opener' when d.against_user_id = p_uid then 'against'
            else 'party' end,
          'reason_code', d.reason_code,
          'note', case when d.opened_by = p_uid then d.note end,
          'status', d.status, 'decision', d.decision, 'decision_detail', d.decision_detail,
          'window_ends_at', d.window_ends_at, 'resolved_at', d.resolved_at, 'opened_at', d.opened_at)
        order by d.opened_at, d.id), '[]')
      from private.export_disputes(p_uid) as d),
    -- Reports the member filed, with their status only (08 §20.10): never the note, the evidence or the staff.
    'reports_filed', (
      select coalesce(jsonb_agg(jsonb_build_object('report_id', r.id, 'target_kind', r.target_kind,
          'category', r.category, 'status', r.status, 'at', r.created_at, 'closed_at', r.closed_at)
        order by r.created_at, r.id), '[]')
      from public.reports as r where r.reporter_id = p_uid),
    -- Actions taken against the member: what 02 §6.7.3 grants the target, without the reason, the moderator or
    -- the report ids.
    'moderation_actions', (
      select coalesce(jsonb_agg(jsonb_build_object('action', a.action, 'suspend_days', a.suspend_days,
          'starts_at', a.starts_at, 'ends_at', a.ends_at, 'content_kind', a.content_kind,
          'user_message', a.user_message, 'at', a.created_at) order by a.created_at, a.id), '[]')
      from public.moderation_actions as a where a.target_user_id = p_uid),
    -- "Who accessed my data" (Law 81 Art. 99; 08 §20.10): each staff read of the member's page, a staff search
    -- that listed the member, and each staff read of a contest the member is in or of a report the member filed,
    -- with the time, the staff role (moderator or admin) and the stated reason; never the staff member's name or
    -- id. A new read code in the audit catalogue is added here, on purpose.
    'staff_access', (
      select coalesce(jsonb_agg(jsonb_build_object('at', a.at, 'role', a.actor_kind, 'action', a.action,
          'reason', a.reason) order by a.at, a.id), '[]')
      from (
        select x.* from private.audit_log as x
        where x.entity = 'user' and x.entity_id = p_uid::text and x.action = 'user.view'
        union all
        select x.* from private.audit_log as x
        where x.entity = 'search' and x.action = 'user.search' and x.diff -> 'result_ids' ? p_uid::text
        union all
        select x.* from private.audit_log as x
        where x.entity = 'dispute' and x.action = 'dispute.view'
          and x.entity_id in (select d.id::text from private.export_disputes(p_uid) as d)
        union all
        select x.* from private.audit_log as x
        where x.entity = 'report' and x.action in ('report.view', 'report.conversation_view')
          and x.entity_id in (select r.id::text from public.reports as r where r.reporter_id = p_uid)
      ) as a
      where a.actor_kind in ('moderator', 'admin'))
  )
$$;
