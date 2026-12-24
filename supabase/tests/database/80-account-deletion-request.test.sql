-- B43 part 5a, the request to delete an account (design 03 §3.18 as decided 23 Dec 2026, §4.10; 08 §20.11):
-- request_account_deletion and get_deletion_blockers. A member can always ask, after a fresh sign-in. The request ends what the
-- member has ahead at once (seats as a passenger, trips as a driver with their passengers told, requests, pins, series), keeps
-- a trip in progress (the driver may finish it), signs the member out, marks the account as scheduled and says what is still
-- left (a trip in progress, an open dispute); a member with a scheduled deletion can no longer start anything new. A second
-- request changes nothing but ends what has become endable. The completion (svc.delete_account, the job, the Edge Function)
-- comes in later parts. Fictitious people only; everything rolls back.
-- T1 and T2 are U-DRV's trips, B1 U-ACC's seat on T1, RQ1 U-REQ's request on T1, R1 U-INV's pin, S1 U-DRV's series, DP1
-- the open contest of U-ACC against U-DRV.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(89);
set local search_path = "$user", public, extensions;

-- Runs one statement as a persona and keeps its effects: 'ok', or '<SQLSTATE>:<message>' with nothing kept.
create function pg_temp.run_as(p_code text, p_sql text, p_stale boolean default false) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, p_stale);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.request(p_code text) returns jsonb
language sql as $$ select pg_temp.result_as(p_code, 'select public.request_account_deletion()') $$;
create function pg_temp.blockers(p_code text) returns jsonb
language sql as $$ select pg_temp.result_as(p_code, 'select public.get_deletion_blockers()') $$;
create function pg_temp.state(p_table text, p_id text) returns text language plpgsql as $$
declare v text;
begin
  execute format('select status::text from public.%I where id = %L::uuid', p_table, p_id) into v;
  return v;
end;
$$;
create function pg_temp.notes(p_user text, p_type text) returns bigint language sql as $$
  select count(*) from public.notifications as n where n.user_id = pg_temp.uid(p_user) and n.type = p_type $$;
create function pg_temp.audits(p_user text) returns bigint language sql as $$
  select count(*) from private.audit_log as a where a.action = 'account.deletion_requested' and a.entity = 'user'
    and a.entity_id = pg_temp.uid(p_user)::text $$;
create function pg_temp.reason_of(p_uid uuid) returns text language plpgsql as $$
declare v_detail text;
begin
  begin
    perform private.assert_active_member(p_uid);
  exception when others then
    get stacked diagnostics v_detail = pg_exception_detail;
    return (v_detail::jsonb) ->> 'reason';
  end;
  return null;
end;
$$;
create function pg_temp.insert_trip_copy() returns void language plpgsql as $$
declare v_cols text;
begin
  select string_agg(format('%I', c.column_name), ', ' order by c.ordinal_position) into v_cols
  from information_schema.columns as c
  where c.table_schema = 'public' and c.table_name = 'trips' and c.is_generated = 'NEVER';
  execute format('insert into public.trips (%1$s) select %1$s from nt', v_cols);
end;
$$;
create function pg_temp.token(p_user text) returns void language sql as $$
  delete from public.push_tokens where user_id = pg_temp.uid(p_user);
  insert into public.push_tokens (user_id, token, platform, app_version)
  values (pg_temp.uid(p_user), 'ExponentPushToken[' || p_user || ']', 'android', '1.0.0') $$;
create function pg_temp.ping(p_user text, p_key text) returns void language sql as $$
  select pg_catalog.set_config('request.jwt.claims', '{}', true), pg_catalog.set_config('request.jwt.claim.sub', '', true);
  select private.emit('trip.cancelled', pg_temp.uid(p_user), '{"trip_id": "a2800000-0000-4000-8000-000000000001"}'::jsonb,
    'b43test:' || p_key || ':' || p_user) $$;
