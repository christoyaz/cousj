-- B20 (design 06 §9.11, §10; 08 §13.4, AC-20): admin_list_audit, the console's Audit log page (C11).
--   Admins with MFA read the trail newest first, keyset on (at, id), at most 50 rows. Filters: a Beirut date range
--   (default the last 7 days, at most 366), the actor, an action prefix, the entity and its id. A row is
--   {id, at, actor, action, entity, entity_id, reason, diff, withheld}: never a hash or a request id.
--   08 says the read itself is audited: each call writes audit.view with the filter used (entity_id only when it is
--   a uuid: the diff may hold no free text).
--   06 R-11: an admin who is a party learns nothing from the trail that the other console reads keep from them.
--   Not listed: the rows of a report they are a party to (report.create names the reporter), of a contest they are a
--   party to, and the cancellation a block made of their booking (its actor is the blocker). Listed but withheld
--   (no actor, reason or diff, and left out when an actor is asked for): a decision about them, or one that closed
--   a report they are a party to (as admin_get_user).
--   The catalogue gains audit.view. It is appended to whatever the function holds when this runs, so no action
--   that landed before is lost.
-- Forward-only.

do $migration$
begin
  execute format(
    'create or replace function private.audit_catalogue() returns jsonb language sql immutable set search_path = %L as %L',
    '', format('select %L::jsonb', (private.audit_catalogue()
      || '{"audit.view": {"fields": ["filter"], "reason": false}}'::jsonb)::text));
end;
$migration$;

create function public.admin_list_audit(p_filter jsonb default '{}', p_cursor jsonb default null,
  p_limit integer default 25) returns jsonb
language plpgsql security definer set search_path = ''
as $$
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
  ),
  page as (
    select a.id, a.at, a.actor_id, a.action, a.entity, a.entity_id, a.reason, a.diff, w.withheld
    from private.audit_log as a
    cross join lateral (
      select a.actor_id is distinct from v_actor and a.entity = 'user' and (
        (a.action like 'moderation.%' and (
          a.entity_id = v_actor::text
          or exists (select 1 from closed as c
                     where c.target_user_id::text = a.entity_id and c.moderator_id = a.actor_id
                       and c.starts_at = a.at and 'moderation.' || c.action = a.action)))
        -- A ban of a staff member also writes role.revoke, with the same actor, time and reason.
        or (a.action = 'role.revoke' and exists (
          select 1 from public.moderation_actions as m
          where m.action = 'ban' and m.target_user_id::text = a.entity_id and m.moderator_id = a.actor_id
            and m.starts_at = a.at
            and (a.entity_id = v_actor::text or exists (select 1 from mine where mine.id = any (m.report_ids::text[])))))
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
$$;
revoke all on function public.admin_list_audit(jsonb, jsonb, integer) from public, anon, service_role;
grant execute on function public.admin_list_audit(jsonb, jsonb, integer) to authenticated;
comment on function public.admin_list_audit(jsonb, jsonb, integer) is
  'The audit log (06 §9.11): an admin with MFA; newest first, keyset on (at, id), at most 50 rows, filtered by Beirut date range (default 7 days, at most 366), actor, action prefix, entity and id; rows about a report, contest, block or decision the reader is a party to are left out or withheld; audited as audit.view.';
