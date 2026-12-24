-- B95 (design 06 §9.14 operational metrics, §10; 08 R-11): public.admin_stats(p_from, p_to, p_campus_id). What it counts
-- over a seeded period in 2031, which no persona fixture touches, for every campus together and for one campus. Who may
-- execute it is the generated matrix (supabase/tests/rpc/admin_stats). Fictitious rows; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(27);
set local search_path = "$user", public, extensions;
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.campus(p_code text) returns uuid
language sql stable as $$ select c.id from public.campuses as c where c.code = p_code $$;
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
create function pg_temp.stats(p_from date default '2031-03-01', p_to date default '2031-03-31', p_campus text default null)
returns jsonb language sql as $$
  select pg_temp.run_as('MOD', format('select public.admin_stats(%L, %L, %L)', p_from, p_to, pg_temp.campus(p_campus)))
$$;
create function pg_temp.row(p_dto jsonb, p_code text) returns jsonb
language sql immutable as $$
  select e from jsonb_array_elements(p_dto -> 'by_campus') as t (e) where e ->> 'code' = p_code
$$;

-- Trips copied from persona trip T1 (to campus), moved into the period. Six at CST with U-DRV: 1 to 4 completed, 5
-- cancelled late by the driver, 6 lapsed. One at CSM with U-SUS. One just before the period (Beirut time) and one at
-- its last minute.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, cancelled_at, cancelled_by,
  late_cancel, route_line, route_distance_m, route_duration_s, route_version)
select v.id::uuid, (v.at::timestamp at time zone 'Asia/Beirut')::date, pg_temp.uid(v.driver), pg_temp.campus(v.campus),
  t.direction, t.home_pin, t.home_label, v.at::timestamp at time zone 'Asia/Beirut',
  (v.at::timestamp at time zone 'Asia/Beirut') + interval '1 hour', (v.at::timestamp at time zone 'Asia/Beirut') + interval '1 hour',
  (v.at::timestamp at time zone 'Asia/Beirut') + interval '1 hour', 4, v.booked, v.status::public.trip_status,
  case when v.status = 'cancelled' then now() end, case when v.status = 'cancelled' then 'member'::public.actor_kind end,
  case when v.status = 'cancelled' then true end, t.route_line, t.route_distance_m, t.route_duration_s, t.route_version
from public.trips as t
cross join (values
  ('b9500000-0000-4000-8000-000000000001', '2031-03-01 00:00', 'U-DRV', 'CST', 3, 'completed'),
  ('b9500000-0000-4000-8000-000000000002', '2031-03-02 08:00', 'U-DRV', 'CST', 2, 'completed'),
  ('b9500000-0000-4000-8000-000000000003', '2031-03-03 08:00', 'U-DRV', 'CST', 1, 'completed'),
  ('b9500000-0000-4000-8000-000000000004', '2031-03-04 08:00', 'U-DRV', 'CST', 0, 'completed'),
  ('b9500000-0000-4000-8000-000000000005', '2031-03-05 08:00', 'U-DRV', 'CST', 0, 'cancelled'),
  ('b9500000-0000-4000-8000-000000000006', '2031-03-06 08:00', 'U-DRV', 'CST', 0, 'lapsed'),
  ('b9500000-0000-4000-8000-000000000007', '2031-03-07 08:00', 'U-SUS', 'CSM', 2, 'completed'),
  ('b9500000-0000-4000-8000-000000000008', '2031-02-28 23:59', 'U-DRV', 'CST', 4, 'completed'),
  ('b9500000-0000-4000-8000-000000000009', '2031-03-31 23:59', 'U-DRV', 'CST', 0, 'completed')
) as v (id, at, driver, campus, booked, status)
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- Seats: U-ACC and U-REQ ride on trip 1; U-REQ's seat on trip 2 was cancelled.
insert into public.bookings (trip_id, passenger_id, driver_id, status, window_start_at, window_end_at, edit_seq_seen, pickup_label, cancelled_at)
select v.trip::uuid, pg_temp.uid(v.who), pg_temp.uid('U-DRV'), v.status::public.booking_status,
  timestamptz '2031-03-01 08:00+02', timestamptz '2031-03-01 09:00+02', 1, 'Fixture stop',
  case when v.status = 'cancelled_by_passenger' then now() end
from (values ('b9500000-0000-4000-8000-000000000001', 'U-ACC', 'completed'),
  ('b9500000-0000-4000-8000-000000000001', 'U-REQ', 'completed'),
  ('b9500000-0000-4000-8000-000000000002', 'U-REQ', 'cancelled_by_passenger')) as v (trip, who, status);