create function pg_temp.queued(p_user text, p_status text default null) returns bigint language sql as $$
  select count(*) from private.notification_outbox as o
  where o.recipient_id = pg_temp.uid(p_user) and o.dedupe_key like 'b43test:%' and (p_status is null or o.status::text = p_status) $$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;

create temp table baseline as select (select coalesce(max(id), 0) from public.reliability_events) as last_mark;

-- ================================================================================================================
-- 1. Who may ask, and what is read first
-- ================================================================================================================
select is(pg_temp.run_as('U-INV', 'select public.request_account_deletion()', true), 'PT401:reauth_required',
  'a sign-in older than ten minutes cannot start a deletion');
select is(pg_temp.run_as('anon', 'select public.request_account_deletion()'), '42501:permission denied for function request_account_deletion',
  'the anonymous role cannot ask');
select is(pg_temp.run_as('anon', 'select public.get_deletion_blockers()'), '42501:permission denied for function get_deletion_blockers',
  'nor read the blockers');
select is(pg_temp.blockers('U-INV'), '[]'::jsonb, 'a member with only a pin has no blocker');
select is(pg_temp.blockers('U-DRV'),
  jsonb_build_array(jsonb_build_object('kind', 'open_dispute', 'id', 'a3800000-0000-4000-8000-0000000000d1',
    'action', 'wait_for_staff')),
  'an open dispute is a blocker, with the dispute id and the wait for staff');
