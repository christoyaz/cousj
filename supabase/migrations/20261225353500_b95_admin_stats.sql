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
--    lapsed. A member belongs to no campus, so under a campus filter "total" and "new" are null and there is no
--    split by role.
--  * The roles of every account are those of the accounts that exist now, whatever the period, so that moving a date
--    never isolates one member's role.
--  * "First action" is the first assign, escalate or dismiss audit row on the report, or the first moderation action
--    that names it, whichever is earlier. Filing a report is not an action.
--  * 06 §9.14 small numbers: a count from 1 to 4 is "<5" in every breakdown (role, kind, campus row), and in every
--    figure once one campus is picked. The server does it, so the count never leaves the database. In the role split,
--    where the total would let hidden cells be worked out, every other cell of 5 or more is "hidden" too, and the
--    split is left out when that still gives the hidden values (private.role_split).
--    A campus's figures are grouped with those they can be worked out from; once one campus has a count from 1 to 4,
--    every campus's figures of that group are "hidden", in the table and when picked, no closed campus is listed, and
--    with a single open campus the totals are too, so that no total gives the small count away (the PC manager's
--    condition of 26 Dec). One campus has no role split.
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
  v_active_ids uuid[];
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
  select count(*), count(*) filter (where a.drove), array_agg(a.member_id)
    into v_active, v_drivers, v_active_ids from active as a;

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
             and (not v_one or p.id = any (v_active_ids))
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
  -- Every figure a campus has of its own, grouped with those it can be worked out from: who drove or rode, the trips
  -- and seats they did it on, the requests for those trips, the reports about them and the late cancellations (each one
  -- a reliability event too) give each other away.
  v_groups constant jsonb := '[
    ["members.active", "members.active_drivers", "trips.published", "trips.completed", "trips.cancelled_by_driver",
      "trips.cancelled_late", "seats.offered", "seats.booked", "requests.created", "requests.accepted",
      "requests.declined", "requests.expired", "requests.withdrawn", "reports.opened", "reports.closed",
      "reliability.late_cancel"],
    ["reliability.no_show"], ["reliability.late_arrival"],
    ["sanctions.warn"], ["sanctions.suspend"], ["sanctions.ban"]]';
  v_start timestamptz;
  v_end timestamptz;
  v_all jsonb;
  v_out jsonb;
  v_raw jsonb := '{}'; -- by campus code
  v_shown jsonb := '{}'; -- by figure, then campus code
  v_picked text;
  v_group jsonb;
  v_figure text;
  v_path text[];
  v_small boolean;
  v_kept boolean := false; -- the group of the table is kept back
  v_alone boolean; -- with one campus open, its total is that campus
  v_column jsonb;
  v_campus record;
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
  v_out := case when v_one then v_raw -> v_picked else v_all end;
  select count(*) < 2 into v_alone from public.campuses as c where c.active;

  -- A hidden cell must not be computable from the totals beside it (06 §9.14). Once any campus has a figure from 1 to
  -- 4, no campus shows any figure of its group, in the table or when picked, zeros included: the total of every campus
  -- then says nothing about one of them. Every campus is looked at, listed or not, so the answer does not move with the
  -- campus picked.
  for v_group in select g.value from jsonb_array_elements(v_groups) as g loop
    select exists (
      select 1 from jsonb_each(v_raw) as k cross join jsonb_array_elements_text(v_group) as f (name)
       where (k.value #>> string_to_array(f.name, '.'))::bigint between 1 and 4) into v_small;
    v_kept := v_kept or (v_small and v_group ? 'trips.published');
    -- Events and sanctions happen on the trips: a campus that showed them would say where the trips are.
    v_small := v_small or v_kept;
    for v_figure in select f.name from jsonb_array_elements_text(v_group) as f (name) loop
      v_path := string_to_array(v_figure, '.');
      select jsonb_object_agg(k.key, case when v_small then '"hidden"'::jsonb else k.value #> v_path end)
        into v_column from jsonb_each(v_raw) as k;
      v_shown := v_shown || jsonb_build_object(v_figure, v_column);
      if v_one then
        v_out := jsonb_set(v_out, v_path, v_column -> v_picked);
      elsif v_small and v_alone then
        v_out := jsonb_set(v_out, v_path, '"hidden"');
      elsif v_path[1] in ('reliability', 'sanctions') then
        -- Breakdowns by kind show <5 on the page of every campus too (06 §9.14).
        v_out := jsonb_set(v_out, v_path, private.small_count((v_out #>> v_path)::bigint));
      end if;
    end loop;
  end loop;

  -- Each late cancelled trip writes one event: at 4 trips the events are at least 4, and "<5" would say exactly 4. The
  -- total is kept back whatever it holds, or "hidden" would say the same. A picked campus is covered by its group.
  if not v_one and (v_all #>> '{trips,cancelled_late}')::bigint = 4 then
    v_out := jsonb_set(v_out, '{reliability,late_cancel}', '"hidden"');
  end if;
  if jsonb_typeof(v_out #> '{reports,opened}') <> 'number' then
    v_out := jsonb_set(v_out, '{reports,median_first_action_h}', 'null');
  end if;
  -- A rate would give away a hidden count.
  if jsonb_typeof(v_out #> '{seats,offered}') <> 'number' or jsonb_typeof(v_out #> '{seats,booked}') <> 'number' then
    v_out := jsonb_set(v_out, '{seats,fill_rate}', 'null');
  end if;
  -- No role split for one campus: beside the split of every account it would give a small role away.
  v_out := jsonb_set(v_out, '{members,by_role}',
    coalesce(case when not v_one then private.role_split(v_out #> '{members,by_role}') end, 'null'::jsonb));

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
     and (c.active or (not v_kept and (v_raw #>> array[c.code, 'trips', 'published'])::bigint > 0));

  return jsonb_build_object('from', p_from, 'to', p_to, 'campus_id', p_campus_id) || v_out
    || jsonb_build_object('by_campus', v_campuses);
end;
$$;
revoke all on function public.admin_stats(date, date, uuid) from public, anon, service_role;
grant execute on function public.admin_stats(date, date, uuid) to authenticated;
comment on function public.admin_stats(date, date, uuid) is
  'The console Stats numbers for a period (06 §9.14): moderator or admin with MFA; aggregates only, no id, name, e-mail or coordinate; counts from 1 to 4 show <5 in breakdowns and for one campus; reports the caller is a party to are not counted; not audited.';
