-- B95 (design 06 §9.14 operational metrics, §10; 08 R-11): public.admin_stats(p_from, p_to, p_campus_id). What it counts
-- over a seeded period in 2031, which no persona fixture touches, for every campus together and for one campus. Who may
-- execute it is the generated matrix (supabase/tests/rpc/admin_stats). Fictitious rows; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(60);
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
-- What was counted for a campus, before anything is hidden.
create function pg_temp.counted(p_campus uuid) returns jsonb
language sql as $$
  select private.stats_raw(pg_temp.uid('MOD'), '2031-03-01 00:00+02', '2031-04-01 00:00+03', p_campus)
$$;
create function pg_temp.counted_between(p_from date, p_to date, p_code text) returns jsonb
language sql as $$
  select private.stats_raw(pg_temp.uid('MOD'), p_from::timestamp at time zone 'Asia/Beirut',
    p_to::timestamp at time zone 'Asia/Beirut', pg_temp.campus(p_code))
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
  ('b9500000-0000-4000-8000-000000000009', '2031-03-31 23:59', 'U-DRV', 'CST', 0, 'completed'),
  ('b9500000-0000-4000-8000-000000000010', '2031-03-08 08:00', 'U-DRV', 'CST', 0, 'cancelled'),
  ('b9500000-0000-4000-8000-000000000011', '2031-03-09 08:00', 'U-DRV', 'CST', 0, 'cancelled')
) as v (id, at, driver, campus, booked, status)
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- Trip 10 was cancelled by the driver in good time, trip 11 by the system.
update public.trips set late_cancel = false where id = 'b9500000-0000-4000-8000-000000000010';
update public.trips set cancelled_by = 'system' where id = 'b9500000-0000-4000-8000-000000000011';
-- Every account is a student, but U-SUS (PSG) and one who joins in the period (teacher).
update public.profiles set badge = 'student';
update public.profiles set badge = 'psg' where id = pg_temp.uid('U-SUS');
insert into public.profiles (id, first_name, last_name, badge, created_at)
values ('b9500000-0000-4000-8000-0000000000f1', 'Nour', 'Sample', 'teacher', '2031-03-10 10:00+02');
insert into public.profile_private (user_id) values ('b9500000-0000-4000-8000-0000000000f1');

-- Seats: U-ACC and U-REQ ride on trip 1, ADM and MOD on trip 3; U-REQ's seat on trip 2 was cancelled.
insert into public.bookings (trip_id, passenger_id, driver_id, status, window_start_at, window_end_at, edit_seq_seen, pickup_label, cancelled_at)
select v.trip::uuid, pg_temp.uid(v.who), pg_temp.uid('U-DRV'), v.status::public.booking_status,
  timestamptz '2031-03-01 08:00+02', timestamptz '2031-03-01 09:00+02', 1, 'Fixture stop',
  case when v.status = 'cancelled_by_passenger' then now() end
from (values ('b9500000-0000-4000-8000-000000000001', 'U-ACC', 'completed'),
  ('b9500000-0000-4000-8000-000000000001', 'U-REQ', 'completed'),
  ('b9500000-0000-4000-8000-000000000002', 'U-REQ', 'cancelled_by_passenger'),
  ('b9500000-0000-4000-8000-000000000003', 'ADM', 'completed'),
  ('b9500000-0000-4000-8000-000000000003', 'MOD', 'completed')) as v (trip, who, status);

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

-- Reliability: one late cancel, one no-show and one late arrival that count, one voided no-show that doesn't.
insert into public.reliability_events (user_id, role, kind, trip_id, status, created_at, minutes_late)
select pg_temp.uid('U-DRV'), 'driver', v.kind::public.reliability_kind, v.trip::uuid,
  v.status::public.reliability_status, timestamptz '2031-03-05 09:00+02',
  case when v.kind = 'late_arrival' then 20 end