select is(pg_temp.blockers('U-ACC') -> 0 ->> 'kind', 'open_dispute', 'a party of the dispute on either side sees it');
select pg_temp.flip($q$ update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-NEW') $q$);
select is(pg_temp.run_as('U-NEW', 'select public.get_deletion_blockers()'), 'PT403:account_inactive',
  'a member whose account is already being deleted is refused');
select is(pg_temp.run_as('U-NEW', 'select public.request_account_deletion()'), 'PT403:account_inactive', 'and cannot ask again');
select pg_temp.flip($q$ update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-NEW') $q$);

-- ================================================================================================================
-- 2. A member with a pin: asked, scheduled, signed out, nothing new
-- ================================================================================================================
insert into auth.sessions (id, user_id)
select p.session_id, p.user_id from tests.personas as p where p.code in ('U-INV', 'U-ACC')
on conflict (id) do nothing; -- the fixtures already hold them
select pg_temp.token('U-INV');
select pg_temp.token('U-DRV');
select pg_temp.token('U-UNR');
select pg_temp.ping('U-UNR', 'before');
select pg_temp.ping('U-INV', 'failedrow');
select pg_temp.ping('U-INV', 'sentrow');
update private.notification_outbox set status = 'failed' where dedupe_key = 'b43test:failedrow:U-INV';
update private.notification_outbox set status = 'sent' where dedupe_key = 'b43test:sentrow:U-INV';
select pg_temp.ping('U-INV', 'before');
select is(pg_temp.queued('U-INV', 'pending'), 1::bigint, 'a push is queued for the member before the request');
create temp table asked as select pg_temp.request('U-INV') as answer;
grant select on asked to public;
select is((select answer -> 'blockers' from asked), '[]'::jsonb, 'the request answers with no blocker left');
select is((select (answer ->> 'due_at')::timestamptz - (answer ->> 'requested_at')::timestamptz from asked), interval '10 days',
  'and a completion date ten days after the request (Law 81, article 101)');
select is(pg_temp.state('passenger_requests', 'a3200000-0000-4000-8000-000000000001'), 'cancelled', 'the pin is withdrawn');
select is((select pp.deletion_requested_at from public.profile_private as pp where pp.user_id = pg_temp.uid('U-INV')),
  (select (answer ->> 'requested_at')::timestamptz from asked), 'the account carries the request time');
select is((select count(*) from auth.sessions as s where s.user_id = pg_temp.uid('U-INV')), 0::bigint,
  'the member is signed out everywhere');
select is((select count(*) from auth.sessions as s where s.user_id = pg_temp.uid('U-ACC')), 1::bigint,
  'and nobody else is');
select is((select count(*) from public.push_tokens as t where t.user_id = pg_temp.uid('U-INV')), 0::bigint,
  'the member''s push tokens are gone');
select is(pg_temp.queued('U-INV', 'cancelled'), 2::bigint, 'the queued and the failed push are cancelled');
select is(pg_temp.queued('U-INV', 'sent'), 1::bigint, 'a push already sent stays sent');
select is(pg_temp.queued('U-UNR', 'pending'), 1::bigint, 'another member''s queued push is left alone');
select is((select count(*) from public.push_tokens as t where t.user_id = pg_temp.uid('U-UNR')), 1::bigint, 'and so is their token');
select pg_temp.ping('U-UNR', 'after');
select is(pg_temp.queued('U-UNR', 'pending'), 2::bigint, 'and they are still sent new pushes');
select pg_temp.ping('U-INV', 'after');
select is(pg_temp.queued('U-INV'), 3::bigint, 'and no new push is queued');
select is(pg_temp.notes('U-INV', 'trip.cancelled'), 4::bigint, 'though the in-app notices are still stored');
select is(pg_temp.audits('U-INV'), 1::bigint, 'one audit row, with the member as the entity');
select is((select a.diff from private.audit_log as a where a.action = 'account.deletion_requested'
    and a.entity_id = pg_temp.uid('U-INV')::text),
  '{"trips_cancelled": 0, "seats_cancelled": 0, "requests_cancelled": 1}'::jsonb,
  'which holds counts only');
select is((pg_temp.request('U-INV') ->> 'requested_at')::timestamptz, (select (answer ->> 'requested_at')::timestamptz from asked),
  'a second request keeps the first time');
select is(pg_temp.audits('U-INV'), 1::bigint, 'and writes no second audit row');
select throws_ok(format('select private.assert_active_member(%L::uuid)', pg_temp.uid('U-INV')), 'PT403', 'account_inactive',
  'a scheduled deletion refuses anything new');
select is(pg_temp.reason_of(pg_temp.uid('U-INV')), 'deletion_scheduled', 'and says why');
select lives_ok(format('select private.assert_not_deleted(%L::uuid)', pg_temp.uid('U-INV')),
  'but the member is not yet a deleted account: finishing and answering stay possible');
select is(private.is_active_member(pg_temp.uid('U-INV')), false, 'and is not an active member for the ride rules');
select is((pg_temp.result_as('U-INV', 'select public.get_my_account_state()') ->> 'deletion_requested_at')::timestamptz,
  (select (answer ->> 'requested_at')::timestamptz from asked), 'the account state shows the request');
select is((pg_temp.result_as('U-INV', 'select public.get_my_account_state()') ->> 'deletion_due_at')::timestamptz,
  (select (answer ->> 'due_at')::timestamptz from asked), 'and the completion date');

-- ================================================================================================================
-- 2b. A member's own pending request and pin end with their request
-- ================================================================================================================
create temp table rq as select * from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000001';
update rq set id = 'a3100000-0000-4000-8000-0000000000f2', trip_id = 'a2800000-0000-4000-8000-000000000002',
  passenger_id = pg_temp.uid('U-PIN');
select pg_temp.flip($q$ insert into public.ride_requests select * from rq $q$);
select is(pg_temp.request('U-PIN') -> 'blockers', '[]'::jsonb, 'a member with a pending request and a pin has no blocker');
select is(pg_temp.state('ride_requests', 'a3100000-0000-4000-8000-0000000000f2'), 'cancelled', 'the pending request is withdrawn');
select is((select a.diff ->> 'requests_cancelled' from private.audit_log as a where a.action = 'account.deletion_requested'
    and a.entity_id = pg_temp.uid('U-PIN')::text), '2', 'and counted with the pin');

-- ================================================================================================================
-- 3. A passenger: a seat already on board is kept and is a blocker, and the trip stays readable; once it can end, a second
--    request ends it
-- ================================================================================================================
select pg_temp.flip($q$ update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.request('U-ACC') -> 'blockers',
  jsonb_build_array(
    jsonb_build_object('kind', 'trip_in_progress', 'id', 'a2800000-0000-4000-8000-000000000001', 'action', 'finish_trip'),
    jsonb_build_object('kind', 'open_dispute', 'id', 'a3800000-0000-4000-8000-0000000000d1', 'action', 'wait_for_staff')),
  'a seat already on board and the open dispute are what is left, the trip first');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-000000000001'), 'boarded', 'the seat on board is kept');
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip('a2800000-0000-4000-8000-000000000001')$q$), 'ok',
  'and the trip stays readable for a scheduled passenger with a trip running');
