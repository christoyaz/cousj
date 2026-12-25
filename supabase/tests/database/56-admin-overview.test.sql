-- B46 (design 06 §9.2, §8.1, §10; 02 §6.7; 08 §13): public.admin_overview(p_campus_id), the counts behind the Overview
-- and the sidebar badges. Counts only: the Campuses, Reports and Contests tiles (the X tiles come with their steps).
-- Who may execute it is the generated matrix (supabase/tests/rpc/admin_overview); this file proves what it counts.
-- Fictitious personas; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(37);
set local search_path = "$user", public, extensions;
-- The fixtures below are written by hand as the owner, past the triggers; the reads run with them on again.
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$
  select c.id from public.campuses as c where c.code = p_code
$$;

-- Runs one statement as a persona (aal2 for MOD and ADM): its result as jsonb, or {state, message} when it raises.
create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.overview(p_code text default 'MOD', p_campus text default null) returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_overview(%L)', pg_temp.campus(p_campus)))
$$;
-- One campus's row of the Campuses tile.
create function pg_temp.row(p_dto jsonb, p_code text) returns jsonb
language sql immutable as $$
  select e from jsonb_array_elements(p_dto -> 'campuses') as t (e) where e ->> 'code' = p_code
$$;

-- Fixtures (personas.sql): T1 at CST tomorrow (1 seat booked), T2 at CSM in 2 days, 3 open pins at CST, RP1 (in_review,
-- taken by MOD, on T1), DP1 (open, on T1). More, as the owner:
-- Trips at CSM: T3 in 10 days (outside the week), T4 cancelled in 3 days, T5 scheduled in 3 days with 2 seats booked,
-- T7 scheduled with 3 seats booked but a day in the past, T8 lapsed in 4 days with 3 seats booked (neither is counted).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, cancelled_at, route_line, route_distance_m,
  route_duration_s, route_version)
select v.id::uuid, t.occurrence_date + v.shift, t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label,
  t.departure_at + v.shift * interval '1 day', t.latest_arrival_at + v.shift * interval '1 day',
  t.planned_arrival_at + v.shift * interval '1 day', t.window_end_at + v.shift * interval '1 day', t.seats_total,
  v.booked, v.status::public.trip_status, case when v.status = 'cancelled' then now() end, t.route_line, t.route_distance_m, t.route_duration_s, t.route_version
from public.trips as t
cross join (values ('b4400000-0000-4000-8000-000000000003', 8, 2, 'scheduled'),
                   ('b4400000-0000-4000-8000-000000000004', 1, 0, 'cancelled'),
                   ('b4400000-0000-4000-8000-000000000005', 1, 2, 'scheduled'),
                   ('b4400000-0000-4000-8000-000000000007', -3, 3, 'scheduled'),
                   ('b4400000-0000-4000-8000-000000000008', 2, 3, 'lapsed')) as v (id, shift, booked, status)
where t.id = 'a2800000-0000-4000-8000-000000000002';
-- T6 at the closed fixture campus FXTC (its reports and contests still count under that filter, never in the tile).
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, route_line, route_distance_m,
  route_duration_s, route_version)
select 'b4400000-0000-4000-8000-000000000006', t.occurrence_date + 4, t.driver_id, pg_temp.campus('FXTC'), t.direction,
  t.home_pin, t.home_label, t.departure_at + interval '4 days', t.latest_arrival_at + interval '4 days',
  t.planned_arrival_at + interval '4 days', t.window_end_at + interval '4 days', t.seats_total,
  1, t.status, t.route_line, t.route_distance_m, t.route_duration_s, t.route_version
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002';
-- At CSM, a cancelled pin and an open pin whose time to expire has passed (only live open pins count).
insert into public.passenger_requests (passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date,
  local_time, needed_at, status, expires_at)
select p.passenger_id, pg_temp.campus('CSM'), p.direction, p.pin, p.pin_label, p.time_kind, p.local_date, p.local_time,
  p.needed_at, v.status::public.passenger_request_status, v.expires
