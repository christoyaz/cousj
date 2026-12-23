-- B40 (06 §9.3; 03 §3.1 TR-5): a moderator cancels a trip for safety (admin_security_cancel). One trip not yet started,
-- or with scope series_future every such occurrence of its series, which then ends. Bookings are cancelled by the system
-- for 'moderation' with no fee and no reliability mark, pending requests are cancelled, the passengers and the driver get
-- trip.security_cancelled, and one security_cancel action (no target member, 02 §6.7.3) records it. A report named with
-- it must be about that driver or one of those trips and taken; its own decision stays apart (decisions log).

-- audit_catalogue is replaced whole: main's list plus part 2's actions plus trip.security_cancel.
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
    "moderation.remove_message": {"fields": ["content_ref"], "reason": true},
    "trip.security_cancel": {"fields": ["status", "reports"], "reason": true}
  }'::jsonb
$$;

create function public.admin_security_cancel(
  p_trip_id uuid, p_scope text, p_reason text, p_user_message text default null, p_report_ids uuid[] default '{}',
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_admin constant boolean := private.has_role(v_actor, 'admin');
  v_reason constant text := private.require_reason(p_reason);
  v_now constant timestamptz := now();
  v_reports constant uuid[] := (select coalesce(array_agg(distinct x order by x), '{}')
    from unnest(coalesce(p_report_ids, '{}')) as x where x is not null);
  v_response jsonb;
  v_trip public.trips;
  v_one public.trips;
  v_report public.reports;
  v_ids uuid[];
  v_found integer := 0;
  v_bookings integer := 0;
  v_requests integer := 0;
  v_id uuid;
  v_who uuid;
  v_ctx jsonb;
  v_action uuid;
begin
  if p_scope is null or p_scope not in ('occurrence', 'series_future') then
    perform private.invalid_input('scope', 'allowed');
  end if;
  if p_user_message is not null and not private.is_clean_text(p_user_message, 300) then
    perform private.invalid_input('user_message', 'clean_text_300');
  end if;
  if cardinality(v_reports) > 20 then
    perform private.invalid_input('report_ids', 'max_20');
  end if;
  v_response := private.idem_begin(v_actor, 'admin_security_cancel', p_client_request_id, jsonb_build_object(
    'trip_id', p_trip_id, 'scope', p_scope, 'reason', v_reason, 'user_message', p_user_message, 'report_ids', v_reports));
  if v_response is not null then
    return v_response;
  end if;

  select t.* into v_trip from public.trips as t where t.id = p_trip_id;
  if not found then
    perform private.not_found('trip_id');
  end if;
  -- 06 §5.3: never one's own trip or a trip one rides; a staff member's trip is an admin's.
  if v_trip.driver_id = v_actor then
    raise exception using errcode = 'PT403', message = 'self_action_forbidden', hint = 'errors.self_action_forbidden';
  end if;
  if p_scope = 'series_future' and v_trip.series_id is null then
    perform private.invalid_input('scope', 'not_a_series');
  end if;
  if not v_admin and exists (select 1 from public.user_roles as ur where ur.user_id = v_trip.driver_id) then
    raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
  end if;

  -- The named reports first, as admin_apply_sanction locks them before the series and trips (no deadlock between them).
  perform 1 from public.reports as r where r.id = any (v_reports) order by r.id for update;

  -- 03 §1.8: the series (2), then the trips (3) in ascending id, then their passengers (4), requests (5), bookings (6).
  if p_scope = 'series_future' then
    -- NO KEY UPDATE: cancel_trip, holding a trip of the series, re-checks the foreign key to this row (KEY SHARE).
    perform 1 from public.trip_series as s where s.id = v_trip.series_id for no key update;
    perform 1 from public.trips as t where t.series_id = v_trip.series_id order by t.id for update;
    select coalesce(array_agg(t.id order by t.id), '{}') into v_ids from public.trips as t
    where t.series_id = v_trip.series_id and t.status in ('scheduled', 'boarding');
  else
    select t.* into v_one from public.trips as t where t.id = v_trip.id for update;
    v_ids := case when v_one.status in ('scheduled', 'boarding') then array[v_one.id] else '{}' end;
  end if;
  -- series_future may still end a series with no coming occurrence: it would otherwise make new ones.
  if cardinality(v_ids) = 0 and not (p_scope = 'series_future' and exists (select 1 from public.trip_series as s
      where s.id = v_trip.series_id and s.status in ('active', 'paused'))) then
    select t.* into v_one from public.trips as t where t.id = v_trip.id;
    raise exception using errcode = 'PT409', message = 'invalid_state',
      detail = json_build_object('state', v_one.status, 'allowed', array['scheduled', 'boarding'])::text,
      hint = 'errors.invalid_state';
  end if;
  if exists (select 1 from public.bookings as b where b.trip_id = any (v_ids) and b.passenger_id = v_actor
      and b.status in ('confirmed', 'boarded'))
    or exists (select 1 from public.ride_requests as r where r.trip_id = any (v_ids) and r.passenger_id = v_actor
      and r.status = 'pending') then
    raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
  end if;

  -- 06 §5.3: nor a driver the actor reported or rode with lately, nor a trip the actor filed a report about.
  if v_trip.driver_id is not null and private.sanction_involved(v_actor, v_trip.driver_id, v_now)
      or exists (select 1 from public.reports as r where r.reporter_id = v_actor and r.trip_id = any (v_ids)) then
    raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
  end if;

  for v_report in select r.* from public.reports as r where r.id = any (v_reports) order by r.id loop
    v_found := v_found + 1;
    if v_report.target_user_id is distinct from v_trip.driver_id and not coalesce(v_report.trip_id = any (v_ids), false) then
      perform private.invalid_input('report_ids', 'target');
    end if;
    perform private.refuse_report_party(v_actor, v_report.reporter_id, v_report.target_user_id, v_report.trip_id);
    if v_report.status not in ('in_review', 'escalated') then
      raise exception using errcode = 'PT409', message = 'invalid_state',
        detail = json_build_object('state', v_report.status, 'allowed', array['in_review', 'escalated'])::text,
        hint = 'errors.invalid_state';
    end if;
    if v_report.status = 'escalated' and not v_admin then
      raise exception using errcode = 'PT403', message = 'forbidden', hint = 'errors.forbidden';
    end if;
  end loop;
  if v_found <> cardinality(v_reports) then
    perform private.not_found('report_ids');
  end if;

  for v_who in
    select distinct b.passenger_id from public.bookings as b
    where b.trip_id = any (v_ids) and b.status in ('confirmed', 'boarded') and b.passenger_id is not null order by 1
  loop
    perform pg_catalog.pg_advisory_xact_lock(private.lock_key('user', v_who));
  end loop;
  perform 1 from public.ride_requests as r where r.trip_id = any (v_ids) and r.status = 'pending' order by r.id for update;
  perform 1 from public.bookings as b where b.trip_id = any (v_ids) and b.status in ('confirmed', 'boarded')
    order by b.id for update;

  for v_one in select t.* from public.trips as t where t.id = any (v_ids) order by t.id loop
    update public.trips as t set status = 'cancelled', cancelled_at = v_now, cancelled_by = 'system',
      cancel_reason_code = 'moderation', late_cancel = false where t.id = v_one.id;
    v_ctx := jsonb_strip_nulls(jsonb_build_object('trip_id', v_one.id, 'campus_id', v_one.campus_id,
      'direction', v_one.direction, 'departure_at', v_one.departure_at, 'user_message', p_user_message));
    for v_id, v_who in
      select b.id, b.passenger_id from public.bookings as b
      where b.trip_id = v_one.id and b.status in ('confirmed', 'boarded') order by b.id
    loop
      perform private.end_booking(v_id, 'cancelled_by_system', 'moderation', null, false, v_now);
      v_bookings := v_bookings + 1;
      if v_who is not null then
        perform private.sanction_notify('trip.security_cancelled', v_who, v_ctx,
          'trip.security_cancelled:' || v_one.id::text || ':' || v_who::text);
      end if;
    end loop;
    for v_id, v_who in
      select r.id, r.passenger_id from public.ride_requests as r
      where r.trip_id = v_one.id and r.status = 'pending' order by r.id
    loop
      perform private.cancel_request(v_id, 'trip_cancelled', v_now);
      v_requests := v_requests + 1;
      if v_who is not null then
        perform private.sanction_notify('trip.security_cancelled', v_who, v_ctx,
          'trip.security_cancelled:' || v_one.id::text || ':' || v_who::text);
      end if;
    end loop;
    if v_one.driver_id is not null then
      perform private.sanction_notify('trip.security_cancelled', v_one.driver_id, v_ctx,
        'trip.security_cancelled:' || v_one.id::text || ':' || v_one.driver_id::text);
    end if;
    perform private.broadcast('trip:' || v_one.id::text, 'trip.updated', jsonb_build_object('trip_id', v_one.id,
      'edit_seq', v_one.edit_seq, 'route_version', (select t.route_version from public.trips as t where t.id = v_one.id)));
    perform private.audit(v_actor, 'trip.security_cancel', 'trip', v_one.id::text, jsonb_build_object(
      'status', jsonb_build_array(v_one.status, 'cancelled'),
      'reports', jsonb_build_array(null, cardinality(v_reports))), v_reason);
  end loop;
  if cardinality(v_ids) = 0 then
    if v_trip.driver_id is not null then
      perform private.sanction_notify('trip.security_cancelled', v_trip.driver_id, jsonb_strip_nulls(jsonb_build_object(
          'trip_id', v_trip.id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
          'departure_at', v_trip.departure_at, 'user_message', p_user_message)),
        'trip.security_cancelled:series:' || v_trip.series_id::text || ':' || v_trip.driver_id::text);
    end if;
    perform private.audit(v_actor, 'trip.security_cancel', 'trip', v_trip.id::text, jsonb_build_object(
      'status', jsonb_build_array(v_trip.status, v_trip.status),
      'reports', jsonb_build_array(null, cardinality(v_reports))), v_reason);
  end if;
  if p_scope = 'series_future' then
    -- SE-4: an ended series makes no new occurrence.
    update public.trip_series as s set status = 'ended', ended_at = v_now, paused_until = null
    where s.id = v_trip.series_id and s.status in ('active', 'paused');
  end if;

  insert into public.moderation_actions (moderator_id, action, trip_id, report_ids, reason, user_message,
    client_request_id)
  values (v_actor, 'security_cancel', v_trip.id, v_reports, v_reason, p_user_message, p_client_request_id)
  returning id into v_action;
  return private.idem_finish(v_actor, p_client_request_id, jsonb_build_object('action_id', v_action,
    'trips_cancelled', cardinality(v_ids), 'bookings_cancelled', v_bookings, 'requests_cancelled', v_requests));
end;
$$;
revoke all on function public.admin_security_cancel(uuid, text, text, text, uuid[], uuid) from public, anon, service_role;
grant execute on function public.admin_security_cancel(uuid, text, text, text, uuid[], uuid) to authenticated;
comment on function public.admin_security_cancel(uuid, text, text, text, uuid[], uuid) is
  'Cancels a trip, or a series'' coming trips, for safety (06 §9.3): moderator or admin with MFA, a reason, never one''s own trip; no fee or mark; passengers and driver told; audited trip.security_cancel.';
