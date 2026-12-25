-- B40 (06 §9.3; 03 TR-5): admin_security_cancel. Who may execute it is the generated matrix; this file proves what it
-- does and whom it refuses. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(77);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

create function pg_temp.run_as(p_code text, p_sql text) returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  reset role;
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.cancel(p_code text, p_trip uuid, p_scope text default 'occurrence',
  p_reports uuid[] default '{}', p_key uuid default null, p_reason text default 'A credible safety threat.')
returns jsonb language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_security_cancel(%L, %L, %L, %L, %L, %L)', p_trip, p_scope,
    p_reason, 'Please do not travel.', p_reports, p_key))
$$;

\set t1 'a2800000-0000-4000-8000-000000000001'
\set t2 'a2800000-0000-4000-8000-000000000002'
\set s1 'a2900000-0000-4000-8000-000000000001'
\set rep 'a3900000-0000-4000-8000-000000000001'

-- DL-17: a series_future cancel is one operation: each recipient gets one push, and an inbox line per trip.
savepoint ops;
update public.trips set series_id = :'s1' where id in (:'t1', :'t2');
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-DRV'), 'ExponentPushToken[zzzsecuritycancel]', 'android', '1.0.0');
select is(pg_temp.cancel('ADM', :'t2', 'series_future') ->> 'trips_cancelled', '2', 'both coming occurrences');
select is((select count(*) from public.notifications as n where n.type = 'trip.security_cancelled'
  and n.user_id = pg_temp.uid('U-DRV')), 2::bigint, 'an inbox line per trip');
select is((select count(*) from private.notification_outbox as o where o.event_type = 'trip.security_cancelled'
  and o.recipient_id = pg_temp.uid('U-DRV')), 1::bigint, 'and one push');
rollback to savepoint ops;
-- DL-17 with standing weekly seats (SB1 and one more): the series ends, and their holder still gets one push.
update public.trips set series_id = :'s1' where id in (:'t1', :'t2');
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-ACC'), 'ExponentPushToken[zzzsecurityseat00]', 'android', '1.0.0');
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values (gen_random_uuid(), :'s1', pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 2, 'Kaslik', 300);
select is(pg_temp.cancel('ADM', :'t2', 'series_future') ->> 'trips_cancelled', '2', 'the series with a seat');
select is((select count(*) from public.notifications as n where n.type = 'series_booking.ended'
  and n.user_id = pg_temp.uid('U-ACC')), 2::bigint, 'the holder reads that both seats ended');
select is((select count(*) from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-ACC')
  and o.event_type in ('series_booking.ended', 'trip.security_cancelled')), 1::bigint, 'and gets one push');
rollback to savepoint ops;
-- B43: a closed request on a trip still to come stays, since a safety cancel may yet need to know who asked.
savepoint ops;
update public.ride_requests set status = 'declined', decided_at = now() - interval '40 days' where trip_id = :'t1';
select lives_ok($$select private.job_retention_requests(now())$$, 'the requests step');
select ok(exists (select 1 from public.ride_requests where trip_id = :'t1' and status = 'declined'),
  'a month-old refusal on a coming trip is not deleted yet');
rollback to savepoint ops;
-- 06 §9.11: an admin who is a party does not learn from the audit list who cancelled, or why.
create function pg_temp.seen(p_filter text default '{"action":"trip.security_cancel"}') returns jsonb
language sql as $$
  select coalesce(jsonb_agg(distinct jsonb_build_array(x.r -> 'withheld', x.r -> 'actor' = 'null'::jsonb,
    x.r -> 'reason' = 'null'::jsonb, x.r -> 'diff' = 'null'::jsonb)), '[]'::jsonb)
  from jsonb_array_elements(pg_temp.run_as('ADM', format('select public.admin_list_audit(%L)', p_filter)) -> 'rows')
    as x (r)
$$;
\set shown '[[false, false, false, false]]'
\set hidden '[[true, true, true, true]]'
savepoint audit;
update public.trips set series_id = :'s1' where id in (:'t1', :'t2');
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'trips_cancelled', '2', 'a moderator cancels both');
select is(pg_temp.seen(), :'shown'::jsonb, 'an admin with no part in it reads who and why');
savepoint drives;
update public.trips set driver_id = pg_temp.uid('ADM') where id = :'t2';
select is(pg_temp.seen(), :'hidden'::jsonb, 'not the driver of one of them, on any of its rows');
select is(pg_temp.seen(format('{"actor_id":"%s","action":"trip."}', pg_temp.uid('MOD'))), '[]'::jsonb,
  'nor by asking for that moderator');
