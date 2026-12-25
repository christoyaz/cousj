-- B33 part 2c, decline_ride_request (design 03 §1.3, §1.4, §1.8, §3.4 RQ-3, RQ-5, RQ-6, §3.20, §4.5; 09 T-RQ-6):
-- the driver declines a pending request. The checks run in accept's order (the first failure wins; expired and an
-- unavailable passenger commit and return); the request becomes declined and the passenger is told with a push;
-- nothing else changes. A request accepted by part 2b can no longer be declined or withdrawn (T-RQ-6). Who may call
-- it is the generated matrix (supabase/tests/rpc/decline_ride_request.test.sql); this file proves the rules. The
-- siblings and the DL-3 notices of the plan's part 2c are accept's, proven by 28-accept. Fictitious people and public
-- corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(26);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs p_sql as a persona, then (as the owner) the probe query, whose single jsonb value is returned with the
-- result: {"ok": result, "probe": …} or {state, message, detail}. Always rolled back unless p_keep.
create function pg_temp.call(p_code text, p_sql text, p_probe text default 'select null::jsonb',
  p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_probe jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    execute p_probe into v_probe;
    v := jsonb_build_object('ok', v, 'probe', v_probe);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.decline(p_code text, p_request uuid, p_key uuid default null,
  p_probe text default 'select null::jsonb', p_keep boolean default false) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.decline_ride_request(%L, %L)', p_request, p_key), p_probe, p_keep)
$$;

-- The outcome in one word: the returned status, or the error's code and, for invalid_state, the state named.
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then coalesce(p #>> '{ok,status}', p #>> '{ok,outcome}')
    else concat_ws(' ', p ->> 'message', case when jsonb_typeof(p -> 'detail') = 'object' then p #>> '{detail,state}' end) end
$$;

-- RQ1 as a persona.
create function pg_temp.rq1(p_code text default 'U-DRV', p_probe text default 'select null::jsonb') returns jsonb
language sql as $$
  select pg_temp.decline(p_code, 'a3100000-0000-4000-8000-000000000001', null, p_probe)
$$;

-- RQ1's row and what U-REQ was told: its status and reason, then how many request.declined and request.expired
-- notices and how many notifications in all U-REQ holds.
create function pg_temp.rq1_probe() returns text
language sql immutable as $$
  select $p$select jsonb_build_object('row', row(r.status, coalesce(r.closed_reason, '-'),
      (select count(*) from public.notifications as n where n.user_id = r.passenger_id and n.type = 'request.declined'),
      (select count(*) from public.notifications as n where n.user_id = r.passenger_id and n.type = 'request.expired'),
      (select count(*) from public.notifications as n where n.user_id = r.passenger_id))::text)
    from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'$p$
$$;

-- U-REQ gets a push token, so the outbox row of a push to it can be seen.
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-REQ'), 'ExponentPushToken[fixture-u-req]', 'android', '1.0.0');

-- 1. U-DRV declines RQ1 (03 RQ-3).
create temp table ok1 as select pg_temp.rq1(p_probe => $p$
  select jsonb_build_object(
    'request', (select row(r.status, r.closed_reason, r.decided_at is not null, r.booking_id is null)::text
      from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
    'inbox', (select jsonb_agg(jsonb_build_object('type', n.type, 'ctx', n.ctx)) from public.notifications as n
      where n.user_id = pg_temp.uid('U-REQ')),
    'outbox', (select jsonb_agg(o.generic_key) from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-REQ')),
    'trip', (select row(t.seats_booked, t.route_version, t.edit_seq,
        (select count(*) from public.bookings as b where b.ride_request_id = 'a3100000-0000-4000-8000-000000000001'),
        (select count(*) from public.trip_stops as s where s.trip_id = t.id))::text
      from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'))
$p$) as v;
select is((select pg_temp.out(v) from ok1), 'declined', 'U-DRV declines RQ1');
select is((select v -> 'ok' from ok1), '{"request_id": "a3100000-0000-4000-8000-000000000001", "status": "declined"}'::jsonb,
  'it returns the request and its new status');
select is((select v #>> '{probe,request}' from ok1), '(declined,,t,t)', 'RQ1 is declined, with no reason kept (none is taken), a decision time, no booking');
select is((select v #> '{probe,inbox}' from ok1), jsonb_build_array(jsonb_build_object('type', 'request.declined', 'ctx',
    jsonb_build_object('request_id', 'a3100000-0000-4000-8000-000000000001', 'trip_id', 'a2800000-0000-4000-8000-000000000001',
      'campus_id', (select c.id from public.campuses as c where c.code = 'CST'), 'direction', 'to_campus',
      'departure_at', (select to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from public.trips as t
      where t.id = 'a2800000-0000-4000-8000-000000000001')))),
  'U-REQ is told: request.declined with its ids, no reason and no coordinate');
select is((select v #> '{probe,outbox}' from ok1), '["push.trip_update"]'::jsonb, 'as a push with the generic text key (03 §3.20)');
select is((select v #>> '{probe,trip}' from ok1), '(1,2,1,0,4)', 'T1 is untouched: its seats, route version, edit_seq, no booking, its stops');

-- 2. The checks, in order (the first failure wins).
select is(pg_temp.out(pg_temp.rq1('U-SUS')), 'account_inactive', 'a suspended caller');
select is(pg_temp.out(pg_temp.rq1('U-REQ')), 'not_found', 'the passenger cannot decline its own request');
select is(pg_temp.out(pg_temp.rq1('U-ACC')), 'not_found', 'nor a passenger of the trip');
select is(pg_temp.out(pg_temp.rq1('U-UNR')), 'not_found', 'nor a stranger');
select is(pg_temp.out(pg_temp.decline('U-DRV', gen_random_uuid())), 'not_found', 'nor an unknown request');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status, expires_at,
  decided_at)
select 'a3100000-0000-4000-8000-0000000000d1', 'request', t.id, pg_temp.uid('U-PIN'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'withdrawn', t.departure_at - interval '15 minutes', now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000d1')), 'invalid_state withdrawn',
  'a withdrawn request: invalid_state, naming its state');
-- Two checks failing at once, the earlier wins (review round 1): the withdrawn request also past its expiry is still
-- invalid_state, not expired.
update public.ride_requests set expires_at = now() - interval '1 minute' where id = 'a3100000-0000-4000-8000-0000000000d1';
select is(pg_temp.out(pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000d1')), 'invalid_state withdrawn',
  'withdrawn and past its expiry: invalid_state (the state is checked before the expiry)');
-- An invite (kind invite, B32's) on T1: declined by its passenger, never by the driver: not_found (review round 1).
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, passenger_request_id, pickup_point,
  pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000e2', 'invite', t.id, pg_temp.uid('U-INV'), t.driver_id,
  'a3200000-0000-4000-8000-000000000001', 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.out(pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000e2')), 'not_found',
  'an invite on its trip: the driver declines no invite');
delete from public.ride_requests where id = 'a3100000-0000-4000-8000-0000000000e2';

-- 3. Past its expiry: the request expires and U-REQ is told that, not a decline; returned, not raised (RQ-5).
update public.ride_requests set expires_at = now() - interval '1 minute' where id = 'a3100000-0000-4000-8000-000000000001';
select is((select row(pg_temp.out(r), r #>> '{probe,row}')::text from (select pg_temp.rq1(p_probe => pg_temp.rq1_probe()) as r) as x),
  '(expired,"(expired,expiry,0,1,1)")', 'past its expiry: expired, U-REQ told request.expired only');
update public.ride_requests set expires_at = (select t.departure_at - interval '15 minutes' from public.trips as t
  where t.id = 'a2800000-0000-4000-8000-000000000001') where id = 'a3100000-0000-4000-8000-000000000001';

-- 4. The passenger no longer active: cancelled as accept does, nobody told (RQ-6); a block either way: not_found.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-REQ');
select is((select row(pg_temp.out(r), r #>> '{probe,row}')::text from (select pg_temp.rq1(p_probe => pg_temp.rq1_probe()) as r) as x),
  '(cancelled,"(cancelled,party_inactive,0,0,0)")', 'a suspended passenger: cancelled (party_inactive), nobody told');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-REQ');
-- A block either way: not_found, as every read of the request answers across a block, the request left as it was
-- (the first call is kept), so a retry is not_found too, never invalid_state (the part 2c review).
-- The calls and the reads are separate statements: a read in the calls' own statement would see the rows as they
-- were before the calls (its snapshot), and miss a cancel or a notice.
create function pg_temp.blocked() returns text
language plpgsql as $$
declare
  v_first text;
  v_retry text;
begin
  v_first := pg_temp.out(pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-000000000001', null,
    'select null::jsonb', true));
  v_retry := pg_temp.out(pg_temp.rq1());
  return concat_ws(' ', v_first, v_retry,
    (select r.status::text || coalesce('/' || r.closed_reason, '') from public.ride_requests as r
     where r.id = 'a3100000-0000-4000-8000-000000000001'),
    (select count(*)::text from public.notifications as n where n.user_id = pg_temp.uid('U-REQ')));
end;
$$;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));
select is(pg_temp.blocked(), 'not_found not_found pending 0',
  'the driver blocked the passenger: not_found, and again on a retry; the request untouched, nobody told');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV') and blocked_id = pg_temp.uid('U-REQ');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is(pg_temp.blocked(), 'not_found not_found pending 0', 'the passenger blocked the driver: the same');
delete from public.blocks where blocker_id = pg_temp.uid('U-REQ') and blocked_id = pg_temp.uid('U-DRV');

-- 5. T-RQ-6: once part 2b accepted RQ1 (kept), neither its driver can decline it nor its passenger withdraw it.
select is(pg_temp.out(pg_temp.call('U-DRV', $s$select public.accept_ride_request('a3100000-0000-4000-8000-000000000001',
    'a1500000-0000-4000-8000-000000000002')$s$, p_keep => true)), 'accepted', '(RQ1 accepted with Q1, kept)');
select is(pg_temp.out(pg_temp.rq1()), 'invalid_state accepted', 'an accepted request cannot be declined');
select is(pg_temp.out(pg_temp.call('U-REQ', $s$select public.withdraw_ride_request('a3100000-0000-4000-8000-000000000001')$s$)),
  'invalid_state accepted', 'nor withdrawn by its passenger (T-RQ-6)');

-- 6. Idempotency (03 §1.4), on U-UNR's fresh request on T1: a replay returns the stored response and tells once;
-- the key with other arguments is refused. The replay is kept (review round 1). Inside this one transaction now() is
-- frozen and private.emit drops a second notice with the same dedupe key, so the counts of notices, pushes and key
-- rows are sanity checks only; only the request row's version shows a replay that ran the decline again (its ctid:
-- an update writes a new one even when every value stays the same; round 2).
insert into public.push_tokens (user_id, token, platform, app_version)
values (pg_temp.uid('U-UNR'), 'ExponentPushToken[fixture-u-unr]', 'android', '1.0.0');
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, expires_at)
select 'a3100000-0000-4000-8000-0000000000e4', 'request', t.id, pg_temp.uid('U-UNR'), t.driver_id,
  'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', t.departure_at - interval '15 minutes'
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
create temp table k1 as select pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000e4',
  'c3300000-0000-4000-8000-0000000000d1', p_keep => true) as v;
select is((select pg_temp.out(v) from k1), 'declined', 'declined with a key (kept)');
create temp table before as select r.ctid::text as v from public.ride_requests as r
where r.id = 'a3100000-0000-4000-8000-0000000000e4';
create temp table k2 as select pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000e4',
  'c3300000-0000-4000-8000-0000000000d1', p_keep => true, p_probe => $p$select jsonb_build_object(
    'notices', (select count(*) from public.notifications as n where n.user_id = pg_temp.uid('U-UNR') and n.type = 'request.declined'),
    'pushes', (select count(*) from private.notification_outbox as o where o.recipient_id = pg_temp.uid('U-UNR')),
    'version', (select r.ctid::text from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-0000000000e4'),
    'keys', (select count(*) from private.idempotency_keys as k where k.user_id = pg_temp.uid('U-DRV')
      and k.key = 'c3300000-0000-4000-8000-0000000000d1'))$p$) as v;
select is((select coalesce(v -> 'ok', '"none"') from k2), (select v -> 'ok' from k1), 'the replay returns the same response');
select is((select (v -> 'probe') - 'version' from k2), '{"notices": 1, "pushes": 1, "keys": 1}'::jsonb,
  'and, kept, leaves one notice, one push and one key row (a sanity check: the notice is deduplicated anyway)');
select is((select v #>> '{probe,version}' from k2), (select v from before),
  'the replay did not run the decline again: the request row was not rewritten (round 2)');
select is(pg_temp.out(pg_temp.decline('U-DRV', 'a3100000-0000-4000-8000-0000000000d1', 'c3300000-0000-4000-8000-0000000000d1')),
  'idempotency_key_reused', 'the key with other arguments: idempotency_key_reused');

select * from finish();
rollback;
