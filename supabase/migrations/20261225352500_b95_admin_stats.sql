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
--    Across campuses the same figure is hidden together (private.campus_cells): a picked campus shows what its row
--    shows, so a small count cannot be had by taking the other campuses from the total.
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

-- One figure over the campuses, with its small cells hidden (the PC manager's condition of 26 Dec: a hidden cell must
-- not be computable from the totals beside it). A small cell is "<5". While the total would pin a hidden cell, the
-- smallest larger one is kept back as "hidden", and when none is left the zeros are "<5" too. With no p_total the cells
-- add up to the total; with one (members, who may count at several campuses) the total is only less than their sum.
-- Null when nothing hides them.
create function private.campus_cells(p_cells jsonb, p_total bigint default null) returns jsonb
language plpgsql immutable set search_path = ''
as $$
declare
  v_hidden text[] := '{}';
  v_low bigint := 1; -- 0 once the zeros read "<5" too
  v_k bigint;
  v_m bigint;
  v_rest bigint; -- what the total leaves for the unknown cells
  v_total bigint;
  v_next text;
  v_pinned boolean;
begin
  if not exists (select 1 from jsonb_each_text(p_cells) as e where e.value::bigint between 1 and 4) then
    return p_cells;
  end if;
  select coalesce(p_total, sum(e.value::bigint)) into v_total from jsonb_each_text(p_cells) as e;
  loop
    select count(*) filter (where e.value::bigint between v_low and 4),
        count(*) filter (where e.key = any (v_hidden)),
        v_total - coalesce(sum(e.value::bigint) filter (
          where e.value::bigint not between v_low and 4 and e.key <> all (v_hidden)), 0)
      into v_k, v_m, v_rest
      from jsonb_each_text(p_cells) as e;
    if p_total is null then
      -- The least and the most a small cell, then a hidden one, can be.
      v_pinned := greatest(v_low, case when v_m = 0 then v_rest - 4 * (v_k - 1) else v_low end)
          >= least(4, v_rest - v_low * (v_k - 1) - 5 * v_m)
        or (v_m > 0 and greatest(5, case when v_m = 1 then v_rest - 4 * v_k else 5 end)
          >= v_rest - v_low * v_k - 5 * (v_m - 1));
    else
      v_pinned := greatest(v_low, case when v_m = 0 then v_rest - 4 * (v_k - 1) else v_low end) >= least(4, v_total)
        or (v_m > 0 and greatest(5, case when v_m = 1 then v_rest - 4 * v_k else 5 end) >= v_total);
    end if;
    exit when not v_pinned;
    select e.key into v_next from jsonb_each_text(p_cells) as e
     where e.value::bigint >= 5 and e.key <> all (v_hidden) order by e.value::bigint, e.key limit 1;
    if v_next is not null then
      v_hidden := v_hidden || v_next;
    elsif v_low = 1 and exists (select 1 from jsonb_each_text(p_cells) as e where e.value::bigint = 0) then
      v_low := 0;
    else
      return null;
    end if;
  end loop;
  return (select jsonb_object_agg(e.key, case
      when e.value::bigint between v_low and 4 then to_jsonb('<5'::text)
      when e.key = any (v_hidden) then to_jsonb('hidden'::text)
      else to_jsonb(e.value::bigint) end)
    from jsonb_each_text(p_cells) as e);
end;
$$;
revoke all on function private.campus_cells(jsonb, bigint) from public, anon, authenticated, service_role;

-- The figures as counted, for every campus together or for one. Only public.admin_stats calls it, and hides what must
-- be hidden before anything leaves the database.
create function private.stats_raw(p_actor uuid, p_start timestamptz, p_end timestamptz, p_campus_id uuid)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_one constant boolean := p_campus_id is not null; -- one campus picked: every figure is a by-campus cell
  v_members jsonb;
  v_active bigint;
  v_drivers bigint;
  v_split jsonb;
  v_in_split bigint;
  v_trips jsonb;
  v_seats jsonb;
  v_requests jsonb;
  v_reliability jsonb;
  v_reports jsonb;
  v_median numeric;
  v_sanctions jsonb;