rollback to savepoint drives;
update public.bookings set passenger_id = pg_temp.uid('ADM') where trip_id = :'t1' and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.seen(), :'hidden'::jsonb, 'not a passenger');
rollback to savepoint drives;
update public.ride_requests set passenger_id = pg_temp.uid('ADM') where trip_id = :'t1';
select is(pg_temp.seen(), :'hidden'::jsonb, 'not one who asked to ride');
-- B43: the 30-day deletions keep what rules that admin out.
select lives_ok($$select private.job_retention_requests(now() + interval '31 days')$$, 'the requests step, a month on');
select is(pg_temp.seen(), :'hidden'::jsonb, 'still not them: the request on a safety-cancelled trip stays');
rollback to savepoint drives;
update public.reports set reporter_id = pg_temp.uid('ADM'), trip_id = :'t2', booking_id = null, conversation_id = null
where id = :'rep';
select is(pg_temp.seen(), :'hidden'::jsonb, 'not one who reported one of the trips, named or not');
rollback to savepoint drives;
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values (gen_random_uuid(), :'s1', pg_temp.uid('ADM'), pg_temp.uid('U-DRV'), 2, 'Kaslik', 300);
select is(pg_temp.seen(), :'hidden'::jsonb, 'not one with a weekly seat on the series');
select lives_ok($$select private.job_retention_locations(now() + interval '31 days')$$, 'the locations step, a month on');
select is(pg_temp.seen(), :'hidden'::jsonb, 'still not them: a safety-cancelled series and its seats stay');
select is((select count(*) from public.trip_series where id = :'s1' and home_pin is null and route_line is null),
  1::bigint, 'the kept series has no home point or route line left');
update public.series_bookings set status = 'ended', ended_at = now() - interval '13 months' where passenger_id = pg_temp.uid('ADM');
select lives_ok($$select private.job_retention_standing_seats(now())$$, 'the seat step, on a seat long ended');
select is(pg_temp.seen(), :'hidden'::jsonb, 'still not them: that seat stays too');
rollback to savepoint drives;
update public.trips set driver_id = null where id = :'t2';
select is(pg_temp.seen(), :'hidden'::jsonb, 'nor when a trip no longer names its driver');
rollback to savepoint audit;
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'trips_cancelled', '1', 'naming a report');
update public.reports set reporter_id = pg_temp.uid('ADM'), trip_id = null, booking_id = null, conversation_id = null
where id = :'rep';
select is(pg_temp.seen(), :'hidden'::jsonb, 'not the one who filed it');
rollback to savepoint audit;
-- Nor the series of a trip the actor filed a report about, even when that trip is no longer to come.
update public.trips set series_id = :'s1' where id in (:'t1', :'t2');
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system', cancel_reason_code = 'moderation'
where id = :'t2';
update public.reports set reporter_id = pg_temp.uid('MOD'), target_user_id = pg_temp.uid('U-ACC'), trip_id = :'t2',
  booking_id = null, conversation_id = null where id = :'rep';
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'message', 'involved_party', 'a reported occurrence gone by');
rollback to savepoint ops;
-- A standing seat on the series makes the moderator an involved party, with no booking on a coming trip.
update public.trips set series_id = :'s1' where id in (:'t1', :'t2');
insert into public.series_bookings (id, series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values (gen_random_uuid(), :'s1', pg_temp.uid('MOD'), pg_temp.uid('U-DRV'), 2, 'Kaslik', 300);
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'message', 'involved_party', 'never a series one has a seat on');
rollback to savepoint ops;

select is(pg_temp.cancel('MOD', :'t1', 'occurrence', '{}', null, 'short') ->> 'message', 'reason_required', 'a reason');
select is(pg_temp.cancel('MOD', :'t1', 'weekly') ->> 'message', 'invalid_input', 'a known scope');
select is(pg_temp.cancel('MOD', :'t1', 'series_future') ->> 'message', 'invalid_input', 'no series, no series scope');
select is(pg_temp.cancel('MOD', gen_random_uuid()) ->> 'message', 'not_found', 'an unknown trip');
select is(pg_temp.cancel('MOD', :'t2', 'occurrence', array[gen_random_uuid()]) ->> 'message', 'not_found',
  'an unknown report');