from (select * from public.passenger_requests as q where q.campus_id = pg_temp.campus('CST') limit 1) as p
cross join (values ('cancelled', now() + interval '1 hour'), ('open', now() - interval '1 hour')) as v (status, expires);
-- Reports: R2 escalated (2 days old, no trip), R3 open (3 days, overdue), R4 dismissed, R5 open on T2 (CSM, 1 hour),
-- R6 open and filed by ADM (1 hour: ADM is a party), R7 in_review, taken by ADM, on T1 (60 hours), R8 open on T6 (FXTC, 2 hours),
-- R9 open and already assigned to MOD (no trip, 1 hour: not "open unassigned"), R10 open for exactly 48 hours (no trip: not overdue yet).
insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, category, source, note, evidence,
  status, assigned_to, created_at, closed_at, closed_by, resolution_reason)
select v.id::uuid, rp.user_id, 'member', tg.user_id, v.trip::uuid, v.category::public.report_category,
  v.source::public.report_source, v.note, jsonb_build_object('schema', 1, 'captured_at', now(), 'messages', '[]'::jsonb),
  v.status::public.report_status, case when v.assignee is not null then pg_temp.uid(v.assignee) end,
  now() - v.age::interval, case when v.status = 'dismissed' then now() - interval '4 days' end,
  case when v.status = 'dismissed' then pg_temp.uid('MOD') end,
  case when v.status = 'dismissed' then 'No rule was broken.' end
from (values
  ('a3900000-0000-4000-8000-000000000002', 'U-REQ', 'U-DRV', null, 'harassment', 'chat', 'He kept messaging me.', 'escalated', null, '2 days'),
  ('a3900000-0000-4000-8000-000000000003', 'U-ACC', 'U-SUS', null, 'spam', 'profile', 'A spam link.', 'open', null, '3 days'),
  ('a3900000-0000-4000-8000-000000000004', 'U-UNR', 'U-BLK', null, 'other', 'trip', 'Not a real trip.', 'dismissed', null, '5 days'),
  ('a3900000-0000-4000-8000-000000000005', 'U-UNR', 'U-BLK', 'a2800000-0000-4000-8000-000000000002', 'other', 'trip', 'Late again.', 'open', null, '1 hour'),
  ('a3900000-0000-4000-8000-000000000006', 'ADM', 'U-SUS', null, 'spam', 'profile', 'Another spam link.', 'open', null, '1 hour'),
  ('a3900000-0000-4000-8000-000000000007', 'U-REQ', 'U-BLK', 'a2800000-0000-4000-8000-000000000001', 'other', 'chat', 'Rude.', 'in_review', 'ADM', '60 hours'),
  ('a3900000-0000-4000-8000-000000000008', 'U-UNR', 'U-BLK', 'b4400000-0000-4000-8000-000000000006', 'other', 'trip', 'Closed campus.', 'open', null, '2 hours'),
  ('a3900000-0000-4000-8000-000000000009', 'U-REQ', 'U-SUS', null, 'spam', 'profile', 'Taken already.', 'open', 'MOD', '1 hour'),
  ('a3900000-0000-4000-8000-000000000010', 'U-ACC', 'U-BLK', null, 'other', 'profile', 'Exactly at the target.', 'open', null, '48 hours')
) as v (id, reporter, target, trip, category, source, note, status, assignee, age)
join tests.personas as rp on rp.code = v.reporter
join tests.personas as tg on tg.code = v.target;
-- Contests: D2 open for 130 hours on T2 (CSM, overdue after 120), D3 withdrawn on T1, D4 open on T6 (FXTC), D5 open on T2 and opened by ADM.
insert into public.disputes (id, subject, trip_id, opened_role, window_ends_at, status, opened_at)
values ('b4400000-0000-4000-8000-0000000000d2', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000002', 'passenger',
    now() + interval '1 day', 'open', now() - interval '130 hours'),
  ('b4400000-0000-4000-8000-0000000000d3', 'passenger_no_show', 'a2800000-0000-4000-8000-000000000001', 'passenger',
    now(), 'withdrawn', now() - interval '300 hours'),
  ('b4400000-0000-4000-8000-0000000000d4', 'passenger_no_show', 'b4400000-0000-4000-8000-000000000006', 'passenger',
    now() + interval '1 day', 'open', now() - interval '1 hour');