from (values ('late_cancel', 'confirmed', 'b9500000-0000-4000-8000-000000000005'),
  ('no_show', 'pending', 'b9500000-0000-4000-8000-000000000001'),
  ('no_show', 'voided', 'b9500000-0000-4000-8000-000000000002'),
  ('late_arrival', 'confirmed', 'b9500000-0000-4000-8000-000000000003')) as v (kind, status, trip);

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
  ('b9500000-0000-4000-8000-0000000000a3', 'MOD', 'U-SUS', 'b9500000-0000-4000-8000-000000000007', 'open',
    '2031-03-03 10:00+02'),
  ('b9500000-0000-4000-8000-0000000000a4', 'U-ACC', 'U-SUS', null, 'open', '2031-03-04 04:00+02'),
  ('b9500000-0000-4000-8000-0000000000a5', 'U-REQ', 'U-SUS', null, 'open', '2031-03-03 10:00+02')
) as v (id, rp, tg, trip, status, at);
-- Neither a view nor the filing (by a staff member) is an action. a4's first action is the warning below.
insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, prev_hash, row_hash)
select v.at::timestamptz, pg_temp.uid('ADM'), 'admin', v.action, 'report', v.id, '\x00', '\x00'
from (values
  ('2031-03-02 11:00+02', 'report.view', 'b9500000-0000-4000-8000-0000000000a1'),
  ('2031-03-02 12:00+02', 'report.dismiss', 'b9500000-0000-4000-8000-0000000000a1'),
  ('2031-03-03 14:00+02', 'report.escalate', 'b9500000-0000-4000-8000-0000000000a2'),
  ('2031-03-03 18:00+02', 'report.assign', 'b9500000-0000-4000-8000-0000000000a5'),
  ('2031-03-04 04:00+02', 'report.create', 'b9500000-0000-4000-8000-0000000000a4')) as v (at, action, id);

insert into public.moderation_actions (target_user_id, moderator_id, action, report_ids, reason, created_at, suspend_days, ends_at, lifts_action_id)
select pg_temp.uid('U-SUS'), pg_temp.uid('ADM'), v.action::public.moderation_action_kind,
  v.reports::uuid[], 'A fixture reason.',
  timestamptz '2031-03-04 10:00+02', v.days, case when v.days is not null then timestamptz '2031-03-11 10:00+02' end,
  case when v.action = 'lift' then gen_random_uuid() end
from (values
  ('warn', '{b9500000-0000-4000-8000-0000000000a1,b9500000-0000-4000-8000-0000000000a4}', null::smallint),
  ('suspend', '{}', 7::smallint), ('lift', '{}', null),
  -- Names the report MOD filed: MOD is never told its outcome.
  ('ban', '{b9500000-0000-4000-8000-0000000000a3}', null)) as v (action, reports, days);

-- Off until the gate: the page's read refuses, whatever the period.
select is(pg_temp.stats() ->> 'message', 'invalid_input', 'refused while features.admin_stats is off');
update public.app_settings set value = 'true' where key = 'features.admin_stats';

create temp table dto as select pg_temp.stats() as j;
create temp table cst as select pg_temp.stats(p_campus => 'CST') as j;
create temp table csm as select pg_temp.stats(p_campus => 'CSM') as j;

select is((select j -> 'trips' from dto),
  '{"published": 10, "completed": 6, "cancelled_by_driver": 2, "cancelled_late": 1}'::jsonb,
  'trips that depart in the period, by Beirut dates, both ends included; a system cancellation is not the driver''s');
select is((select j -> 'seats' from dto), '{"offered": 24, "booked": 8, "fill_rate": 33}'::jsonb,
  'seats of trips that were not cancelled or lapsed, and the share booked');
select is((select j -> 'requests' from dto),
  '{"created": 5, "accepted": 1, "declined": 1, "expired": 1, "withdrawn": 1}'::jsonb,
  'requests created in the period, not invites');
select is((select j -> 'reliability' from dto), '{"late_cancel": "<5", "no_show": "<5", "late_arrival": "<5"}'::jsonb,
  'every kind; 1 to 4 events shows <5; a voided event is not counted');
select is((select j -> 'sanctions' from dto), '{"warn": "<5", "suspend": "<5", "ban": 0}'::jsonb,
  'sanctions by type; a lift is not one, nor one on a report the caller filed');
select is(pg_temp.run_as('ADM', 'select public.admin_stats(''2031-03-01'', ''2031-03-31'')') #>> '{sanctions,ban}', '<5',
  'another staff member sees that ban counted');
select is((select j -> 'reports' from dto), '{"opened": 4, "closed": 1, "median_first_action_h": 5.0}'::jsonb,
  'reports opened and closed, the median hours to the first action, without the one the caller is a party to');