-- One's own trip, a trip one rides, a staff member's trip.
savepoint parties;
update public.trips set driver_id = pg_temp.uid('MOD') where id = :'t2';
select is(pg_temp.cancel('MOD', :'t2') ->> 'message', 'self_action_forbidden', 'never one''s own trip');
update public.bookings set passenger_id = pg_temp.uid('MOD') where trip_id = :'t1' and passenger_id = pg_temp.uid('U-ACC');
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'never a trip one rides');
rollback to savepoint parties;
savepoint staff;
insert into public.user_roles (user_id, role, granted_by, reason)
values (pg_temp.uid('U-DRV'), 'moderator', pg_temp.uid('ADM'), 'a staff driver for this test');
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'forbidden', 'a staff member''s trip is an admin''s');
select is(pg_temp.cancel('ADM', :'t1') ->> 'trips_cancelled', '1', 'an admin cancels it');
rollback to savepoint staff;

-- A driver one reported lately, or a trip one reported, is not one's to cancel even unnamed.
savepoint filed;
update public.reports set reporter_id = pg_temp.uid('MOD') where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'the reporter cannot cancel, naming nothing');
rollback to savepoint filed;

-- Each party rule by itself: a report on the driver only, a report on the trip only, a ride shared before, a request.
savepoint driver_report;
update public.reports set reporter_id = pg_temp.uid('MOD'), target_user_id = pg_temp.uid('U-DRV'), trip_id = null,
  booking_id = null, conversation_id = null where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'a driver one reported lately');
rollback to savepoint driver_report;
savepoint trip_report;
update public.reports set reporter_id = pg_temp.uid('MOD'), target_user_id = pg_temp.uid('U-ACC') where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'a trip one filed a report about');
rollback to savepoint trip_report;
savepoint rode;
update public.trips set driver_id = pg_temp.uid('MOD') where id = :'t2';
update public.trips set driver_id = pg_temp.uid('U-DRV') where id = :'t2';
insert into public.bookings select (jsonb_populate_record(b, jsonb_build_object('id', gen_random_uuid(), 'trip_id', :'t2',
  'passenger_id', pg_temp.uid('MOD')))).* from public.bookings as b where b.trip_id = :'t1' and b.status = 'confirmed' limit 1;
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'a driver one rides with');
rollback to savepoint rode;
savepoint asked;
update public.ride_requests set passenger_id = pg_temp.uid('MOD') where trip_id = :'t1' and status = 'pending';
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'involved_party', 'a trip one asked to ride');
rollback to savepoint asked;

-- The other limits.
select is(pg_temp.run_as('MOD', format('select public.admin_security_cancel(%L, %L, %L, %L)', :'t1', 'occurrence',
  'A credible safety threat.', repeat('x', 301))) ->> 'message', 'invalid_input', 'a long message');
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array(select gen_random_uuid() from generate_series(1, 21)))
  ->> 'message', 'invalid_input', 'at most 20 reports');
savepoint other;
update public.reports set target_user_id = pg_temp.uid('U-UNR'), trip_id = null, booking_id = null, conversation_id = null
where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'message', 'invalid_input',
  'a report about someone else and no such trip');
rollback to savepoint other;
savepoint mine;
update public.reports set target_user_id = pg_temp.uid('MOD') where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'message', 'self_action_forbidden',
  'nor a report about oneself');
rollback to savepoint mine;
savepoint escalated;
update public.reports set status = 'escalated' where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'message', 'forbidden',
  'an escalated report is an admin''s');
select is(pg_temp.cancel('ADM', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'trips_cancelled', '1', 'who may use it');
rollback to savepoint escalated;

-- A report named with it must be taken, and about the driver or the trip.
savepoint reports;
update public.reports set status = 'open', assigned_to = null where id = :'rep';
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid]) ->> 'message', 'invalid_state',
  'an untaken report is not used');
rollback to savepoint reports;
select is((select status::text from public.trips where id = :'t1'), 'scheduled', 'no refusal cancelled anything');

-- The cancellation.
select pg_temp.uid('U-ACC') as acc, pg_temp.uid('U-REQ') as req, pg_temp.uid('U-DRV') as drv \gset
create temp table marks as select count(*) as n from public.reliability_events;
create temp table done as
  select pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid], 'b4000000-0000-4000-8000-000000000002') as v;
select is((select v - 'action_id' from done), '{"trips_cancelled": 1, "bookings_cancelled": 1, "requests_cancelled": 1}'::jsonb,
  'the counts');
select is((select jsonb_build_array(status, cancelled_by, cancel_reason_code, late_cancel) from public.trips
  where id = :'t1'), '["cancelled", "system", "moderation", false]'::jsonb, 'the trip, by the system');