-- D6 open for exactly 120 hours on T1 (CST): not overdue yet (the target is passed only after 120 hours).
insert into public.disputes (id, subject, trip_id, opened_role, window_ends_at, status, opened_at)
values ('b4400000-0000-4000-8000-0000000000d6', 'driver_no_show', 'a2800000-0000-4000-8000-000000000001', 'passenger',
    now() + interval '1 day', 'open', now() - interval '120 hours');
-- D5 on T2 (CSM), opened by ADM as a passenger: ADM is a party, so ADM never counts it (06 R-11).
insert into public.disputes (id, subject, trip_id, opened_by, opened_role, window_ends_at, status, opened_at)
values ('b4400000-0000-4000-8000-0000000000d5', 'driver_no_show', 'a2800000-0000-4000-8000-000000000002',
    pg_temp.uid('ADM'), 'passenger', now() + interval '1 day', 'open', now() - interval '1 hour');
select count(*) as audit_before from private.audit_log \gset

-- 1. A moderator, all campuses (06 §9.2: null counts every campus)
create temp table mod_all as select pg_temp.overview('MOD') as dto;
select is((select dto -> 'campus_id' from mod_all), 'null'::jsonb, 'the all-campuses DTO says campus_id null');
select is((select dto -> 'reports' from mod_all) - 'oldest_open_at',
  '{"open_unassigned": 5, "assigned_to_me": 1, "escalated": 1, "overdue": 1, "queue_total": 9}'::jsonb,
  'MOD: unassigned open R3, R5, R6, R8, R10 (9 in the queue, with RP1, R2, R7 and the taken R9); assigned to MOD RP1; escalated R2; overdue R3 only (72 h, past 48 h; R10 at exactly 48 h is not)');
