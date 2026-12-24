-- B40 (06 §9.3; 03 §3.1 TR-5): a moderator cancels a trip for safety (admin_security_cancel). One trip not yet started,
-- or with scope series_future every such occurrence of its series, which then ends. Bookings are cancelled by the system
-- for 'moderation' with no fee and no reliability mark, pending requests are cancelled, the passengers and the driver get
-- trip.security_cancelled, and one security_cancel action (no target member, 02 §6.7.3) records it. A report named with
-- it must be about that driver or one of those trips and taken; its own decision stays apart (decisions log).
-- replaces: public.admin_list_audit 20261224217000

-- The audit catalogue gains the one action, appended to whatever is there.
do $do$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"trip.security_cancel": {"fields": ["status", "reports"], "reason": true}}'::jsonb)::text));
end
$do$;

-- DL-17: the notices of one safety cancel give each recipient one push; each trip keeps its own inbox row. The claims are
-- cleared as private.sanction_notify does, so a block cannot mute the notice.
create function private.security_cancel_notify(p_type text, p_to uuid, p_ctx jsonb, p_key text) returns void
language plpgsql volatile set search_path = ''
as $$
declare
  v_claims constant text := current_setting('request.jwt.claims', true);
begin
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  perform private.emit(p_type, p_to, p_ctx, p_key,
    p_push_key => 'security_cancel:' || pg_catalog.pg_current_xact_id()::text || ':' || p_to::text);
  perform pg_catalog.set_config('request.jwt.claims', coalesce(v_claims, ''), true);
end;
$$;
revoke all on function private.security_cancel_notify(text, uuid, jsonb, text) from public, anon, authenticated, service_role;