select is((select jsonb_build_array(status, cancel_reason_code) from public.bookings where trip_id = :'t1'
  and passenger_id = :'acc'), '["cancelled_by_system", "moderation"]'::jsonb, 'the seat');
select is((select late_cancel from public.bookings where trip_id = :'t1' and passenger_id = :'acc'), false,
  'no late fee on the seat');
select ok(exists (select 1 from realtime.messages as m where m.topic = 'trip:' || :'t1' and m.event = 'trip.updated'),
  'the trip''s screens are told');
select ok(exists (select 1 from pg_catalog.pg_locks as l where l.locktype = 'advisory' and l.objsubid = 1
    and l.pid = pg_catalog.pg_backend_pid()
    and ((l.classid::bigint << 32) | l.objid::bigint) = private.lock_key('user', :'acc')), 'the passenger is locked');
select is((select count(*) from public.ride_requests where trip_id = :'t1' and status = 'pending'), 0::bigint,
  'the pending request');
select is((select count(*) from public.reliability_events), (select n from marks), 'no reliability mark');
select is((select jsonb_agg(n.user_id order by n.user_id) from public.notifications as n
  where n.type = 'trip.security_cancelled' and n.ctx ->> 'trip_id' = :'t1'),
  (select jsonb_agg(x order by x) from unnest(array[:'acc'::uuid, :'req'::uuid, :'drv'::uuid]) as x),
  'the passenger, the requester and the driver are told');
select is((select count(*) from public.notifications as n where n.type in ('booking.cancelled_by_system', 'request.cancelled')
  and n.ctx ->> 'trip_id' = :'t1'), 0::bigint, 'and told once, by that notice');
select is((select jsonb_build_array(m.action, m.target_user_id, m.trip_id, m.report_ids, m.user_message)
  from public.moderation_actions as m where m.id = (select (v ->> 'action_id')::uuid from done)),
  jsonb_build_array('security_cancel', null, :'t1', array[:'rep'::uuid], 'Please do not travel.'), 'one action');
select is((select count(*) from private.audit_log as a where a.action = 'trip.security_cancel' and a.entity_id = :'t1'
  and a.actor_id = pg_temp.uid('MOD')), 1::bigint, 'one audit row for the trip');
select is((select status::text from public.reports where id = :'rep'), 'in_review', 'the report is decided apart');
select is(pg_temp.cancel('MOD', :'t1', 'occurrence', array[:'rep'::uuid], 'b4000000-0000-4000-8000-000000000002'),
  (select v from done), 'a retry answers the same');
select is(pg_temp.cancel('MOD', :'t1') ->> 'message', 'invalid_state', 'a cancelled trip is not cancelled again');

-- A series: its coming occurrences, and the series ends.
update public.trips set series_id = :'s1' where id = :'t2';
update public.trips set series_id = :'s1' where id = :'t1';
savepoint one;
select is(pg_temp.cancel('MOD', :'t2') ->> 'trips_cancelled', '1', 'one occurrence of a series');
select is((select status::text from public.trip_series where id = :'s1'), 'active', 'leaves the series');
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'trips_cancelled', '0', 'with nothing left to cancel');
select is((select status::text from public.trip_series where id = :'s1'), 'ended', 'the series can still be ended');
select is((select count(*) from public.notifications as n where n.type = 'trip.security_cancelled'
  and n.user_id = pg_temp.uid('U-DRV') and n.ctx ->> 'trip_id' = :'t2'), 2::bigint, 'the driver is told it ended');
select is((select count(*) from private.audit_log as a where a.action = 'trip.security_cancel' and a.entity_id = :'t2'),
  2::bigint, 'and that is audited');
rollback to savepoint one;
update public.trips set status = 'boarding' where id = :'t2';
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'trips_cancelled', '1', 'the coming ones only, boarding too');
select is((select status::text from public.trips where id = :'t2'), 'cancelled', 'the occurrence is cancelled');
select is((select jsonb_build_array(status, ended_at is not null) from public.trip_series where id = :'s1'),
  '["ended", true]'::jsonb, 'the series ends');
select is((select count(*) from private.audit_log as a where a.action = 'trip.security_cancel' and a.entity_id = :'t2'),
  1::bigint, 'audited');
select is((select count(*) from public.moderation_actions where action = 'security_cancel'), 2::bigint, 'two actions');
select is(pg_temp.cancel('MOD', :'t2', 'series_future') ->> 'message', 'invalid_state', 'nothing left to cancel');

select * from finish();
rollback;