begin
  with rode as (
    select t.driver_id as member_id, true as drove
      from public.trips as t
     where t.departure_at >= p_start and t.departure_at < p_end and t.status not in ('cancelled', 'lapsed')
       and (p_campus_id is null or t.campus_id = p_campus_id)
    union all
    select b.passenger_id, false
      from public.bookings as b
      join public.trips as t on t.id = b.trip_id
     where t.departure_at >= p_start and t.departure_at < p_end and t.status not in ('cancelled', 'lapsed')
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
               where t.campus_id = p_campus_id and t.departure_at >= p_start and t.departure_at < p_end
                 and t.status not in ('cancelled', 'lapsed')
                 and (t.driver_id = p.id or exists (
                   select 1 from public.bookings as b
                   where b.trip_id = t.id and b.passenger_id = p.id
                     and b.status not in ('cancelled_by_passenger', 'cancelled_by_driver', 'cancelled_by_system')))))
        ) as p on p.role = k.role
       group by k.role
    ) as n;

  select jsonb_build_object(
      'total', case when not v_one then count(*) end,
      'new', case when not v_one then count(*) filter (where p.created_at >= p_start) end,
      'active', pg_catalog.to_jsonb(v_active),
      'active_drivers', pg_catalog.to_jsonb(v_drivers),
      'by_role', v_split)
    into v_members
    from public.profiles as p
    join public.profile_private as pp on pp.user_id = p.id
   where pp.account_status <> 'deleting' and p.created_at < p_end;

  select jsonb_build_object(
      'published', pg_catalog.to_jsonb(count(*)),
      'completed', pg_catalog.to_jsonb(count(*) filter (where t.status = 'completed')),
      'cancelled_by_driver',
        pg_catalog.to_jsonb(count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member')),
      'cancelled_late', pg_catalog.to_jsonb(
        count(*) filter (where t.status = 'cancelled' and t.cancelled_by = 'member' and t.late_cancel))),
    jsonb_build_object(
      'offered', pg_catalog.to_jsonb(coalesce(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0)),
      'booked', pg_catalog.to_jsonb(coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0)),
      'fill_rate', round(100.0 * coalesce(sum(t.seats_booked) filter (where t.status not in ('cancelled', 'lapsed')), 0)
          / nullif(sum(t.seats_total) filter (where t.status not in ('cancelled', 'lapsed')), 0)))
    into v_trips, v_seats
    from public.trips as t
   where t.departure_at >= p_start and t.departure_at < p_end and (p_campus_id is null or t.campus_id = p_campus_id);

  select jsonb_build_object(
      'created', pg_catalog.to_jsonb(count(*)),
      'accepted', pg_catalog.to_jsonb(count(*) filter (where r.status = 'accepted')),
      'declined', pg_catalog.to_jsonb(count(*) filter (where r.status = 'declined')),
      'expired', pg_catalog.to_jsonb(count(*) filter (where r.status = 'expired')),
      'withdrawn', pg_catalog.to_jsonb(count(*) filter (where r.status = 'withdrawn')))
    into v_requests
    from public.ride_requests as r
    join public.trips as t on t.id = r.trip_id
   where r.kind = 'request' and r.created_at >= p_start and r.created_at < p_end
     and (p_campus_id is null or t.campus_id = p_campus_id);

  select jsonb_build_object(
      'late_cancel', pg_catalog.to_jsonb(count(*) filter (where e.kind = 'late_cancel')),
      'no_show', pg_catalog.to_jsonb(count(*) filter (where e.kind = 'no_show')),
      'late_arrival', pg_catalog.to_jsonb(count(*) filter (where e.kind = 'late_arrival')))
    into v_reliability
    from public.reliability_events as e
    join public.trips as t on t.id = e.trip_id
   where e.status <> 'voided' and e.created_at >= p_start and e.created_at < p_end
     and (p_campus_id is null or t.campus_id = p_campus_id);

  with mine as (
    select r.id, r.created_at, r.closed_at
      from public.reports as r
      left join public.trips as t on t.id = r.trip_id
     where (p_campus_id is null or t.campus_id = p_campus_id)
       and not private.is_report_party(p_actor, r.reporter_id, r.target_user_id, r.trip_id)
  ), opened as (
    select m.id, m.created_at, least(
        (select min(a.at) from private.audit_log as a
          where a.entity = 'report' and a.entity_id = m.id::text
            and a.action in ('report.assign', 'report.escalate', 'report.dismiss')),
        (select min(x.created_at) from public.moderation_actions as x where x.report_ids @> array[m.id])) as first_at
      from mine as m
     where m.created_at >= p_start and m.created_at < p_end
  ), median as (
    select count(*) as n, percentile_cont(0.5) within group (
        order by extract(epoch from o.first_at - o.created_at) / 3600.0) as hours
      from opened as o where o.first_at is not null
  )
  select jsonb_build_object(
      'opened', pg_catalog.to_jsonb((select count(*) from opened)),
      'closed', pg_catalog.to_jsonb(
        (select count(*) from mine as m where m.closed_at >= p_start and m.closed_at < p_end))),
    case when not v_one or d.n >= 5 then round(d.hours::numeric, 1) end
    into v_reports, v_median
    from median as d;
  v_reports := v_reports || jsonb_build_object('median_first_action_h', v_median);

  select jsonb_build_object(
      'warn', pg_catalog.to_jsonb(count(*) filter (where x.action = 'warn')),
      'suspend', pg_catalog.to_jsonb(count(*) filter (where x.action = 'suspend')),
      'ban', pg_catalog.to_jsonb(count(*) filter (where x.action = 'ban')))
    into v_sanctions
    from public.moderation_actions as x
   where x.created_at >= p_start and x.created_at < p_end
     -- A sanction carries no trip (02 §6.7.3): its campus is that of a trip of a report it names.
     and (p_campus_id is null or exists (
       select 1 from public.reports as r join public.trips as t on t.id = r.trip_id
       where r.id = any (x.report_ids) and t.campus_id = p_campus_id))
     -- 06 §9.3, R-11: who filed a report is never told its outcome, a count included.
     and not exists (
       select 1 from public.reports as r
       where r.id = any (x.report_ids)
         and private.is_report_party(p_actor, r.reporter_id, r.target_user_id, r.trip_id));

  return jsonb_build_object('members', v_members,
    'trips', v_trips, 'seats', v_seats, 'requests', v_requests, 'reliability', v_reliability, 'reports', v_reports,
    'sanctions', v_sanctions);