-- Requests at CST: accepted, declined, expired, withdrawn, one still pending; an invite is not a request.
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, status, expires_at, created_at, pickup_label, booking_id)
select v.kind::public.ride_request_kind, v.trip::uuid, pg_temp.uid(v.who), pg_temp.uid('U-DRV'),
  v.status::public.ride_request_status, timestamptz '2031-03-02 00:00+02', timestamptz '2031-03-01 12:00+02', 'Fixture stop',
  case when v.status = 'accepted' then gen_random_uuid() end
from (values ('request', 'b9500000-0000-4000-8000-000000000001', 'U-ACC', 'accepted'),
  ('request', 'b9500000-0000-4000-8000-000000000002', 'U-ACC', 'declined'),
  ('request', 'b9500000-0000-4000-8000-000000000003', 'U-ACC', 'expired'),
  ('request', 'b9500000-0000-4000-8000-000000000004', 'U-ACC', 'withdrawn'),
  ('request', 'b9500000-0000-4000-8000-000000000009', 'U-ACC', 'pending'),
  ('invite', 'b9500000-0000-4000-8000-000000000009', 'U-REQ', 'accepted')) as v (kind, trip, who, status);

-- Reliability: one late cancel and one no-show that count, one voided no-show that doesn't.
insert into public.reliability_events (user_id, role, kind, trip_id, status, created_at)
select pg_temp.uid('U-DRV'), 'driver', v.kind::public.reliability_kind, v.trip::uuid,
  v.status::public.reliability_status, timestamptz '2031-03-05 09:00+02'
from (values ('late_cancel', 'confirmed', 'b9500000-0000-4000-8000-000000000005'),
  ('no_show', 'pending', 'b9500000-0000-4000-8000-000000000001'),
  ('no_show', 'voided', 'b9500000-0000-4000-8000-000000000002')) as v (kind, status, trip);

-- Reports: opened in the period on a CST trip (first action after 2 hours, closed), one with no trip (first action after
-- 4 hours), and one the moderator MOD is a party to (never counted for MOD, 06 R-11).
insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, category, source, note, evidence,
  status, created_at, closed_at, closed_by, resolution_reason)
select v.id::uuid, pg_temp.uid(v.rp), 'member', pg_temp.uid(v.tg), v.trip::uuid, 'spam', 'profile', 'A spam link.',
  jsonb_build_object('schema', 1, 'captured_at', now(), 'messages', '[]'::jsonb), v.status::public.report_status,
  v.at::timestamptz, case when v.status = 'dismissed' then v.at::timestamptz + interval '1 day' end,
  case when v.status = 'dismissed' then pg_temp.uid('ADM') end,
  case when v.status = 'dismissed' then 'No rule was broken.' end
from (values
  ('b9500000-0000-4000-8000-0000000000a1', 'U-ACC', 'U-DRV', 'b9500000-0000-4000-8000-000000000001', 'dismissed', '2031-03-02 10:00+02'),
  ('b9500000-0000-4000-8000-0000000000a2', 'U-REQ', 'U-SUS', null, 'open', '2031-03-03 10:00+02'),
  ('b9500000-0000-4000-8000-0000000000a3', 'MOD', 'U-SUS', null, 'open', '2031-03-03 10:00+02')
) as v (id, rp, tg, trip, status, at);
-- A view is not an action.
insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, prev_hash, row_hash)
select v.at::timestamptz, pg_temp.uid('ADM'), 'admin', v.action, 'report', v.id, '\x00', '\x00'
from (values
  ('2031-03-02 11:00+02', 'report.view', 'b9500000-0000-4000-8000-0000000000a1'),
  ('2031-03-02 12:00+02', 'report.assign', 'b9500000-0000-4000-8000-0000000000a1'),
  ('2031-03-03 14:00+02', 'report.assign', 'b9500000-0000-4000-8000-0000000000a2')) as v (at, action, id);

insert into public.moderation_actions (target_user_id, moderator_id, action, report_ids, reason, created_at, suspend_days, ends_at, lifts_action_id)
select pg_temp.uid('U-SUS'), pg_temp.uid('ADM'), v.action::public.moderation_action_kind,
  case when v.report is not null then array[v.report::uuid] else '{}' end, 'A fixture reason.',
  timestamptz '2031-03-04 10:00+02', v.days, case when v.days is not null then timestamptz '2031-03-11 10:00+02' end,
  case when v.action = 'lift' then gen_random_uuid() end
from (values ('warn', 'b9500000-0000-4000-8000-0000000000a1', null::smallint), ('suspend', null, 7::smallint),
  ('lift', null, null)) as v (action, report, days);

create temp table dto as select pg_temp.stats() as j;
create temp table cst as select pg_temp.stats(p_campus => 'CST') as j;

select is((select j -> 'trips' from dto),
  '{"published": 8, "completed": 6, "cancelled_by_driver": 1, "cancelled_late": 1}'::jsonb,
  'trips that depart in the period, by Beirut dates, both ends included');