select is((select (dto #>> '{reports,oldest_open_at}')::timestamptz from mod_all),
  (select r.created_at from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000003'),
  'the oldest open report is R3, not the dismissed R4');
select is((select dto -> 'contests' from mod_all), '{"open": 5, "overdue": 1}'::jsonb,
  'contests: DP1, D2, D4, D5 and D6 are open, D2 is overdue (130 h, D6 at exactly 120 h is not), the withdrawn D3 is not counted');
select is((select jsonb_array_length(dto -> 'campuses') from mod_all), 9, 'every active campus is listed, the closed fixture campus is not');
select is(pg_temp.row((select dto from mod_all), 'CST'),
  jsonb_build_object('campus_id', pg_temp.campus('CST'), 'code', 'CST', 'short_name',
    (select short_name from public.campuses where code = 'CST'), 'trips_next_7d', 1, 'booked_seats', 1, 'open_pins', 3),
  'CST: T1 with 1 seat booked and 3 open pins');
select is(pg_temp.row((select dto from mod_all), 'CSM') - 'campus_id' - 'short_name',
  '{"code": "CSM", "trips_next_7d": 2, "booked_seats": 2, "open_pins": 0}'::jsonb,
  'CSM: T2 and T5 in the week (T3 is 10 days out, T4 is cancelled, T7 is past, T8 is lapsed), 2 seats booked, the cancelled and the expired pins not counted');
select is((select count(*) from mod_all, jsonb_array_elements(dto -> 'campuses') as t (e)
           where e ->> 'code' not in ('CST', 'CSM') and (e ->> 'trips_next_7d')::int + (e ->> 'booked_seats')::int
             + (e ->> 'open_pins')::int > 0), 0::bigint, 'a campus with nothing is listed with 0, never hidden');
select is((select sum((e ->> 'trips_next_7d')::int) from mod_all, jsonb_array_elements(dto -> 'campuses') as t (e)),
  (select count(*) from public.trips as t join public.campuses as c on c.id = t.campus_id
   where c.active and t.status not in ('cancelled', 'lapsed') and t.departure_at >= now()
     and t.departure_at < now() + make_interval(hours => 168)),
  'the per-campus trips add up to the trips of the week');

-- 2. The campus filter (06 §9.2: items tied to a trip of that campus; a report with no trip only under all campuses)
select is((pg_temp.overview('MOD', 'CST') -> 'reports') - 'oldest_open_at',
  '{"open_unassigned": 0, "assigned_to_me": 1, "escalated": 0, "overdue": 0, "queue_total": 2}'::jsonb,
  'CST reports: RP1 (mine) and R7 only; R2 and R3 have no campus');
select is((pg_temp.overview('MOD', 'CST') #>> '{reports,oldest_open_at}')::timestamptz,
  (select r.created_at from public.reports as r where r.id = 'a3900000-0000-4000-8000-000000000007'),
  'CST: the oldest open report is R7 (60 h)');
select is(pg_temp.overview('MOD', 'CST') -> 'contests', '{"open": 2, "overdue": 0}'::jsonb, 'CST contests: DP1 and D6');
select is(pg_temp.overview('MOD', 'CST') ->> 'campus_id', pg_temp.campus('CST')::text, 'the DTO echoes the campus');
select is(jsonb_array_length(pg_temp.overview('MOD', 'CST') -> 'campuses'), 1, 'a campus filter lists that campus only');
select is((pg_temp.overview('MOD', 'CSM') -> 'reports') - 'oldest_open_at',
  '{"open_unassigned": 1, "assigned_to_me": 0, "escalated": 0, "overdue": 0, "queue_total": 1}'::jsonb, 'CSM reports: R5');
select is(pg_temp.overview('MOD', 'CSM') -> 'contests', '{"open": 2, "overdue": 1}'::jsonb, 'CSM contests: D2 (overdue) and D5');
select is((pg_temp.overview('MOD', 'FXTC') -> 'reports') - 'oldest_open_at',
  '{"open_unassigned": 1, "assigned_to_me": 0, "escalated": 0, "overdue": 0, "queue_total": 1}'::jsonb,
  'a closed campus still counts its report R8 (the filter takes any campus, only the tile lists active ones)');
select is(pg_temp.overview('MOD', 'FXTC') -> 'contests', '{"open": 1, "overdue": 0}'::jsonb, 'and its contest D4');
select is(jsonb_array_length(pg_temp.overview('MOD', 'FXTC') -> 'campuses'), 0, 'a closed campus is not listed in the Campuses tile');
select is((pg_temp.overview('MOD') #>> '{reports,queue_total}')::int,
  jsonb_array_length(pg_temp.run_as('MOD', $q$select public.admin_list_reports('{}'::jsonb, null, 100)$q$) -> 'rows'),
  'queue_total is the size of the default queue: the sidebar badge matches the list');
select is((pg_temp.overview('ADM') #>> '{reports,queue_total}')::int,
  jsonb_array_length(pg_temp.run_as('ADM', $q$select public.admin_list_reports('{}'::jsonb, null, 100)$q$) -> 'rows'),
  'and for ADM, who is a party to R6 (left out of both)');
select is((select sum(((pg_temp.overview('MOD', c.code) -> 'contests') ->> 'open')::int) from public.campuses as c ), 5::bigint,
  'the per-campus contests add up to the all-campus count (every contest has a trip)');
select is((select sum(((pg_temp.overview('MOD', c.code) -> 'reports') ->> 'queue_total')::int) from public.campuses as c ), 4::bigint,
  'the per-campus reports add up to the reports that have a trip (RP1, R5, R7, R8); the 5 with none count under all campuses only');

-- 3. Role and party (06 §5.3, R-11: a staff member never counts a report they are a party to)
create temp table adm_all as select pg_temp.overview('ADM') as dto;
select is((select dto -> 'reports' from adm_all) - 'oldest_open_at',
  '{"open_unassigned": 4, "assigned_to_me": 1, "escalated": 1, "overdue": 1, "queue_total": 8}'::jsonb,
  'ADM: R6 (filed by ADM) is not counted; R7 is assigned to ADM; RP1 and R9 are not');
select is((select dto -> 'contests' from adm_all), '{"open": 4, "overdue": 1}'::jsonb, 'ADM, a party to D5, counts every other contest but not D5');
select is((pg_temp.overview('ADM') #>> '{contests,open}')::int,
  jsonb_array_length(pg_temp.run_as('ADM', $q$select public.admin_list_disputes('{}'::jsonb, null, 50)$q$) -> 'rows'),
  'the contests count is the size of the contests queue for ADM');
select is((pg_temp.overview('MOD') #>> '{contests,open}')::int,
  jsonb_array_length(pg_temp.run_as('MOD', $q$select public.admin_list_disputes('{}'::jsonb, null, 50)$q$) -> 'rows'),
  'and for MOD');
select is((select array_agg(k order by k) from adm_all, jsonb_object_keys(dto) as k),
  array['campus_id', 'campuses', 'contests', 'reports'], 'only the Core tiles: no fuel, vehicle, traffic or wallet tile yet');
select is((select array_agg(k order by k) from mod_all, jsonb_object_keys(dto) as k),
  array['campus_id', 'campuses', 'contests', 'reports'], 'a moderator gets the same tiles');
select is((select (dto -> 'reports') - 'assigned_to_me' - 'open_unassigned' - 'overdue' - 'queue_total' from adm_all),
  (select (dto -> 'reports') - 'assigned_to_me' - 'open_unassigned' - 'overdue' - 'queue_total' from mod_all), 'both roles see the same escalated count and oldest age');

-- 4. Counts only: no id, name, e-mail or coordinate leaves (08 §13)
select is((select array_agg(distinct k order by k) from mod_all, jsonb_path_query(dto, 'strict $.**') as v,
             jsonb_object_keys(case when jsonb_typeof(v) = 'object' then v else '{}'::jsonb end) as k),
  array['assigned_to_me', 'booked_seats', 'campus_id', 'campuses', 'code', 'contests', 'escalated', 'oldest_open_at',
        'open', 'open_pins', 'open_unassigned', 'overdue', 'queue_total', 'reports', 'short_name', 'trips_next_7d'],
  'every key in the DTO is a count, a time, or a campus label: no person, e-mail, name or coordinate key anywhere');
select is((select count(*) from mod_all, jsonb_path_query(dto, '$.**') as v
           where jsonb_typeof(v) = 'string' and v #>> '{}' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-'), 9::bigint,
  'the only uuids are the nine campus ids of the Campuses tile: none for a person, a report or a contest');
select is((select count(*) from private.audit_log), :audit_before::bigint,
  'the reads wrote no audit row (06 §10: the overview is not audited)');

-- 5. Refusals
select is(pg_temp.run_as('MOD', $$select public.admin_overview('b4400000-0000-4000-8000-0000000000ff')$$) ->> 'message', 'invalid_input',
  'an unknown campus id is invalid_input');
select is(pg_temp.run_as('MOD', $$select public.admin_overview('b4400000-0000-4000-8000-0000000000ff')$$) ->> 'state', 'PT400',
  'and it answers PT400');
select is(pg_temp.run_as('U-DRV', 'select public.admin_overview()') ->> 'message', 'forbidden', 'a member is refused');
select is(pg_temp.run_as('U-SUS', 'select public.admin_overview()') ->> 'message', 'forbidden', 'a suspended member is refused');

select * from finish();
rollback;
