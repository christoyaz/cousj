-- B95 (design 06 §9.14 operational metrics, §10; 08 §13, R-11): public.admin_stats(p_from, p_to, p_campus_id), the
-- console's numbers for a period. Aggregates only: no id, name, e-mail or coordinate. Read by a moderator or an admin
-- with MFA; not audited (06 §10). The Impact USJ block (X3) and the wallet totals (X6) are added by their own steps.
-- Decided by Claude (the design names the figures, not these readings):
--  * p_from and p_to are Beirut dates, both ends included, 366 days at most.
--  * Trip and seat figures are those of the trips that depart in the period, so they add up with each other. Seats
--    leave out cancelled and lapsed trips. "Cancelled by driver" is a cancelled trip whose actor is the member.
--  * Requests, reliability events, reports and sanctions are those created (closed, for "closed") in the period.
--    Requests leave out invites; reliability leaves out voided events; sanctions are warnings, suspensions and bans.
--    A sanction belongs to the campus of a trip of a report it names, so one with no such report counts only when
--    every campus is counted.
--  * An active member drove, or had a seat that was not cancelled, on a trip of the period that was not cancelled or
--    lapsed. A member belongs to no campus, so under a campus filter "total" and "new" are null and the roles are
--    those of that campus's active members, hidden when those are fewer than 5.
--  * The roles of every account are those of the accounts that exist now, whatever the period, so that moving a date
--    never isolates one member's role.
--  * "First action" is the first assign, escalate or dismiss audit row on the report, or the first moderation action
--    that names it, whichever is earlier. Filing a report is not an action.
--  * 06 §9.14 small numbers: a count from 1 to 4 is "<5" in every breakdown (role, kind, campus row), and in every
--    figure once one campus is picked. The server does it, so the count never leaves the database. In the role split,
--    where the total would let hidden cells be worked out, every other cell of 5 or more is "hidden" too, and the
--    split is left out when that still gives the hidden values (private.role_split).
--    A campus's own count can still be had by subtracting the other campuses from the total (accepted: it says how
--    many, not who).
-- Like every extra it is off behind a flag (features.admin_stats, decided by Claude: the design named none), and
-- the read refuses while it is off; the B97 gate makes the flags editable.
-- 06 R-11: a report the caller is a party to (private.is_report_party) is never counted, nor a sanction that names one.

insert into public.app_settings (key, value, value_schema, visibility, editable, setting_group, phase, description_key)
values ('features.admin_stats', 'false', '{"type":"boolean"}', 'member', false, 'features', 'X7',
  'settings.features.admin_stats.help');

create function private.small_count(p_n bigint, p_hide boolean default true) returns jsonb
language sql immutable set search_path = ''
as $$
  select case when p_hide and p_n between 1 and 4 then pg_catalog.to_jsonb('<5'::text) else pg_catalog.to_jsonb(p_n) end
$$;
revoke all on function private.small_count(bigint, boolean) from public, anon, authenticated, service_role;

-- The role split with its small cells hidden. The reader has the total, a "<5" cell is 1 to 4 and a "hidden" one is 5
-- or more, so with k small cells and m hidden ones the small ones are pinned when they add up to the total with nothing
-- hidden at all (and only one value fits), or when the total leaves each hidden cell exactly 5 and each small one 1.
create function private.role_split(p_counts jsonb) returns jsonb
language sql immutable set search_path = ''
as $$
  with c as (select e.key, e.value::bigint as n from pg_catalog.jsonb_each_text(p_counts) as e),
  t as (
    select count(*) filter (where c.n between 1 and 4) as k, count(*) filter (where c.n >= 5) as m,
        coalesce(sum(c.n), 0) as total
      from c
  )
  select case
      when t.k > 0 and t.m = 0 and (t.k = 1 or t.total = t.k or t.total = 4 * t.k) then null
      when t.k > 0 and t.m > 0 and t.total - 5 * t.m = t.k then null
      else (select pg_catalog.jsonb_object_agg(c.key, case
                when c.n between 1 and 4 then pg_catalog.to_jsonb('<5'::text)
                when c.n >= 5 and t.k > 0 then pg_catalog.to_jsonb('hidden'::text)
                else pg_catalog.to_jsonb(c.n) end)
              from c)
    end
    from t
