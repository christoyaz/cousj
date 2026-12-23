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
select plan(40);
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
select p.session_id, p.user_id from tests.personas as p where p.code in ('U-INV', 'U-ACC');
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
-- 3. A passenger: a seat on a trip in progress is kept and is a blocker; once it can end, a second request ends it
-- ================================================================================================================
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.request('U-ACC') -> 'blockers',
  jsonb_build_array(
    jsonb_build_object('kind', 'trip_in_progress', 'id', 'a2800000-0000-4000-8000-000000000001', 'action', 'finish_trip'),
    jsonb_build_object('kind', 'open_dispute', 'id', 'a3800000-0000-4000-8000-0000000000d1', 'action', 'wait_for_staff')),
  'the seat on a trip in progress and the open dispute are what is left, the trip first');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-000000000001'), 'confirmed', 'the seat on the running trip is kept');
select pg_temp.flip($q$ update public.trips set status = 'scheduled', started_at = null where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select is(pg_temp.request('U-ACC') -> 'blockers' -> 0 ->> 'kind', 'open_dispute', 'a second request ends the seat that can now end');
select is(pg_temp.state('bookings', 'a3300000-0000-4000-8000-000000000001'), 'cancelled_by_passenger',
  'the seat is cancelled as the passenger''s own');
select is((select b.cancel_reason_code::text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'member_choice', 'with the passenger''s own reason, which says nothing about the account');
select is(pg_temp.notes('U-DRV', 'booking.cancelled_by_passenger'), 1::bigint, 'the driver gets the usual notice');
select is((select t.seats_booked::integer from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 0,
  'and the seat is given back');
select is(pg_temp.audits('U-ACC'), 1::bigint, 'two requests, one audit row');

-- ================================================================================================================
-- 4. A driver: trips with their people ended, a trip in progress kept, the series ended
-- ================================================================================================================
select pg_temp.flip($q$ update public.trips set status = 'in_progress', started_at = now() where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(pg_temp.request('U-DRV') -> 'blockers',
  jsonb_build_array(
    jsonb_build_object('kind', 'trip_in_progress', 'id', 'a2800000-0000-4000-8000-000000000002', 'action', 'finish_trip'),
    jsonb_build_object('kind', 'open_dispute', 'id', 'a3800000-0000-4000-8000-0000000000d1', 'action', 'wait_for_staff')),
  'the driver is left with the trip in progress and the dispute');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000001'), 'cancelled', 'the trip ahead is cancelled');
select is((select t.cancel_reason_code::text || ',' || t.cancelled_by::text || ',' || t.late_cancel::text
    from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'),
  'account_deleted,member,false', 'with its own reason, as the driver''s doing, and never late');
select is(pg_temp.state('trips', 'a2800000-0000-4000-8000-000000000002'), 'in_progress', 'the trip in progress is kept: the driver may finish it');
select is((select r.status::text from public.ride_requests as r where r.trip_id = 'a2800000-0000-4000-8000-000000000001'
    and r.passenger_id = pg_temp.uid('U-REQ') order by r.created_at limit 1), 'cancelled', 'the pending request on it is ended');
select is(pg_temp.notes('U-REQ', 'trip.cancelled'), 1::bigint, 'and the requester gets the usual cancellation notice');
select is(pg_temp.state('trip_series', 'a2900000-0000-4000-8000-000000000001'), 'ended', 'the series is ended');
select is((select count(*) from public.reliability_events as e where e.id > (select last_mark from baseline) and e.user_id in
  (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))), 0::bigint, 'no mark is written for any of it');

select * from finish();
rollback;