create function public.admin_security_cancel(
  p_trip_id uuid, p_scope text, p_reason text, p_user_message text default null, p_report_ids uuid[] default '{}',
  p_client_request_id uuid default null
) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_seat record;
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

  -- admin_apply_sanction takes the driver's series, then the named reports, then the trips: the same order here, so neither
  -- waits on the other in a circle. NO KEY UPDATE: cancel_trip, holding a trip of the series, re-checks the foreign key
  -- to this row (KEY SHARE).
  if p_scope = 'series_future' then
    perform 1 from public.trip_series as s where s.id = v_trip.series_id for no key update;
  end if;
  perform 1 from public.reports as r where r.id = any (v_reports) order by r.id for update;

  -- 03 §1.8: then the trips (3) in ascending id, their passengers (4), requests (5), bookings (6).
  if p_scope = 'series_future' then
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
      and r.status = 'pending')
    or (p_scope = 'series_future' and exists (select 1 from public.series_bookings as sb
      where sb.series_id = v_trip.series_id and sb.passenger_id = v_actor and sb.status in ('active', 'paused'))) then
    raise exception using errcode = 'PT403', message = 'involved_party', hint = 'errors.involved_party';
  end if;

  -- 06 §5.3: nor a driver the actor reported or rode with lately, nor a trip the actor filed a report about.
  if v_trip.driver_id is not null and private.sanction_involved(v_actor, v_trip.driver_id, v_now)
      or exists (select 1 from public.reports as r where r.reporter_id = v_actor and (r.trip_id = v_trip.id or r.trip_id = any (v_ids))) then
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
        perform private.security_cancel_notify('trip.security_cancelled', v_who, v_ctx,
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
        perform private.security_cancel_notify('trip.security_cancelled', v_who, v_ctx,
          'trip.security_cancelled:' || v_one.id::text || ':' || v_who::text);
      end if;
    end loop;
    if v_one.driver_id is not null then
      perform private.security_cancel_notify('trip.security_cancelled', v_one.driver_id, v_ctx,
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
      perform private.security_cancel_notify('trip.security_cancelled', v_trip.driver_id, jsonb_strip_nulls(jsonb_build_object(
          'trip_id', v_trip.id, 'campus_id', v_trip.campus_id, 'direction', v_trip.direction,
          'departure_at', v_trip.departure_at, 'user_message', p_user_message)),
        'trip.security_cancelled:series:' || v_trip.series_id::text || ':' || v_trip.driver_id::text);
    end if;
    perform private.audit(v_actor, 'trip.security_cancel', 'trip', v_trip.id::text, jsonb_build_object(
      'status', jsonb_build_array(v_trip.status, v_trip.status),
      'reports', jsonb_build_array(null, cardinality(v_reports))), v_reason);
  end if;
  if p_scope = 'series_future' then
    -- A standing seat ends here, ahead of the series' trigger, so its notice joins the action's one push (DL-17).
    -- Its lock comes after the bookings': every writer of both holds the series row first (§1.8), so no cycle.
    for v_seat in
      select sb.id, sb.passenger_id, s.campus_id, s.direction from public.series_bookings as sb
      join public.trip_series as s on s.id = sb.series_id
      where sb.series_id = v_trip.series_id and sb.status in ('active', 'paused') order by sb.id
      for no key update of sb
    loop
      perform private.end_standing_seat(v_seat.id, 'series_ended', v_now, false);
      if v_seat.passenger_id is not null then
        perform private.security_cancel_notify('series_booking.ended', v_seat.passenger_id,
          jsonb_build_object('series_booking_id', v_seat.id, 'series_id', v_trip.series_id,
            'campus_id', v_seat.campus_id, 'direction', v_seat.direction),
          'series_booking.ended:' || v_seat.id::text);
      end if;
    end loop;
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

-- 06 §9.11: main's admin_list_audit (20261224217000), with a safety cancel withheld from a party to it.
CREATE OR REPLACE FUNCTION public.admin_list_audit(p_filter jsonb DEFAULT '{}'::jsonb, p_cursor jsonb DEFAULT NULL::jsonb, p_limit integer DEFAULT 25)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor constant uuid := private.require_staff('admin');
  v_filter constant jsonb := coalesce(p_filter, '{}'::jsonb);
  v_limit constant integer := least(greatest(coalesce(p_limit, 25), 1), 50);
  v_today constant date := (now() at time zone 'Asia/Beirut')::date;
  v_key text;
  v_value text;
  v_from date;
  v_to date;
  v_by uuid;
  v_cur_at timestamptz;
  v_cur_id bigint;
  v_rows jsonb;
  v_next jsonb;
begin
  if jsonb_typeof(v_filter) <> 'object' then
    perform private.invalid_input('filter', 'object');
  end if;
  for v_key, v_value in select f.key, f.value from jsonb_each_text(v_filter) as f loop
    if v_key not in ('from', 'to', 'actor_id', 'action', 'entity', 'entity_id') then
      perform private.invalid_input('filter', 'key');
    end if;
    if v_value is null or v_value !~ (case v_key
        when 'from' then '^\d{4}-\d{2}-\d{2}$'
        when 'to' then '^\d{4}-\d{2}-\d{2}$'
        when 'actor_id' then '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        when 'action' then '^[a-z_.]{1,64}$'
        when 'entity' then '^[a-z_]{1,40}$'
        else '^[A-Za-z0-9_.-]{1,64}$' end) then
      perform private.invalid_input('filter', 'value');
    end if;
  end loop;
  begin
    v_to := coalesce((v_filter ->> 'to')::date, v_today);
    v_from := coalesce((v_filter ->> 'from')::date, v_to - 6);
  exception when datetime_field_overflow or invalid_datetime_format then
    perform private.invalid_input('filter', 'value');
  end;
  if v_from > v_to then
    perform private.invalid_input('filter', 'range');
  end if;
  if v_to - v_from > 365 then
    perform private.invalid_input('filter', 'max_range');
  end if;
  v_by := (v_filter ->> 'actor_id')::uuid;
  if p_cursor is not null and jsonb_typeof(p_cursor) <> 'null' then
    begin
      v_cur_at := (p_cursor ->> 'at')::timestamptz;
      v_cur_id := (p_cursor ->> 'id')::bigint;
    exception when others then
      v_cur_at := null;
    end;
    if v_cur_at is null or v_cur_id is null then
      perform private.invalid_input('cursor', 'shape');
    end if;
  end if;

  with mine as (
    select r.id::text as id from public.reports as r
    where private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
  ),
  my_disputes as (
    select d.id::text as id from public.disputes as d
    where private.is_dispute_party(v_actor, d.opened_by, d.against_user_id, d.trip_id)
  ),
  -- Bookings a block cancelled for the reader: the actor of that row is the blocker. A booking pseudonymised after 12
  -- months names nobody, so it can't be ruled out and is hidden from every admin.
  my_cancellations as (
    select c.entity_id as id from private.audit_log as c
    join public.bookings as b on b.id::text = c.entity_id
      and (v_actor in (b.passenger_id, b.driver_id) or (b.passenger_id is null and b.driver_id is null))
    where c.action = 'block.system_cancel' and c.actor_id is distinct from v_actor
  ),
  -- Decisions whose actor and reason the reader may not learn, as admin_get_user withholds them.
  closed as (
    select m.action::text as action, m.target_user_id, m.moderator_id, m.starts_at, m.id
    from public.moderation_actions as m
    left join public.moderation_actions as o on o.id = m.lifts_action_id
    where exists (select 1 from mine where mine.id = any (coalesce(o.report_ids, m.report_ids)::text[]))
      -- A report deleted after its 12 months: nobody can tell any more who was a party to it.
      or exists (select 1 from unnest(coalesce(o.report_ids, m.report_ids)) as x (id)
                 where not exists (select 1 from public.reports as k where k.id = x.id))
  ),
  page as (
    select a.id, a.at, a.actor_id, a.action, a.entity, a.entity_id, a.reason, a.diff, w.withheld
    from private.audit_log as a
    cross join lateral (
      select a.actor_id is distinct from v_actor and (
        (a.entity = 'user' and (
        (a.action like 'moderation.%' and (
          a.entity_id = v_actor::text
          or exists (select 1 from closed as c
                     where c.target_user_id::text = a.entity_id and c.moderator_id = a.actor_id
                       and c.starts_at = a.at and 'moderation.' || c.action = a.action)
          -- The decision's own row is gone, so what it closed is unknown.
          or not exists (select 1 from public.moderation_actions as m
                         where m.target_user_id::text = a.entity_id and m.moderator_id = a.actor_id
                           and m.starts_at = a.at and 'moderation.' || m.action = a.action)))
        -- A ban of a staff member also writes role.revoke, with the same actor, time and reason.
        or (a.action = 'role.revoke' and (exists (
          select 1 from public.moderation_actions as m
          where m.action = 'ban' and m.target_user_id::text = a.entity_id and m.moderator_id = a.actor_id
            and m.starts_at = a.at
            and (a.entity_id = v_actor::text or exists (select 1 from mine where mine.id = any (m.report_ids::text[]))
              or exists (select 1 from unnest(m.report_ids) as x (id)
                         where not exists (select 1 from public.reports as k where k.id = x.id))))
          -- The ban's row is gone, its audit row is not.
          or (exists (select 1 from private.audit_log as b
                      where b.action = 'moderation.ban' and b.entity_id = a.entity_id and b.actor_id = a.actor_id
                        and b.at = a.at)
            and not exists (select 1 from public.moderation_actions as m
                            where m.action = 'ban' and m.target_user_id::text = a.entity_id
                              and m.moderator_id = a.actor_id and m.starts_at = a.at))))
        ))
        -- A safety cancel, for an admin who drove, rode, asked to ride or reported in any trip it took: one action
        -- has a row per trip, all with the same actor, time and reason.
        or (a.action = 'trip.security_cancel' and (
          exists (select 1 from private.audit_log as s
                  left join public.trips as t on t.id::text = s.entity_id
                  where s.action = a.action and s.actor_id = a.actor_id and s.at = a.at
                    -- A trip gone or pseudonymised names nobody, so nobody can be ruled out.
                    and (t.driver_id is null
                      or private.is_report_party(v_actor, null, null, t.id)
                      or exists (select 1 from public.ride_requests as q
                                 where q.trip_id = t.id and q.passenger_id = v_actor)
                      or exists (select 1 from public.series_bookings as w
                                 where w.series_id = t.series_id and w.passenger_id = v_actor)
                      or exists (select 1 from public.reports as k
                                 where k.trip_id = t.id and v_actor in (k.reporter_id, k.target_user_id))))
          or exists (select 1 from closed as c
                     where c.action = 'security_cancel' and c.moderator_id = a.actor_id and c.starts_at = a.at)
          or not exists (select 1 from public.moderation_actions as m
                         where m.action = 'security_cancel' and m.moderator_id = a.actor_id and m.starts_at = a.at)))
      ) as withheld
    ) as w
    where a.at >= v_from::timestamp at time zone 'Asia/Beirut'
      and a.at < (v_to + 1)::timestamp at time zone 'Asia/Beirut'
      and (v_by is null or (a.actor_id = v_by and not w.withheld))
      and (not v_filter ? 'action' or starts_with(a.action, v_filter ->> 'action'))
      and (not v_filter ? 'entity' or a.entity = v_filter ->> 'entity')
      and (not v_filter ? 'entity_id' or a.entity_id = v_filter ->> 'entity_id')
      and (v_cur_id is null or (a.at, a.id) < (v_cur_at, v_cur_id))
      and not (a.entity = 'report' and a.entity_id in (select mine.id from mine))
      and not coalesce(a.diff ->> 'report_id' in (select mine.id from mine), false)
      and not (a.entity = 'dispute' and a.entity_id in (select my_disputes.id from my_disputes))
      -- Rows of a deleted report, for the same reason.
      and not (a.entity = 'report' and not exists (select 1 from public.reports as k where k.id::text = a.entity_id))
      and not (a.diff ? 'report_id'
        and not exists (select 1 from public.reports as k where k.id::text = a.diff ->> 'report_id'))
      -- Another admin's search by id, whatever kind it named: listed only while the id is something that exists. A
      -- deleted report or contest, and a contest nobody opened, leave nothing else to tell them by.
      and not coalesce(a.action = 'audit.view' and a.actor_id is distinct from v_actor
        and a.diff #>> '{filter,entity_id}' is not null
        and not exists (select 1 from public.reports as k where k.id::text = a.diff #>> '{filter,entity_id}')
        and not exists (select 1 from public.disputes as k where k.id::text = a.diff #>> '{filter,entity_id}')
        and not (
          exists (select 1 from public.profiles as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from public.trips as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from public.bookings as k where k.id::text = a.diff #>> '{filter,entity_id}')
          or exists (select 1 from private.audit_log as k where k.entity not in ('report', 'dispute', 'audit_log')
            and k.entity_id = a.diff #>> '{filter,entity_id}')), false)
      -- Another admin's read that asked for one of them names it too.
      -- Never the reader's own reads: a missing one would itself tell them there is something to hide.
      and not coalesce(a.action = 'audit.view' and a.actor_id is distinct from v_actor and a.diff #>> '{filter,entity_id}' in (
        select mine.id from mine union all select my_disputes.id from my_disputes
        union all select my_cancellations.id from my_cancellations), false)
      and not (a.action = 'block.system_cancel' and a.entity_id in (select my_cancellations.id from my_cancellations))
    order by a.at desc, a.id desc
    limit v_limit + 1
  ),
  numbered as (
    select row_number() over (order by p.at desc, p.id desc) as n, p.* from page as p
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id,
      'at', x.at,
      'actor', case when x.actor_id is not null and not x.withheld then (
        select jsonb_build_object('user_id', p.id, 'display_name', p.first_name || ' ' || p.last_name)
        from (select 1) as one left join public.profiles as p on p.id = x.actor_id) end,
      'action', x.action,
      'entity', x.entity,
      'entity_id', x.entity_id,
      'reason', case when not x.withheld then x.reason end,
      'diff', case when not x.withheld then x.diff end,
      'withheld', x.withheld) order by x.n) filter (where x.n <= v_limit), '[]'::jsonb),
    case when count(*) > v_limit then
      (array_agg(jsonb_build_object('at', x.at, 'id', x.id) order by x.n) filter (where x.n = v_limit))[1]
    end
  into v_rows, v_next
  from numbered as x;

  -- After the read, so a page never lists its own visit.
  perform private.audit(v_actor, 'audit.view', 'audit_log', v_actor::text, jsonb_build_object('filter',
    jsonb_strip_nulls(jsonb_build_object(
      'from', v_from, 'to', v_to, 'actor_id', v_by, 'action', v_filter ->> 'action', 'entity', v_filter ->> 'entity',
      'entity_id', case when v_filter ->> 'entity_id' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                        then v_filter ->> 'entity_id' end))));
  return jsonb_build_object('rows', v_rows, 'next_cursor', v_next);
end;
$function$;
revoke all on function public.admin_list_audit(jsonb, jsonb, integer) from public, anon, service_role;
grant execute on function public.admin_list_audit(jsonb, jsonb, integer) to authenticated;
comment on function public.admin_list_audit(jsonb, jsonb, integer) is
  'The audit log (06 §9.11): an admin with MFA; newest first, keyset on (at, id), at most 50 rows, filtered by Beirut date range (default 7 days, at most 366), actor, action prefix, entity and id; rows about a report, contest, block or decision the reader is a party to are left out or withheld; audited as audit.view.';