select is((select j #>> '{members,active}' from dto), '6', 'two drivers and four passengers with a confirmed seat');
select is((select j #>> '{members,active_drivers}' from dto), '2', 'U-DRV and U-SUS drove');
select is((select (j #>> '{members,total}')::int from dto),
  (select count(*)::int from public.profiles as p join public.profile_private as pp on pp.user_id = p.id
    where pp.account_status <> 'deleting' and p.created_at < timestamptz '2031-04-01 00:00+03'),
  'every account that existed at the end of the period');
select is((select j #>> '{members,new}' from dto), '1', 'one joined in the period');
select is((select j #> '{members,by_role}' from dto),
  '{"student": "hidden", "teacher": "<5", "psg": "<5", "unset": 0}'::jsonb,
  'with a small cell, every cell of 5 or more is hidden');
select is(pg_temp.stats('2030-01-01', '2030-01-31') #> '{members,by_role}', (select j #> '{members,by_role}' from dto),
  'the roles of every account do not move with the period');
select is((select pg_temp.row(j, 'CST') - 'campus_id' - 'short_name' - 'active' from dto),
  '{"code": "CST", "active_members": "hidden", "active_drivers": "hidden", "published": "hidden",
    "completed": "hidden", "cancelled_by_driver": "hidden", "cancelled_late": "hidden", "seats_offered": "hidden",
    "seats_booked": "hidden", "requests_created": "hidden", "reports_opened": "hidden"}'::jsonb,
  'a campus has a figure from 1 to 4: no campus shows that group of figures, so no total gives it away');
select is((select pg_temp.row(j, 'CSM') ->> 'seats_offered' from dto), 'hidden', 'nor does the small campus');
select is(pg_temp.counted(pg_temp.campus('CSM')) #>> '{reports,opened}', '0',
  'the caller''s own report is not counted for its campus either');
select is((select pg_temp.row(j, 'CST') ->> 'active' from dto), 'true', 'a row says whether its campus is open');
select is((select pg_temp.row(j, 'FXTC') from dto), null, 'a closed campus with no trip in the period has no row');
select is((select count(*)::int from dto, jsonb_array_elements(j -> 'by_campus') as c (e),
    jsonb_each(c.e - 'campus_id' - 'code' - 'short_name' - 'active') as k
  where k.value <> '"hidden"'::jsonb), 0, 'zeros are kept back too: they would leave the small campus alone');

select is((select j -> 'trips' from cst),
  '{"published": "hidden", "completed": "hidden", "cancelled_by_driver": "hidden", "cancelled_late": "hidden"}'::jsonb,
  'picking a campus shows nothing its row keeps back');
select is((select j -> 'members' from cst),
  '{"total": null, "new": null, "active": "hidden", "active_drivers": "hidden", "by_role": null}'::jsonb,
  'one campus: no member total, and no role split while its members are kept back');
select is((select jsonb_array_length(j -> 'by_campus') from cst), 1, 'one campus: one row');
select is((select j -> 'reports' from cst),
  '{"opened": "hidden", "closed": "hidden", "median_first_action_h": null}'::jsonb, 'nor a median of them');
select is((select jsonb_build_array(pg_temp.counted(pg_temp.campus('CST')) -> 'sanctions', j -> 'sanctions') from cst),
  '[{"warn": 1, "suspend": 0, "ban": 0}, {"warn": "hidden", "suspend": "hidden", "ban": "hidden"}]'::jsonb,
  'a sanction with no report of a campus trip is counted only for every campus together');
select is((select j -> 'seats' from csm), '{"offered": "hidden", "booked": "hidden", "fill_rate": null}'::jsonb,
  'no rate that would give the hidden seats away');
select is((select j #> '{members,by_role}' from csm), 'null'::jsonb, 'nor a role split');

-- No field names a person.
select ok((select j::text !~ (select string_agg(user_id::text, '|') from tests.personas) from dto), 'no member id');
select ok((select j::text !~* 'lina|fares|@' from dto), 'no name and no e-mail');

-- The period.
select is(pg_temp.stats('2031-03-31', '2031-03-01') ->> 'message', 'invalid_input', 'the end before the start');
select is(pg_temp.stats('2030-01-01', '2031-01-01') ->> 'message', null, '366 days are allowed');
select is(pg_temp.stats('2030-01-01', '2031-01-02') ->> 'message', 'invalid_input', '367 days are not');
select is(pg_temp.run_as('MOD', 'select public.admin_stats(null, ''2031-03-31'')') ->> 'message', 'invalid_input',
  'a missing date');
select is(pg_temp.run_as('MOD', 'select public.admin_stats(''2031-03-01'', ''infinity'')') ->> 'message', 'invalid_input',
  'an infinite date');
select is(pg_temp.run_as('MOD', 'select public.admin_stats(''2031-03-01'', ''2031-03-31'', gen_random_uuid())')
  ->> 'message', 'invalid_input', 'a campus that does not exist');

-- April: five reports on a CST trip, each taken after an hour, and one CSM trip with its seats unsold.
insert into public.reports (id, reporter_id, target_kind, target_user_id, trip_id, category, source, note, evidence,
  status, created_at)
select ('b9500000-0000-4000-8000-0000000000b' || n)::uuid, pg_temp.uid('U-ACC'), 'member', pg_temp.uid('U-SUS'),
  'b9500000-0000-4000-8000-000000000001', 'spam', 'profile', 'A spam link.',
  jsonb_build_object('schema', 1, 'captured_at', now(), 'messages', '[]'::jsonb), 'open', '2031-04-02 10:00+03'
from generate_series(1, 5) as n;
insert into private.audit_log (at, actor_id, actor_kind, action, entity, entity_id, prev_hash, row_hash)
select '2031-04-02 11:00+03', pg_temp.uid('ADM'), 'admin', 'report.assign', 'report',
  'b9500000-0000-4000-8000-0000000000b' || n, '\x00', '\x00'
from generate_series(1, 5) as n;
select is(pg_temp.stats('2031-04-01', '2031-04-30', 'CST') -> 'reports',
  '{"opened": 5, "closed": 0, "median_first_action_h": 1.0}'::jsonb, 'a campus with 5 reports shows its median');
update public.trips set departure_at = '2031-04-05 08:00+03', latest_arrival_at = '2031-04-05 09:00+03',
  planned_arrival_at = '2031-04-05 09:00+03', window_end_at = '2031-04-05 09:00+03', seats_booked = 0
where id = 'b9500000-0000-4000-8000-000000000007';
select is(pg_temp.stats('2031-04-01', '2031-04-30', 'CSM') -> 'seats',
  '{"offered": "hidden", "booked": "hidden", "fill_rate": null}'::jsonb, 'one trip at a campus keeps its seats back');

-- June: five drivers each make one trip at CST, so no figure of trips or members is from 1 to 4.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, route_line, route_distance_m,
  route_duration_s, route_version)
select ('b9500000-0000-4000-8000-0000000000c' || v.n)::uuid, date '2031-06-02', pg_temp.uid(v.who),
  pg_temp.campus('CST'), t.direction, t.home_pin, t.home_label, '2031-06-02 08:00+03', '2031-06-02 09:00+03',
  '2031-06-02 09:00+03', '2031-06-02 09:00+03', 4, 0, 'completed', t.route_line, t.route_distance_m,
  t.route_duration_s, t.route_version
from public.trips as t
cross join (values (1, 'U-DRV'), (2, 'U-SUS'), (3, 'U-ACC'), (4, 'U-REQ'), (5, 'ADM')) as v (n, who)
where t.id = 'a2800000-0000-4000-8000-000000000001';
create temp table june as select pg_temp.stats('2031-06-01', '2031-06-30') as j;
create temp table june_cst as select pg_temp.stats('2031-06-01', '2031-06-30', 'CST') as j;
select is((select pg_temp.row(j, 'CST') - 'campus_id' - 'short_name' - 'active' from june),
  '{"code": "CST", "active_members": 5, "active_drivers": 5, "published": 5, "completed": 5, "cancelled_by_driver": 0,
    "cancelled_late": 0, "seats_offered": 20, "seats_booked": 0, "requests_created": 0, "reports_opened": 0}'::jsonb,
  'with no small count anywhere, every campus shows its figures');
select is((select j -> 'trips' from june_cst), (select j -> 'trips' from june), 'and picking the campus shows them');
select is((select j #> '{members,by_role}' from june_cst), 'null'::jsonb,
  'no role split for one campus: beside the split of every account it would give a small role away');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.counted_between('2031-06-01', '2031-07-01', 'CST') #> '{members,by_role}',
  '{"student": 3, "teacher": 0, "psg": 1, "unset": 0}'::jsonb, 'an account being deleted is not in the split');

-- May: the closed fixture campus had a trip, so it has a row, after the open ones.
update public.trips set departure_at = '2031-05-05 08:00+03', latest_arrival_at = '2031-05-05 09:00+03',
  planned_arrival_at = '2031-05-05 09:00+03', window_end_at = '2031-05-05 09:00+03', campus_id = pg_temp.campus('FXTC')
where id = 'b9500000-0000-4000-8000-000000000007';
select is((select count(*)::int from
    jsonb_array_elements(pg_temp.stats('2031-05-01', '2031-05-31') -> 'by_campus') as c (e) where not (c.e ->> 'active')::boolean),
  0, 'while figures are kept back no closed campus is listed: its row alone would say it had the trip');
update public.trips set campus_id = pg_temp.campus('FXTC') where id::text like 'b9500000-0000-4000-8000-0000000000c_';
select is((select jsonb_build_array(e -> 'code', e -> 'active', e -> 'published')
    from (select pg_temp.stats('2031-06-01', '2031-06-30') #> '{by_campus,-1}' as e) as x),
  '["FXTC", false, 5]'::jsonb, 'a closed campus with trips to show comes last, marked closed');

-- July: one driver makes five trips. The trips could be shown, the members cannot: all are kept back together, or
-- "one active member" and the only campus with trips would give each other away.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
  latest_arrival_at, planned_arrival_at, window_end_at, seats_total, seats_booked, status, route_line, route_distance_m,
  route_duration_s, route_version)
select ('b9500000-0000-4000-8000-0000000000d' || n)::uuid, date '2031-07-02' + n, pg_temp.uid('U-DRV'),
  pg_temp.campus('CST'), t.direction, t.home_pin, t.home_label, timestamptz '2031-07-02 08:00+03' + n * interval '1 day',
  timestamptz '2031-07-02 09:00+03' + n * interval '1 day', timestamptz '2031-07-02 09:00+03' + n * interval '1 day',
  timestamptz '2031-07-02 09:00+03' + n * interval '1 day', 4, 0, 'completed', t.route_line, t.route_distance_m,
  t.route_duration_s, t.route_version
from public.trips as t cross join generate_series(1, 5) as n
where t.id = 'a2800000-0000-4000-8000-000000000001';
select is((select jsonb_build_array(j #> '{by_campus,0,published}', j #> '{by_campus,1,published}')
    from (select pg_temp.stats('2031-07-01', '2031-07-31') as j) as x),
  '["hidden", "hidden"]'::jsonb, 'one active member keeps the trip figures back too');

-- A late arrival happens on a published trip: five at CST beside five trips in all would put every trip there.
insert into public.reliability_events (user_id, role, kind, trip_id, status, created_at, minutes_late)
select pg_temp.uid('U-DRV'), 'driver', 'late_arrival', ('b9500000-0000-4000-8000-0000000000d' || n)::uuid, 'confirmed',
  '2031-07-10 09:00+03', 20
from generate_series(1, 5) as n;
select is((select jsonb_build_array(j #> '{reliability,late_arrival}', j #> '{reliability,no_show}', j #> '{sanctions,ban}')
    from (select pg_temp.stats('2031-07-01', '2031-07-31', 'CST') as j) as x),
  '["hidden", "hidden", "hidden"]'::jsonb, 'a campus shows no event while its trip figures are kept back');

-- The role split on its own: what a reader could work out from the total is never left on the page.
select is(private.role_split(v.counts::jsonb), v.shown::jsonb, v.what)
from (values
  ('{"student": 20, "teacher": 7, "psg": 0, "unset": 0}', '{"student": 20, "teacher": 7, "psg": 0, "unset": 0}',
    'no small cell: every count is shown'),
  ('{"student": 6, "teacher": 5, "psg": 1, "unset": 0}',
    '{"student": "hidden", "teacher": "hidden", "psg": "<5", "unset": 0}', 'one small cell: every larger one hidden'),
  ('{"student": 20, "teacher": 4, "psg": 4, "unset": 0}',
    '{"student": "hidden", "teacher": "<5", "psg": "<5", "unset": 0}', 'two small cells that add up to 5 or more'),
  ('{"student": 20, "teacher": 5, "psg": 5, "unset": 2}',
    '{"student": "hidden", "teacher": "hidden", "psg": "hidden", "unset": "<5"}', 'a tie gives nothing away'),
  ('{"student": 5, "teacher": 5, "psg": 1, "unset": 0}', null, 'the total would pin the small cell: left out'),
  ('{"student": 0, "teacher": 3, "psg": 0, "unset": 0}', null, 'the only cell is the total'),
  ('{"student": 4, "teacher": 4, "psg": 0, "unset": 0}', null, 'two cells that can only be 4 and 4'),
  ('{"student": 2, "teacher": 3, "psg": 0, "unset": 0}',
    '{"student": "<5", "teacher": "<5", "psg": 0, "unset": 0}', 'two small cells with several ways to add up')
) as v (counts, shown, what);

-- The PC manager's condition of 26 Dec: a hidden cell cannot be computed from the totals beside it. In every answer a
-- campus column is either kept back for every campus, or holds no count from 1 to 4.
select is((
  select coalesce(jsonb_agg(distinct f.col), '[]'::jsonb)
  from (select j from dto union all select j from june) as d
  cross join jsonb_array_elements(d.j -> 'by_campus') as c (e)
  cross join jsonb_each(c.e - 'campus_id' - 'code' - 'short_name' - 'active') as f (col, v)
  where f.v <> '"hidden"'::jsonb
    and (f.v::text in ('1', '2', '3', '4') or exists (
      select 1 from jsonb_array_elements(d.j -> 'by_campus') as o (e) where o.e -> f.col = '"hidden"'::jsonb))
), '[]'::jsonb, 'no column mixes hidden and shown cells, and no shown cell is small');
-- Picking a campus must not show what the table keeps back, or the others could be taken from the total.
select is((select jsonb_build_array(j #> '{trips,published}', j #> '{trips,completed}', j #> '{seats,offered}',
    j #> '{requests,created}') from cst),
  (select jsonb_build_array(r -> 'published', r -> 'completed', r -> 'seats_offered', r -> 'requests_created')
    from (select pg_temp.row(j, 'CST') as r from dto) as x),
  'one campus says what its row says');
-- The counts behind the page are still each campus's own.
select is(pg_temp.counted(pg_temp.campus('CST')) -> 'trips',
  '{"published": 9, "completed": 5, "cancelled_by_driver": 2, "cancelled_late": 1}'::jsonb,
  'one campus is counted from its own trips');

-- A late cancellation by a driver is also a reliability event: a campus with no such event had none, so the events go
-- with the trips.
insert into public.reliability_events (user_id, role, kind, trip_id, status, created_at)
select pg_temp.uid(v.who), 'passenger', 'late_cancel', 'b9500000-0000-4000-8000-000000000001', 'confirmed',
  '2031-03-12 09:00+02'
from (values ('U-ACC'), ('U-REQ'), ('ADM'), ('MOD'), ('U-SUS')) as v (who);
select is((select pg_temp.stats() #> '{reliability,late_cancel}'), '6'::jsonb, 'the total of every campus stays');
select is((select pg_temp.stats(p_campus => 'CSM') #> '{reliability,late_cancel}'), '"hidden"'::jsonb,
  'no campus shows its late cancel events while a figure of its table is kept back');

-- Each late cancelled trip writes one event, so the trips are a lower bound of the events: at 4 trips, "<5" would say 4.
-- The total is kept back whatever it is, or "hidden" itself would say the same.
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'member', late_cancel = true
where id::text ~ '^b9500000-0000-4000-8000-00000000000[234]$';
select is((select jsonb_build_array(j #> '{trips,cancelled_late}', j #> '{reliability,late_cancel}')
    from (select pg_temp.stats() as j) as x), '[4, "hidden"]'::jsonb, 'four late trips do not pin the late cancel events');

-- With one campus open, its total is that campus: a figure kept back there is kept back from the totals too.
update public.campuses set active = false where code <> 'CST';
select is((select jsonb_build_array(j #> '{trips,published}', j #> '{members,active}', j #> '{requests,created}',
    j #> '{seats,fill_rate}') from (select pg_temp.stats() as j) as x),
  '["hidden", "hidden", "hidden", null]'::jsonb, 'one open campus: no total beside its hidden figures');

select * from finish();
rollback;