select pg_temp.flip($q$ update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'confirmed' where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.request('U-ACC') -> 'blockers' -> 0 ->> 'kind', 'trip_in_progress', 'a confirmed seat on a trip in progress is a blocker too');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-000000000001'), 'confirmed', 'and is kept');
select pg_temp.flip($q$ update public.trips set status = 'scheduled' where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.request('U-ACC') -> 'blockers' -> 0 ->> 'kind', 'open_dispute', 'a second request ends the seat that can now end');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-000000000001'), 'cancelled_by_passenger',
  'the seat is cancelled as the passenger''s own');
select is((select b.cancel_reason_code::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'member_choice', 'with the passenger''s own reason, which says nothing about the account');
select is(pg_temp.notes('U-DRV', 'booking.cancelled_by_passenger'), 1::bigint, 'the driver gets the usual notice');
select is((select t.seats_booked::integer from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 0,
  'and the seat is given back');
select is(pg_temp.audits('U-ACC'), 1::bigint, 'two requests, one audit row');
select is(pg_temp.run_as('U-ACC', $q$select public.get_trip('a2800000-0000-4000-8000-000000000001')$q$), 'PT403:account_inactive',
  'with nothing running any more, the scheduled passenger is refused what starts or shows a ride');

-- ================================================================================================================
-- 4. A driver: trips with their people ended, a trip in progress kept and runnable, the series ended
-- ================================================================================================================
create temp table nt as select * from public.trips where id = 'a2800000-0000-4000-8000-000000000002';
-- A second seat on T1, so the passengers loop of the trip's cancellation runs (U-PAST, confirmed).
create temp table seat as select * from public.bookings where id = 'a3300000-0000-4000-8000-000000000001';
update seat set id = 'a3300000-0000-4000-8000-0000000000f1', passenger_id = pg_temp.uid('U-PAST'), status = 'confirmed',
  cancelled_at = null, cancel_reason_code = null;
select pg_temp.flip($q$ insert into public.bookings select * from seat $q$);
select pg_temp.flip($q$ update public.trips set seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000001' $q$);
-- T3 is boarding with a confirmed seat only: the trip is not kept. S1 is paused: it ends too.
update nt set id = 'a2800000-0000-4000-8000-000000000003', status = 'boarding', seats_booked = 1,
  departure_at = departure_at + interval '3 days', window_end_at = window_end_at + interval '3 days',
  latest_arrival_at = latest_arrival_at + interval '3 days';
select pg_temp.flip($q$ select pg_temp.insert_trip_copy() $q$);
update seat set id = 'a3300000-0000-4000-8000-0000000000f4', passenger_id = pg_temp.uid('U-UNR'),
  trip_id = 'a2800000-0000-4000-8000-000000000003', status = 'confirmed';
select pg_temp.flip($q$ insert into public.bookings select * from seat $q$);
select pg_temp.flip($q$ update public.trip_series set status = 'paused', paused_until = current_date + 5 where id = 'a2900000-0000-4000-8000-000000000001' $q$);
-- T2 is boarding with U-CXL already on board: the driver keeps it and the seat.
update seat set id = 'a3300000-0000-4000-8000-0000000000f3', passenger_id = pg_temp.uid('U-CXL'),
  trip_id = 'a2800000-0000-4000-8000-000000000002', status = 'boarded';
select pg_temp.flip($q$ insert into public.bookings select * from seat $q$);
select pg_temp.flip($q$ update public.trips set status = 'boarding', seats_booked = 1 where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.request('U-DRV') -> 'blockers',
  jsonb_build_array(
    jsonb_build_object('kind', 'trip_in_progress', 'id', 'a2800000-0000-4000-8000-000000000002', 'action', 'finish_trip'),
    jsonb_build_object('kind', 'open_dispute', 'id', 'a3800000-0000-4000-8000-0000000000d1', 'action', 'wait_for_staff')),
  'the driver is left with the boarding trip that has someone on board, and the dispute');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000002'), 'boarding', 'that trip is kept');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000003'), 'cancelled', 'a boarding trip with nobody on board is cancelled');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-0000000000f4'), 'cancelled_by_driver', 'with its confirmed seat');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-0000000000f3'), 'boarded', 'and so is the seat on board');
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.request('U-DRV') -> 'blockers' -> 0 ->> 'kind', 'trip_in_progress', 'a second request keeps the trip in progress');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000001'), 'cancelled', 'the trip ahead is cancelled');
select is((select t.cancel_reason_code::text || ',' || t.cancelled_by::text || ',' || t.late_cancel::text
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'other,member,false', 'with the neutral reason passengers can read, as the driver''s doing, and never late');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-0000000000f1'), 'cancelled_by_driver',
  'the seat on it ends as the driver''s cancellation');