select is((select j -> 'seats' from dto), '{"offered": 24, "booked": 8, "fill_rate": 33}'::jsonb,
  'seats of trips that were not cancelled or lapsed, and the share booked');
select is((select j -> 'requests' from dto),
  '{"created": 5, "accepted": 1, "declined": 1, "expired": 1, "withdrawn": 1}'::jsonb,
  'requests created in the period, not invites');
select is((select j -> 'reliability' from dto), '{"late_cancel": "<5", "no_show": "<5"}'::jsonb,
  'a kind with 1 to 4 events shows <5; a voided event is not counted');
select is((select j -> 'sanctions' from dto), '{"warn": "<5", "suspend": "<5", "ban": 0}'::jsonb,
  'sanctions by type; a lift is not one, and none shows 0');
select is((select j -> 'reports' from dto), '{"opened": 2, "closed": 1, "median_first_action_h": 3.0}'::jsonb,
  'reports opened and closed, the median hours to the first action, without the one the caller is a party to');
select is((select j #>> '{members,active}' from dto), '4', 'two drivers and two passengers with a confirmed seat');
select is((select j #>> '{members,active_drivers}' from dto), '2', 'U-DRV and U-SUS drove');
select is((select (j #>> '{members,total}')::int from dto),
  (select count(*)::int from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
    where pp.account_status <> 'deleting' and p.created_at < timestamptz '2031-04-01 00:00+03'),
  'every account that existed at the end of the period');
select is((select j #>> '{members,new}' from dto), '0', 'nobody joined in the period');
select is((select pg_temp.row(j, 'CST') - 'campus_id' - 'short_name' from dto),
  '{"code": "CST", "active_members": "<5", "active_drivers": "<5", "published": 7, "completed": 5,
    "cancelled_by_driver": "<5", "cancelled_late": "<5", "seats_offered": 20, "seats_booked": 6, "requests_created": 5,
    "reports_opened": "<5"}'::jsonb,
  'the CST row, with every count from 1 to 4 shown as <5');
select is((select pg_temp.row(j, 'CSM') ->> 'seats_offered' from dto), '<5', 'a small campus cell shows <5');
select is((select pg_temp.row(j, 'FXTC') from dto), null, 'a closed campus with no trip in the period has no row');
select is((select count(*)::int from dto, jsonb_array_elements(j -> 'by_campus') as c (e),
    jsonb_each(c.e - 'campus_id' - 'code' - 'short_name') as k
  where c.e ->> 'code' not in ('CST', 'CSM') and k.value <> '0'::jsonb), 0,
  'every other active campus has a row of zeros');

select is((select j -> 'trips' from cst),
  '{"published": 7, "completed": 5, "cancelled_by_driver": "<5", "cancelled_late": "<5"}'::jsonb,
  'one campus: its trips only, and a small count shows <5');
select is((select j -> 'members' from cst),
  '{"total": null, "new": null, "active": "<5", "active_drivers": "<5", "by_role": null}'::jsonb,
  'one campus with fewer than 5 active members: no role breakdown');
select is((select jsonb_array_length(j -> 'by_campus') from cst), 1, 'one campus: one row');
select is((select j -> 'reports' from cst), '{"opened": "<5", "closed": "<5", "median_first_action_h": null}'::jsonb,
  'the median of fewer than 5 reports is not shown for a campus');
select is((select j -> 'sanctions' from cst), '{"warn": "<5", "suspend": 0, "ban": 0}'::jsonb,
  'a sanction with no report of a campus trip is counted only for every campus together');

-- The role breakdown with 5 or more.
select ok((select jsonb_typeof(j #> '{members,by_role}') = 'object' from dto), 'every campus: members by role');
select is((select array_agg(k order by k) from dto, jsonb_object_keys(j #> '{members,by_role}') as k),
  array['psg', 'student', 'teacher', 'unset'], 'the roles, and members with none');

-- No field names a person.
select ok((select j::text !~ (select string_agg(user_id::text, '|') from tests.personas) from dto), 'no member id');
select ok((select j::text !~* 'lina|fares|@' from dto), 'no name and no e-mail');

-- The period.
select is(pg_temp.stats('2031-03-31', '2031-03-01') ->> 'message', 'invalid_input', 'the end before the start');
select is(pg_temp.stats('2030-01-01', '2031-01-01') ->> 'message', null, '366 days are allowed');
select is(pg_temp.stats('2030-01-01', '2031-01-02') ->> 'message', 'invalid_input', '367 days are not');
select is(pg_temp.run_as('MOD', 'select public.admin_stats(null, ''2031-03-31'')') ->> 'message', 'invalid_input',
  'a missing date');

select * from finish();
rollback;