end;
$$;
revoke all on function private.stats_raw(uuid, timestamptz, timestamptz, uuid)
  from public, anon, authenticated, service_role;

create function public.admin_stats(p_from date, p_to date, p_campus_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor constant uuid := private.require_staff('moderator');
  v_one constant boolean := p_campus_id is not null; -- one campus picked: it shows what its row shows
  -- Every figure a campus has of its own. The first two count members, who may be active at several campuses.
  v_figures constant text[] := array['members.active', 'members.active_drivers', 'trips.published', 'trips.completed',
    'trips.cancelled_by_driver', 'trips.cancelled_late', 'seats.offered', 'seats.booked', 'requests.created',
    'requests.accepted', 'requests.declined', 'requests.expired', 'requests.withdrawn', 'reliability.late_cancel',
    'reliability.no_show', 'reliability.late_arrival', 'reports.opened', 'reports.closed', 'sanctions.warn',
    'sanctions.suspend', 'sanctions.ban'];
  v_start timestamptz;
  v_end timestamptz;
  v_all jsonb;
  v_out jsonb;
  v_raw jsonb := '{}'; -- by campus code
  v_shown jsonb := '{}'; -- by figure, then campus code
  v_listed text[];
  v_picked text;
  v_figure text;
  v_path text[];
  v_cells jsonb;
  v_column jsonb;
  v_campus record;
  v_split jsonb;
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

  v_all := private.stats_raw(v_actor, v_start, v_end, null);
  for v_campus in select c.id, c.code from public.campuses as c loop
    v_raw := v_raw || jsonb_build_object(v_campus.code, private.stats_raw(v_actor, v_start, v_end, v_campus.id));
  end loop;
  select c.code into v_picked from public.campuses as c where c.id = p_campus_id;
  -- The campuses of the table: the open ones, the closed ones that had trips, and the one picked.
  select array_agg(c.code) into v_listed
    from public.campuses as c
   where c.active or c.code = v_picked or (v_raw #>> array[c.code, 'trips', 'published'])::bigint > 0;

  v_out := case when v_one then v_raw -> v_picked else v_all end;

  -- Each figure is hidden across the campuses together, so that neither the table nor a picked campus lets a hidden
  -- count be taken from a total.
  foreach v_figure in array v_figures loop
    v_path := string_to_array(v_figure, '.');
    select jsonb_object_agg(k.code, (v_raw -> k.code) #> v_path) into v_cells from unnest(v_listed) as k (code);
    v_column := private.campus_cells(v_cells,
      case when v_path[1] = 'members' then (v_all #>> v_path)::bigint end);
    if v_column is null then
      -- Nothing hides it: neither the campuses nor the total are given.
      select jsonb_object_agg(k.code, 'hidden'::text) into v_column from unnest(v_listed) as k (code);
      v_out := jsonb_set(v_out, v_path, '"hidden"');
    elsif v_one then
      v_out := jsonb_set(v_out, v_path, v_column -> v_picked);
    elsif v_path[1] in ('reliability', 'sanctions') then
      -- Breakdowns by kind show <5 on the page of every campus too (06 §9.14).
      v_out := jsonb_set(v_out, v_path, private.small_count((v_out #>> v_path)::bigint));
    end if;
    v_shown := v_shown || jsonb_build_object(v_figure, v_column);
  end loop;

  -- A rate would give away a hidden count.
  if jsonb_typeof(v_out #> '{seats,offered}') <> 'number' or jsonb_typeof(v_out #> '{seats,booked}') <> 'number' then
    v_out := jsonb_set(v_out, '{seats,fill_rate}', 'null');
  end if;
  v_split := v_out #> '{members,by_role}';
  v_out := jsonb_set(v_out, '{members,by_role}', coalesce(case
      when not v_one or (jsonb_typeof(v_out #> '{members,active}') = 'number'
          and (select sum(e.value::bigint) from jsonb_each_text(v_split) as e) >= 5)
        then private.role_split(v_split)
    end, 'null'::jsonb));

  -- 06 §9.14 "By campus": active ones first, then closed ones that had trips in the period.
  select coalesce(jsonb_agg(jsonb_build_object(
      'campus_id', c.id, 'code', c.code, 'short_name', c.short_name, 'active', c.active,
      'active_members', v_shown #> array['members.active', c.code],
      'active_drivers', v_shown #> array['members.active_drivers', c.code],
      'published', v_shown #> array['trips.published', c.code],
      'completed', v_shown #> array['trips.completed', c.code],
      'cancelled_by_driver', v_shown #> array['trips.cancelled_by_driver', c.code],
      'cancelled_late', v_shown #> array['trips.cancelled_late', c.code],
      'seats_offered', v_shown #> array['seats.offered', c.code],
      'seats_booked', v_shown #> array['seats.booked', c.code],
      'requests_created', v_shown #> array['requests.created', c.code],
      'reports_opened', v_shown #> array['reports.opened', c.code])
    order by c.active desc, c.sort, c.code), '[]'::jsonb)
    into v_campuses
    from public.campuses as c
   where (p_campus_id is null or c.id = p_campus_id)
     and (c.active or (v_raw #>> array[c.code, 'trips', 'published'])::bigint > 0);

  return jsonb_build_object('from', p_from, 'to', p_to, 'campus_id', p_campus_id) || v_out
    || jsonb_build_object('by_campus', v_campuses);
end;
$$;
revoke all on function public.admin_stats(date, date, uuid) from public, anon, service_role;
grant execute on function public.admin_stats(date, date, uuid) to authenticated;
comment on function public.admin_stats(date, date, uuid) is
  'The console Stats numbers for a period (06 §9.14): moderator or admin with MFA; aggregates only, no id, name, e-mail or coordinate; counts from 1 to 4 show <5 in breakdowns and for one campus; reports the caller is a party to are not counted; not audited.';