$$;
revoke all on function private.role_split(jsonb) from public, anon, authenticated, service_role;

create function public.admin_stats(p_from date, p_to date, p_campus_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_one constant boolean := p_campus_id is not null; -- one campus picked: every figure is a by-campus cell
  v_start timestamptz;
  v_end timestamptz;
  v_members jsonb;
  v_active bigint;
  v_drivers bigint;
  v_split jsonb;
  v_in_split bigint;
  v_roles jsonb;
  v_trips jsonb;
  v_seats jsonb;
  v_requests jsonb;
  v_reliability jsonb;
  v_reports jsonb;
  v_median numeric;
  v_sanctions jsonb;
  v_campuses jsonb;
begin
  if not private.feature('admin_stats') then
    perform private.invalid_input('admin_stats', 'not_available');
  end if;
  if p_from is null then
    perform private.invalid_input('p_from', 'required');
  end if;
  if p_to is null then
    perform private.invalid_input('p_to', 'required');
  end if;
  -- Infinite or far dates would fail in the arithmetic below with a raw error.
  if p_from not between date '2000-01-01' and date '2999-12-31' then
    perform private.invalid_input('p_from', 'out_of_range');
  end if;
  if p_to not between date '2000-01-01' and date '2999-12-31' or p_to < p_from or p_to - p_from > 365 then
    perform private.invalid_input('p_to', 'out_of_range');
  end if;
  if v_one and not exists (select 1 from public.campuses as c where c.id = p_campus_id) then
    perform private.invalid_input('campus_id', 'unknown');
  end if;
  v_start := p_from::timestamp at time zone 'Asia/Beirut';
  v_end := (p_to + 1)::timestamp at time zone 'Asia/Beirut';

  with rode as (
    select t.driver_id as member_id, true as drove
      from public.trips as t
     where t.departure_at >= v_start and t.departure_at < v_end and t.status not in ('cancelled', 'lapsed')
       and (p_campus_id is null or t.campus_id = p_campus_id)
    union all
    select b.passenger_id, false
      from public.bookings as b
      join public.trips as t on t.id = b.trip_id
     where t.departure_at >= v_start and t.departure_at < v_end and t.status not in ('cancelled', 'lapsed')
       and b.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
       and (p_campus_id is null or t.campus_id = p_campus_id)
  ), active as (
    select r.member_id, bool_or(r.drove) as drove from rode as r where r.member_id is not null group by r.member_id
  )
  select count(*), count(*) filter (where a.drove) into v_active, v_drivers from active as a;

  -- By role: every account there is now, or the active members of the campus picked in the period.
  select jsonb_object_agg(n.role, n.members), sum(n.members)
    into v_split, v_in_split
    from (
      select k.role, count(p.id) as members
        from (values ('student'), ('teacher'), ('psg'), ('unset')) as k (role)
        left join (
          select p.id, coalesce(p.badge::text, 'unset') as role
            from public.profiles as p
            join public.profile_private as pp on pp.user_id = p.id
           where pp.account_status <> 'deleting'
             and (not v_one or exists (
               select 1 from public.trips as t
               where t.campus_id = p_campus_id and t.departure_at >= v_start and t.departure_at < v_end
                 and t.status not in ('cancelled', 'lapsed')
                 and (t.driver_id = p.id or exists (
                   select 1 from public.bookings as b
                   where b.trip_id = t.id and b.passenger_id = p.id
                     and b.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')))))
        ) as p on p.role = k.role
       group by k.role
    ) as n;

  if not v_one or v_in_split >= 5 then
    v_roles := private.role_split(v_split);
  end if;

  select jsonb_build_object(
      'total', case when not v_one then count(*) end,
      'new', case when not v_one then count(*) filter (where p.created_at >= v_start) end,
      'active', private.small_count(v_active, v_one),
      'active_drivers', private.small_count(v_drivers, v_one),
      'by_role', v_roles)
    into v_members
    from public.profiles as p
    join public.profile_private as pp on pp.user_id = p.id
   where pp.account_status <> 'deleting' and p.created_at < v_end;

  select jsonb_build_object(
      'published', private.small_count(count(*), v_one),
      'completed', private.small_count(count(*) filter (where t.status = 'completed'), v_one),
      'cancelled_by_driver',
        private.small_count(count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member'), v_one),
      'cancelled_late', private.small_count(
        count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member' and t.late_cancel), v_one)),
    jsonb_build_object(
      'offered', private.small_count(coalesce(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0), v_one),
      'booked', private.small_count(coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0), v_one),
      -- A rate would give away a hidden count.
      'fill_rate', case when v_one
          and (coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0) between 1 and 4
            or coalesce(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0) between 1 and 4)
        then null
        else round(100.0 * coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0)
          / nullif(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0)) end)
    into v_trips, v_seats
    from public.trips as t
   where t.departure_at >= v_start and t.departure_at < v_end and (p_campus_id is null or t.campus_id = p_campus_id);

  select jsonb_build_object(
      'created', private.small_count(count(*), v_one),
      'accepted', private.small_count(count(*) filter (where r.status = 'accepted'), v_one),
      'declined', private.small_count(count(*) filter (where r.status = 'declined'), v_one),
      'expired', private.small_count(count(*) filter (where r.status = 'expired'), v_one),
      'withdrawn', private.small_count(count(*) filter (where r.status = 'withdrawn'), v_one))
    into v_requests
    from public.ride_requests as r
    join public.trips as t on t.id = r.trip_id
   where r.kind = 'request' and r.created_at >= v_start and r.created_at < v_end
     and (p_campus_id is null or t.campus_id = p_campus_id);

  select jsonb_build_object(
      'late_cancel', private.small_count(count(*) filter (where e.kind = 'late_cancel')),
      'no_show', private.small_count(count(*) filter (where e.kind = 'no_show')),
      'late_arrival', private.small_count(count(*) filter (where e.kind = 'late_arrival')))
    into v_reliability
    from public.reliability_events as e
    join public.trips as t on t.id = e.trip_id
   where e.status <> 'voided' and e.created_at >= v_start and e.created_at < v_end
     and (p_campus_id is null or t.campus_id = p_campus_id);

  with mine as (
    select r.id, r.created_at, r.closed_at
      from public.reports as r
      left join public.trips as t on t.id = r.trip_id
     where (p_campus_id is null or t.campus_id = p_campus_id)
       and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
  ), opened as (
    select m.id, m.created_at, least(
        (select min(a.at) from private.audit_log as a
          where a.entity = 'report' and a.entity_id = m.id::text
            and a.action in ('report.assign', 'report.escalate', 'report.dismiss')),
        (select min(x.created_at) from public.moderation_actions as x where x.report_ids @> array[m.id])) as first_at
      from mine as m
     where m.created_at >= v_start and m.created_at < v_end
  ), median as (
    select count(*) as n, percentile_cont(0.5) within group (
        order by extract(epoch from o.first_at - o.created_at) / 3600.0) as hours
      from opened as o where o.first_at is not null
  )
  select jsonb_build_object(
      'opened', private.small_count((select count(*) from opened), v_one),
      'closed', private.small_count(
        (select count(*) from mine as m where m.closed_at >= v_start and m.closed_at < v_end), v_one)),
    case when not v_one or d.n >= 5 then round(d.hours::numeric, 1) end
    into v_reports, v_median
    from median as d;
  v_reports := v_reports || jsonb_build_object('median_first_action_h', v_median);

  select jsonb_build_object(
      'warn', private.small_count(count(*) filter (where x.action = 'warn')),
      'suspend', private.small_count(count(*) filter (where x.action = 'suspend')),
      'ban', private.small_count(count(*) filter (where x.action = 'ban')))
    into v_sanctions
    from public.moderation_actions as x
   where x.created_at >= v_start and x.created_at < v_end
     -- A sanction carries no trip (02 §6.7.3): its campus is that of a trip of a report it names.
     and (p_campus_id is null or exists (
       select 1 from public.reports as r join public.trips as t on t.id = r.trip_id
       where r.id = any (x.report_ids) and t.campus_id = p_campus_id))
     -- 06 §9.3, R-11: who filed a report is never told its outcome, a count included.
     and not exists (
       select 1 from public.reports as r
       where r.id = any (x.report_ids)
         and private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id));

  -- 06 §9.14 "By campus": active ones first, then closed ones that had trips in the period.
  select coalesce(jsonb_agg(jsonb_build_object(
      'campus_id', c.id, 'code', c.code, 'short_name', c.short_name, 'active', c.active,
      'active_members', private.small_count(m.active), 'active_drivers', private.small_count(m.drivers),
      'published', private.small_count(x.published), 'completed', private.small_count(x.completed),
      'cancelled_by_driver', private.small_count(x.by_driver), 'cancelled_late', private.small_count(x.late),
      'seats_offered', private.small_count(x.offered), 'seats_booked', private.small_count(x.booked),
      'requests_created', private.small_count(q.created), 'reports_opened', private.small_count(p.opened))
    order by c.active desc, c.sort, c.code), '[]'::jsonb)
    into v_campuses
    from public.campuses as c
    cross join lateral (
      select count(*) as published,
          count(*) filter (where t.status = 'completed') as completed,
          count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member') as by_driver,
          count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member' and t.late_cancel) as late,
          coalesce(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0) as offered,
          coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0) as booked
        from public.trips as t
       where t.campus_id = c.id and t.departure_at >= v_start and t.departure_at < v_end
    ) as x
    cross join lateral (
      select count(distinct r.member_id) as active, count(distinct r.member_id) filter (where r.drove) as drivers
        from (
          select t.driver_id as member_id, true as drove
            from public.trips as t
           where t.campus_id = c.id and t.departure_at >= v_start and t.departure_at < v_end
             and t.status not in ('cancelled', 'lapsed')
          union all
          select b.passenger_id, false
            from public.bookings as b
            join public.trips as t on t.id = b.trip_id
           where t.campus_id = c.id and t.departure_at >= v_start and t.departure_at < v_end
             and t.status not in ('cancelled', 'lapsed')
             and b.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')
        ) as r
    ) as m
    cross join lateral (
      select count(*) as created
        from public.ride_requests as r
        join public.trips as t on t.id = r.trip_id
       where t.campus_id = c.id and r.kind = 'request' and r.created_at >= v_start and r.created_at < v_end
    ) as q
    cross join lateral (
      select count(*) as opened
        from public.reports as r
        join public.trips as t on t.id = r.trip_id
       where t.campus_id = c.id and r.created_at >= v_start and r.created_at < v_end
         and not private.is_report_party(v_actor, r.reporter_id, r.target_user_id, r.trip_id)
    ) as p
   where (p_campus_id is null or c.id = p_campus_id) and (c.active or x.published > 0);

  return jsonb_build_object('from', p_from, 'to', p_to, 'campus_id', p_campus_id, 'members', v_members,
    'trips', v_trips, 'seats', v_seats, 'requests', v_requests, 'reliability', v_reliability, 'reports', v_reports,
    'sanctions', v_sanctions, 'by_campus', v_campuses);
end;
$$;
revoke all on function public.admin_stats(date, date, uuid) from public, anon, service_role;
grant execute on function public.admin_stats(date, date, uuid) to authenticated;
comment on function public.admin_stats(date, date, uuid) is
  'The console Stats numbers for a period (06 §9.14): moderator or admin with MFA; aggregates only, no id, name, e-mail or coordinate; counts from 1 to 4 show <5 in breakdowns and for one campus; reports the caller is a party to are not counted; not audited.';