select is((select b.cancel_reason_code::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-0000000000f1'),
  'trip_cancelled', 'with the trip''s reason');
select is(pg_temp.notes('U-PAST', 'trip.cancelled'), 1::bigint, 'its passenger gets one cancellation notice');
select is((select t.seats_booked::integer from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 0,
  'and the seat is given back');
select is((select a.diff from private.audit_log as a where a.action = 'account.deletion_requested'
    and a.entity_id = pg_temp.uid('U-DRV')::text),
  '{"trips_cancelled": 2, "seats_cancelled": 0, "requests_cancelled": 0}'::jsonb, 'the audit counts the trip');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000002'), 'in_progress', 'the trip in progress is kept');
select is((select count(*) from public.push_tokens as t where t.user_id = pg_temp.uid('U-DRV')), 1::bigint,
  'a driver with a trip running keeps the push token');
select pg_temp.ping('U-DRV', 'running');
select is(pg_temp.queued('U-DRV', 'pending'), 1::bigint, 'and is still told what happens on that trip');
select ok(svc.outbox_claim(100) is not null, 'the dispatcher claims its due pushes while the trip runs');
select is(pg_temp.queued('U-DRV', 'sending'), 1::bigint, 'and that push goes out');
update private.notification_outbox set status = 'pending', claimed_at = null
where recipient_id = pg_temp.uid('U-DRV') and status = 'sending';
select is(pg_temp.run_as('U-DRV', $q$select public.get_trip('a2800000-0000-4000-8000-000000000002')$q$), 'ok',
  'the driver can still read it');
select is(pg_temp.run_as('U-DRV', $q$select public.get_navigation_stops('a2800000-0000-4000-8000-000000000002')$q$), 'ok',
  'and its stops');
select isnt(pg_temp.run_as('U-DRV', $q$select public.stop_live_session(gen_random_uuid(), 'switched_off')$q$),
  'PT403:account_inactive', 'and is not refused as an inactive account when handling its live sharing');
select is((select r.status::text from public.ride_requests as r where r.trip_id = 'a2800000-0000-4000-8000-000000000001'
    and r.passenger_id = pg_temp.uid('U-REQ') order by r.created_at limit 1), 'cancelled', 'the pending request on it is ended');
select is(pg_temp.notes('U-REQ', 'trip.cancelled'), 1::bigint, 'and the requester gets the usual cancellation notice');
select is(pg_temp.state('trip_series', 'a2900000-0000-4000-8000-000000000001'), 'ended', 'the series is ended');
select is((select count(*) from public.reliability_events as e where e.id > (select last_mark from baseline) and e.user_id in
  (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'), pg_temp.uid('U-PAST'))), 0::bigint, 'no mark is written for any of it');

-- ================================================================================================================
-- 5. Nothing new starts, even with a trip running; an arrived trip keeps nothing; staff powers stop
-- ================================================================================================================
update nt set id = gen_random_uuid(), status = 'scheduled', seats_booked = 0;
select throws_ok($q$ select pg_temp.insert_trip_copy() $q$, 'PT403', 'account_inactive', 'no new trip for a scheduled driver');
create temp table nb as select * from public.bookings where id = 'a3300000-0000-4000-8000-0000000000f1';
update nb set id = gen_random_uuid(), passenger_id = pg_temp.uid('U-UNR');
select throws_ok($q$ insert into public.bookings select * from nb $q$, 'PT403', 'account_inactive', 'no new seat on a scheduled driver''s trip');
update nb set driver_id = pg_temp.uid('U-REQ'), passenger_id = pg_temp.uid('U-ACC');
select throws_ok($q$ insert into public.bookings select * from nb $q$, 'PT403', 'account_inactive', 'no new seat for a scheduled passenger');
update rq set id = gen_random_uuid(), passenger_id = pg_temp.uid('U-UNR');
select throws_ok($q$ insert into public.ride_requests select * from rq $q$, 'PT403', 'account_inactive', 'no new request to a scheduled driver');
select pg_temp.flip($q$ update public.trips set status = 'arrived' where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.blockers('U-DRV') -> 0 ->> 'kind', 'open_dispute', 'an arrived trip is not a blocker');
select pg_temp.ping('U-DRV', 'arrived');
select is(pg_temp.queued('U-DRV', 'pending'), 1::bigint, 'once the trip is over no further push is queued');
select ok(svc.outbox_claim(100) is not null, 'the dispatcher claims its due pushes');
select is(pg_temp.queued('U-DRV', 'cancelled'), 1::bigint, 'the push queued during the trip is cancelled at claim once it is over');
select is(pg_temp.queued('U-DRV', 'sending'), 0::bigint, 'and is not sent');
select is((select o.last_error from private.notification_outbox as o where o.dedupe_key = 'b43test:running:U-DRV'), 'deletion',
  'with the reason named: the deletion, not a missing token');
select pg_temp.request('U-DRV');
select is((select count(*) from public.push_tokens as t where t.user_id = pg_temp.uid('U-DRV')), 0::bigint,
  'a later request, with the trip over, clears the token');
select is(pg_temp.reason_of(pg_temp.uid('U-DRV')), 'deletion_scheduled', 'and keeps nothing of the account');
select pg_temp.flip($q$ update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select pg_temp.flip($q$ insert into public.user_roles (user_id, role, granted_by, reason)
  select pg_temp.uid('U-DRV'), 'admin', pg_temp.uid('ADM'), 'test' $q$);
select is(private.has_role(pg_temp.uid('U-DRV'), 'admin'), false, 'a scheduled admin has no staff power, trip running or not');
select is(pg_temp.run_as('ADM', format($q$select public.admin_revoke_role(%L::uuid, 'admin', 'test of the last admin')$q$, pg_temp.uid('ADM'))), 'PT409:last_admin',
  'a scheduled admin does not count for revoking the last one either');
select is(pg_temp.run_as('ADM', 'select public.request_account_deletion()'), 'PT409:last_admin',
  'so the one admin who can act cannot schedule their own deletion');
select is((select pp.deletion_requested_at from public.profile_private as pp where pp.user_id = pg_temp.uid('ADM')), null::timestamptz,
  'and nothing is scheduled');

select * from finish();
rollback;
