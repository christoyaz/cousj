-- B43 part 7e (design 02 §10.1; 08 §20.7; T-RET-01): two more steps of private.job_privacy_retention. Day periods
-- are counted in hours; months are Beirut calendar months before p_now. Nothing an open report or contest still needs
-- is deleted.

create function private.job_retention_notifications(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_rows integer := 0;
  v_n integer;
begin
  delete from private.notification_outbox as o
  where o.status in ('sent', 'dead', 'cancelled') and coalesce(o.sent_at, o.created_at) <= p_now - interval '168 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from public.notifications as n where n.created_at <= p_now - interval '2160 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  delete from public.push_tokens as k where k.last_seen_at <= p_now - interval '2160 hours';
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end;
$$;
revoke all on function private.job_retention_notifications(timestamptz) from public, anon, authenticated, service_role;

-- Marks older than 12 months are deleted, so the window they are counted over cannot be longer (a stored value is
-- kept or lowered; the version is not moved).
update public.app_settings
set value_schema = value_schema || '{"maximum":12}'::jsonb,
    value = to_jsonb(least((value #>> '{}')::integer, 12))
where key = 'reliability.window';

create function private.job_retention_reliability(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cutoff timestamptz := ((p_now at time zone 'Asia/Beirut') - interval '12 months') at time zone 'Asia/Beirut';
  v_rows integer := 0;
  v_n integer;
begin
  -- A withdrawn contest has no resolved_at; its last change dates it. A contest waits while a report on its trip is open.
  delete from public.disputes as d
  where d.status <> 'open' and coalesce(d.resolved_at, d.updated_at) <= v_cutoff
    -- The trip's other open contest lists this one.
    and not exists (select 1 from public.disputes as o where o.trip_id = d.trip_id and o.status = 'open')
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated')
        and (r.trip_id = d.trip_id
          or r.booking_id in (select b.id from public.bookings as b where b.trip_id = d.trip_id)));
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  -- A mark a contest row still names stays with it (disputes.reliability_event_id is ON DELETE RESTRICT), and an open
  -- contest needs every mark of its trip: a conflicting no-show names only one of its two.
  delete from public.reliability_events as e
  where e.created_at <= v_cutoff
    and not exists (select 1 from public.disputes as d
      where d.reliability_event_id = e.id or (d.status = 'open' and d.trip_id = e.trip_id))
    and not exists (select 1 from public.reports as r
      where r.status in ('open', 'in_review', 'escalated')
        and (r.trip_id = e.trip_id
          or r.booking_id in (select b.id from public.bookings as b where b.trip_id = e.trip_id)));
  get diagnostics v_n = row_count; v_rows := v_rows + v_n;
  return v_rows;
end;
$$;
revoke all on function private.job_retention_reliability(timestamptz) from public, anon, authenticated, service_role;

-- From 20261225336400's text; only the new blocks are added.
-- replaces: private.job_privacy_retention 20261225336400
create or replace function private.job_privacy_retention(p_now timestamptz default now()) returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_run bigint;
  v_rows integer := 0;
  v_step integer;
  v_error text;
begin
  insert into private.job_runs (job, started_at) values ('privacy-retention', pg_catalog.clock_timestamp())
  returning id into v_run;
  begin
    v_step := private.job_retention_exports(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_exports: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_chat(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_chat: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_consents(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_consents: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_requests(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_requests: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_locations(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_locations: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_trip_events(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_trip_events: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_notifications(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_notifications: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_moderation(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_moderation: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_reliability(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_reliability: ' || sqlstate);
  end;
  begin
    v_step := private.job_pseudonymise_history(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_history: ' || sqlstate);
  end;
  begin
    v_step := private.job_retention_standing_seats(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'retention_standing_seats: ' || sqlstate);
  end;
  begin
    v_step := private.job_purge_counters(p_now);
    v_rows := v_rows + v_step;
  exception when others then
    v_error := concat_ws('; ', v_error, 'purge_counters: ' || sqlstate);
  end;
  update private.job_runs as r set finished_at = pg_catalog.clock_timestamp(), rows = v_rows, error = v_error
  where r.id = v_run;
  return v_rows;
end;
$$;
revoke all on function private.job_privacy_retention(timestamptz) from public, anon, authenticated, service_role;

-- A contest is now deleted too, so the audit page leaves its rows out: 20261225335300's text with that condition
-- added; nothing else changes. Grants and comment stay.
-- replaces: public.admin_list_audit 20261225335300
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
      -- Rows of a deleted report or contest, for the same reason.
      and not (a.entity = 'report' and not exists (select 1 from public.reports as k where k.id::text = a.entity_id))
      and not (a.diff ? 'report_id'
        and not exists (select 1 from public.reports as k where k.id::text = a.diff ->> 'report_id'))
      and not (a.entity = 'dispute' and not exists (select 1 from public.disputes as k where k.id::text = a.entity_id))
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
