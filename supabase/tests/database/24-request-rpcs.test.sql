-- B31 part 1b, asking for a seat and taking the request back (design 03 §1.3, §1.4, §3.4 RQ-1, RQ-4, §4.5, §8
-- T-RQ-1, T-RQ-3, T-RQ-4; 02 §6.4.3; 04 §1.4, E9, E11; 08 §14, §15.2): create_ride_request with its checks in
-- the plan's order, the pin rounded and the texts normalised, request.created to the driver; withdraw_ride_request
-- with request.withdrawn in-app; search_trips hides a trip the caller already asked for (E9). Who may call them is the generated matrix (supabase/tests/rpc/); this file
-- proves the rules. Fictitious people and public corners only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(78);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- A trip of p_driver (any persona; written as the owner) to CSM, leaving p_dep, with 3 seats. Returns its id.
create function pg_temp.trip(p_driver text, p_dep timestamptz, p_status text default 'scheduled') returns uuid
language plpgsql as $$
declare
  v uuid;
begin
  insert into public.trips (occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at,
    latest_arrival_at, window_end_at, seats_total, status, cancelled_at)
  values ((p_dep at time zone 'Asia/Beirut')::date, pg_temp.uid(p_driver), (select id from public.campuses where code = 'CSM'),
    'to_campus', 'SRID=4326;POINT(35.6267 33.9817)', 'Kaslik', p_dep, p_dep + interval '40 minutes',
    p_dep + interval '70 minutes', 3, p_status::public.trip_status, case when p_status = 'cancelled' then now() end)
  returning id into v;
  return v;
end;
$$;

-- The call of create_ride_request with the named arguments replaced by SQL expressions, evaluated here as the
-- owner. The default: a pickup at Jounieh's highway exit on T2 (U-DRV to CSM in two days).
create function pg_temp.req(p_over jsonb default '{}') returns text
language plpgsql as $$
declare
  c_types constant jsonb := '{"p_trip_id": "uuid", "p_pickup_lat": "float8", "p_pickup_lng": "float8",
    "p_pickup_label": "text", "p_note": "text", "p_scope": "text", "p_passenger_request_id": "uuid",
    "p_expected_price_minor": "bigint", "p_client_request_id": "uuid"}';
  v_args jsonb := jsonb_build_object('p_trip_id', '''a2800000-0000-4000-8000-000000000002''',
    'p_pickup_lat', '33.9708', 'p_pickup_lng', '35.6176', 'p_pickup_label', '''Jounieh highway exit''') || p_over;
  v_key text;
  v_lit text;
  v_parts text[] := '{}';
begin
  for v_key in select k from jsonb_object_keys(v_args) as k order by k loop
    execute format('select quote_nullable((%s)::%s)', v_args ->> v_key, c_types ->> v_key) into v_lit;
    v_parts := v_parts || format('%s => %s::%s', v_key, v_lit, c_types ->> v_key);
  end loop;
  return 'select public.create_ride_request(' || array_to_string(v_parts, ', ') || ')';
end;
$$;

-- Runs a statement as a persona: {"ok": result} or {state, message, detail, hint}; rolled back unless p_keep.
create function pg_temp.call(p_code text, p_sql text, p_keep boolean default false) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
  v_hint text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := jsonb_build_object('ok', v);
    if not p_keep then
      raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
    end if;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail,
        v_hint = pg_exception_hint;
      v := jsonb_build_object('state', v_state, 'message', v_message,
        'detail', case when v_detail ~ '^\s*\{' then v_detail::jsonb else to_jsonb(nullif(v_detail, '')) end,
        'hint', nullif(v_hint, ''));
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok' else concat_ws(' ', p ->> 'message', p #>> '{detail,rule}') end
$$;

create function pg_temp.try(p_code text, p_over jsonb default '{}') returns text
language sql as $$
  select pg_temp.out(pg_temp.call(p_code, pg_temp.req(p_over)))
$$;

create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$
  update public.app_settings set value = p_value where key = p_key
$$;

create function pg_temp.withdraw(p_code text, p_id uuid, p_keep boolean default true) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.withdraw_ride_request(%L)', p_id), p_keep)
$$;

-- 1. The functions (03 §1.1).
select ok((select bool_and(p.prosecdef and p.proconfig = array['search_path=""']) from pg_catalog.pg_proc as p
  where p.proname in ('create_ride_request', 'withdraw_ride_request') and p.pronamespace = 'public'::regnamespace),
  'both RPCs are security definer with search_path = ''''');
select ok(not has_function_privilege('anon', 'public.create_ride_request(uuid, double precision, double precision, text, text, text, uuid, bigint, uuid)', 'execute'),
  'anon cannot execute create_ride_request');

-- 2. The happy path: U-UNR asks for a seat on T2, kept (03 §4.5 Effects; RQ-1).
create temp table made as select pg_temp.call('U-UNR', pg_temp.req(jsonb_build_object(
  'p_client_request_id', '''c3100000-0000-4000-8000-000000000001''', 'p_pickup_lat', '33.970812', 'p_pickup_lng', '35.617612',
  'p_note', 'E''  Cafe\u202A\u0301 at the\u202E gate\n\n\n\n\nThanks  ''')), true) as r;
create temp table rq as select r.* from public.ride_requests as r where r.id = (select (m.r #>> '{ok,request_id}')::uuid from made as m);
select is((select row(rq.kind, rq.scope, rq.status, rq.passenger_id = pg_temp.uid('U-UNR'), rq.driver_id = pg_temp.uid('U-DRV'),
    rq.trip_id = 'a2800000-0000-4000-8000-000000000002', rq.pickup_label)::text from rq),
  '(request,occurrence,pending,t,t,t,"Jounieh highway exit")', 'a pending request of U-UNR on T2, the driver copied');
select is((select row(st_y(rq.pickup_point::geometry), st_x(rq.pickup_point::geometry))::text from rq), '(33.97081,35.61761)',
  'the pin rounded to 5 decimals (02 §1.2)');
select is((select rq.note from rq), E'Café at the gate\n\n\nThanks', 'the note normalised (08 §15.2): NFC, no bidi, 3 line breaks, trimmed');
select is((select rq.expires_at from rq), least((select t.departure_at from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002')
  - interval '15 minutes', now() + interval '12 hours'), 'RU-EXP: expires_at = least(departure − 15 min, now + 12 h) (03 DL-11)');
select is((select row(m.r #>> '{ok,request_id}' = rq.id::text, (m.r #>> '{ok,expires_at}')::timestamptz = rq.expires_at,
    m.r #> '{ok,price_seen_minor}')::text from made as m, rq), '(t,t,null)', 'the response: the id, the expiry, no price (X3)');
select is((select row(n.type, n.ctx ->> 'request_id' = rq.id::text,
    n.ctx ->> 'campus_id' = (select c.id::text from public.campuses as c where c.code = 'CSM'), n.ctx ->> 'direction', n.ctx ? 'campus')::text
    from public.notifications as n, rq where n.user_id = pg_temp.uid('U-DRV') and n.type = 'request.created' and n.dedupe_key like 'request.created:%'),
  '(request.created,t,t,to_campus,f)', 'request.created in the driver''s inbox with the campus id and direction (03 §3.20; round 1)');
select is((select count(*)::int from private.notification_outbox as o, rq where o.recipient_id = pg_temp.uid('U-DRV')
  and o.dedupe_key = 'request.created:' || rq.id::text), 1, 'and pushed to the driver (03 §3.20)');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-UNR')), 0, 'nothing to the actor');

-- 3. Idempotency (03 §1.4).
select is(pg_temp.call('U-UNR', pg_temp.req(jsonb_build_object(
  'p_client_request_id', '''c3100000-0000-4000-8000-000000000001''', 'p_pickup_lat', '33.970812', 'p_pickup_lng', '35.617612',
  'p_note', 'E''  Cafe\u202A\u0301 at the\u202E gate\n\n\n\n\nThanks  ''')), true), (select r from made),
  'a replay with the same key returns the same response');
select is((select count(*)::int from public.ride_requests as r where r.passenger_id = pg_temp.uid('U-UNR')), 1, 'and makes no second row');
select is(pg_temp.try('U-UNR', '{"p_client_request_id": "''c3100000-0000-4000-8000-000000000001''"}'),
  'idempotency_key_reused', 'the same key with other arguments is refused');

-- 4. The inputs (03 §4.5; 08 §15.2), before any lock.
select is(pg_temp.try('U-PIN', '{"p_pickup_lat": "null"}'), 'invalid_input lat_lng', 'a missing latitude');
select is(pg_temp.try('U-PIN', '{"p_pickup_lng": "181"}'), 'invalid_input lat_lng', 'a longitude out of range');
select is(pg_temp.try('U-PIN', '{"p_pickup_label": "''  ''"}'), 'invalid_input required', 'an empty label');
select is(pg_temp.try('U-PIN', jsonb_build_object('p_pickup_label', quote_literal(repeat('l', 81)))), 'invalid_input max_length',
  'a label over 80 characters');
select is(pg_temp.try('U-PIN', jsonb_build_object('p_note', quote_literal(repeat('n', 201)))), 'invalid_input max_length',
  'RU-SEAT (note): a note over 200 characters');
select is(pg_temp.try('U-PIN', jsonb_build_object('p_note', quote_literal(repeat('n', 200)))), 'ok', 'RU-SEAT (note): a 200-character note');
select pg_temp.set('request.note_max_chars', '300');
select is(pg_temp.try('U-PIN', jsonb_build_object('p_note', quote_literal(repeat('n', 250)))), 'invalid_input max_length',
  'a staff limit above 200 is clamped to the column''s 200: no raw check_violation (round 1)');
select pg_temp.set('request.note_max_chars', '200');
create temp table lbl as select pg_temp.call('U-PIN', pg_temp.req('{"p_pickup_label": "E''  Jounieh\\u202E high\\nway exit ''"}'), true) as r;
select is((select r.pickup_label from public.ride_requests as r where r.id = (select (l.r #>> '{ok,request_id}')::uuid from lbl as l)),
  'Jounieh highway exit', 'the label is one line: the line break and the bidi override stripped, trimmed (08 §15.2; round 1)');
select is(pg_temp.out(pg_temp.withdraw('U-PIN', (select (l.r #>> '{ok,request_id}')::uuid from lbl as l))), 'ok', 'withdrawn again');
select is(pg_temp.try('U-PIN', '{"p_scope": "''weekly''"}'), 'invalid_input not_available', 'weekly on a trip that is no series occurrence is refused (B37 takes it on an occurrence: 84-weekly-request)');
select is(pg_temp.try('U-PIN', '{"p_scope": "''sometimes''"}'), 'invalid_input one_of', 'an unknown scope');
select is(pg_temp.try('U-PIN', '{"p_passenger_request_id": "gen_random_uuid()"}'), 'invalid_input not_available',
  'a passenger pin waits for B32');
select is(pg_temp.try('U-PIN', '{"p_expected_price_minor": "500"}'), 'invalid_input not_available', 'a price waits for X3');

-- 5. The trip (03 §4.5 steps 1-2; T-RQ-4; the own-trip code as 05 §4.4 names it).
select is(pg_temp.try('U-PIN', '{"p_trip_id": "gen_random_uuid()"}'), 'not_found', 'an unknown trip');
select is(pg_temp.try('U-PIN', '{"p_trip_id": "null"}'), 'not_found', 'no trip');
select is(pg_temp.try('U-DRV'), 'invalid_input own_trip', 'the driver cannot ask for a seat on its own trip (05 §4.4; round 1)');
select is(pg_temp.try('U-BLK'), 'not_found', 'T-BLK-03: a member the driver blocked: not_found, the block never revealed (T-RQ-4)');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PAST'), pg_temp.uid('U-DRV'));
select is(pg_temp.try('U-PAST'), 'not_found', 'T-BLK-03: nor a member who blocked the driver');
delete from public.blocks where blocker_id = pg_temp.uid('U-PAST');
create temp table cx as select pg_temp.trip('U-PIN', now() + interval '3 days', 'cancelled') as id;
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select id from cx)))), 'not_found', 'a cancelled trip');
create temp table gone as select pg_temp.trip('U-INV', now() + interval '4 days', 'lapsed') as lapsed,
  pg_temp.trip('U-CXL', now() + interval '4 days', 'boarding') as boarding;
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select lapsed from gone)))), 'not_found', 'a lapsed trip (round 1)');
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select boarding from gone)))), 'not_found',
  'a boarding trip: only a scheduled one takes requests');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.try('U-PIN'), 'not_found', 'a trip whose driver is not an active member');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');

-- 6. The time (03 §4.5 step 3, DL-11; T-RQ-1).
create temp table soon as select pg_temp.trip('U-PIN', now() + interval '14 minutes') as d14,
  pg_temp.trip('U-PAST', now() + interval '16 minutes') as d16;
create temp table late as select pg_temp.call('U-UNR', pg_temp.req(jsonb_build_object('p_trip_id', quote_literal((select d14 from soon))))) as r;
select is((select pg_temp.out(r) from late), 'too_late', 'RU-EXP: a departure in 14 min is too late (the 15-min cut-off)');
select is((select row(r ->> 'state', (r #>> '{detail,closed_at}')::timestamptz
    = (select t.departure_at from public.trips as t where t.id = (select d14 from soon)) - interval '15 minutes')::text from late),
  '(PT409,t)', 'a 409 with the closing time');
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select d16 from soon)))), 'ok', 'in 16 min it passes');
create temp table at15 as select pg_temp.trip('U-INV', now() + interval '15 minutes') as id;
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select id from at15)))), 'too_late',
  'exactly 15 min ahead the request closes: the expiry must be after now (round 1)');
create temp table departed as select pg_temp.trip('U-INV', now() - interval '1 day') as id;
select is(pg_temp.try('U-UNR', jsonb_build_object('p_trip_id', quote_literal((select id from departed)))), 'too_late',
  'a departure already past takes no request (PT-BIZ-03)');

-- 7. A seat, the pin, the pair (03 §4.5 steps 4, 6, 7).
update public.trips set seats_booked = 3 where id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.try('U-PIN'), 'trip_full', 'a full trip');
select is(pg_temp.try('U-DRV'), 'invalid_input own_trip', 'the first failure wins: the driver is told own_trip, not trip_full');
update public.trips set seats_booked = 0 where id = 'a2800000-0000-4000-8000-000000000002';
create temp table area as select
  pg_temp.call('U-PIN', pg_temp.req('{"p_pickup_lat": "34.05", "p_pickup_lng": "36.95"}')) as outside,
  pg_temp.call('U-PIN', pg_temp.req(jsonb_build_object('p_pickup_lat',
    (select (st_y(c.location::geometry) + 0.005)::text from public.campuses as c where c.code = 'CSM'),
    'p_pickup_lng', (select st_x(c.location::geometry)::text from public.campuses as c where c.code = 'CSM')))) as near,
  pg_temp.call('U-PIN', pg_temp.req('{"p_pickup_lat": "34.65", "p_pickup_lng": "36.3"}')) as far;
select is((select concat_ws(' / ', pg_temp.out(outside), pg_temp.out(near), pg_temp.out(far)) from area),
  'pin_out_of_area outside_lebanon / pin_out_of_area too_close / pin_out_of_area too_far', 'the pin''s area (04 E11)');
select is((select array[(select array_agg(k order by k) from jsonb_object_keys(outside -> 'detail') as k),
    (select array_agg(k order by k) from jsonb_object_keys(near -> 'detail') as k),
    (select array_agg(k order by k) from jsonb_object_keys(far -> 'detail') as k)]::text from area),
  '{{field,rule},{field,rule},{field,rule}}', 'no area refusal carries a coordinate');
select is((select concat_ws(',', outside #>> '{detail,field}', near #>> '{detail,field}', far #>> '{detail,field}') from area), 'pin,pin,pin',
  'each names the field pin, as publish_trip and 03 §1.3 do (round 1)');
select is(pg_temp.try('U-REQ', '{"p_trip_id": "''a2800000-0000-4000-8000-000000000001''"}'), 'duplicate_request',
  'U-REQ, whose RQ1 on T1 is pending, cannot ask again');
-- Since B33 an accepted request names its booking (ride_requests_booking_chk): U-REQ's, here cancelled since.
insert into public.bookings (id, trip_id, passenger_id, driver_id, ride_request_id, status, pickup_label, window_start_at,
  window_end_at, edit_seq_seen, cancelled_at)
select 'a3300000-0000-4000-8000-0000000000f1', t.id, pg_temp.uid('U-REQ'), t.driver_id, 'a3100000-0000-4000-8000-000000000001',
  'cancelled_by_passenger', 'Jounieh highway exit', t.departure_at, t.window_end_at, 1, now()
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';
update public.ride_requests set status = 'accepted', booking_id = 'a3300000-0000-4000-8000-0000000000f1'
where id = 'a3100000-0000-4000-8000-000000000001';
select is(pg_temp.try('U-REQ', '{"p_trip_id": "''a2800000-0000-4000-8000-000000000001''"}'), 'duplicate_request',
  'nor once it is accepted (03 §4.5 step 7)');

-- 8. The caller's own trips (03 §4.5 step 8, DL-18; the caller's drives only, its bookings with B33): a trip the caller drives that meets the requested one.
create temp table own as select pg_temp.trip('U-ACC',
  (select t.departure_at + interval '20 minutes' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002')) as id;
create temp table clash as select pg_temp.call('U-ACC', pg_temp.req('{}')) as r;
select is((select pg_temp.out(r) from clash), 'booking_conflict', 'U-ACC drives a trip that meets T2: booking_conflict');
select is((select r #>> '{detail,trip_id}' from clash), (select id::text from own), 'naming its own trip');
create temp table own_cx as select pg_temp.trip('U-PIN',
  (select t.departure_at + interval '20 minutes' from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), 'cancelled') as id;
select is(pg_temp.try('U-PIN'), 'ok', 'a cancelled trip of the caller at the same time does not clash (round 1)');

-- 9. The caps (03 §4.5 step 9; T-RQ-3; the cap names its setting, as 05 §4.4 expects): the pending cap with its own detail, then the day's limit.
select pg_temp.set('request.max_pending_per_passenger', '1');
create temp table cap as select pg_temp.call('U-UNR', pg_temp.req(jsonb_build_object('p_trip_id', quote_literal((select d16 from soon))))) as r;
select is((select pg_temp.out(r) from cap), 'rate_limited', 'U-UNR, with one pending request, is at the cap of 1');
select is((select row(r ->> 'state', r #>> '{detail,limit}', r #>> '{detail,max}')::text from cap),
  '(PT429,request.max_pending_per_passenger,1)', 'a 429 naming the setting and its value (05 §4.4)');
select pg_temp.set('request.max_pending_per_passenger', '5');
select pg_temp.set('request.max_created_per_day', '2');
create temp table day1 as select pg_temp.call('U-CXL', pg_temp.req(), true) as r;
select is((select pg_temp.out(r) from day1), 'ok', 'U-CXL''s first request of the day');
select is(pg_temp.out(pg_temp.withdraw('U-CXL', (select (r #>> '{ok,request_id}')::uuid from day1))), 'ok', 'withdrawn');
select pg_temp.set('request.max_pending_per_passenger', '1');
create temp table day2 as select pg_temp.call('U-CXL', pg_temp.req(), true) as r;
select pg_temp.set('request.max_pending_per_passenger', '5');
select is((select pg_temp.out(r) from day2), 'ok',
  'a second request on the same trip after the withdrawal, with a pending cap of 1: a withdrawn row is not pending (round 1)');
select is(pg_temp.out(pg_temp.withdraw('U-CXL', (select (r #>> '{ok,request_id}')::uuid from day2))), 'ok', 'withdrawn again');
create temp table day3 as select pg_temp.call('U-CXL', pg_temp.req()) as r;
select is((select row(pg_temp.out(r), r #>> '{detail,limit}')::text from day3), '(rate_limited,2)',
  'the third of the Beirut day is rate_limited (request.max_created_per_day)');
select pg_temp.set('request.max_created_per_day', '20');

-- 10. withdraw_ride_request (03 RQ-4): the creator only, pending only, request.withdrawn in-app.
select is(pg_temp.out(pg_temp.withdraw('U-DRV', 'a3100000-0000-4000-8000-000000000001', false)), 'not_found',
  'the driver cannot withdraw a request: not_found');
select is(pg_temp.out(pg_temp.withdraw('U-UNR', 'a3100000-0000-4000-8000-000000000001', false)), 'not_found', 'nor a stranger');
select is(pg_temp.out(pg_temp.withdraw('U-REQ', gen_random_uuid(), false)), 'not_found', 'an unknown request');
select is(pg_temp.out(pg_temp.withdraw('U-REQ', 'a3100000-0000-4000-8000-000000000001', false)), 'invalid_state',
  'an accepted request cannot be withdrawn');
create temp table w as select pg_temp.call('U-UNR', format('select public.withdraw_ride_request(%L, %L)', (select id from rq),
  'c3100000-0000-4000-8000-000000000009'), true) as r;
select is((select row(r #>> '{ok,request_id}' = (select id::text from rq), r #>> '{ok,status}')::text from w), '(t,withdrawn)',
  'U-UNR withdraws its request');
select is((select row(r.status, r.decided_at is not null)::text from public.ride_requests as r where r.id = (select id from rq)),
  '(withdrawn,t)', 'withdrawn, with its decision time');
select is((select row(r ->> 'message', r #>> '{detail,state}')::text
    from (select pg_temp.withdraw('U-UNR', (select id from rq), false) as r) as x), '(invalid_state,withdrawn)', 'twice: invalid_state');
select is((select count(*)::int from public.notifications as n where n.user_id = pg_temp.uid('U-DRV') and n.type = 'request.withdrawn'
  and n.ctx ->> 'request_id' = (select id::text from rq)
  and n.ctx ->> 'campus_id' = (select c.id::text from public.campuses as c where c.code = 'CSM') and n.ctx ->> 'direction' = 'to_campus' and not n.ctx ? 'kind'), 1,
  'request.withdrawn in the driver''s inbox, with the campus id and direction and no kind (round 1; only an invite names its kind)');
select is(pg_temp.call('U-UNR', format('select public.withdraw_ride_request(%L, %L)', (select id from rq),
  'c3100000-0000-4000-8000-000000000009'), true), (select r from w), 'a replay of the withdrawal returns the stored response (round 1)');
select is(pg_temp.out(pg_temp.call('U-UNR', format('select public.withdraw_ride_request(%L, %L)', gen_random_uuid(),
  'c3100000-0000-4000-8000-000000000009'))), 'idempotency_key_reused', 'the same key on another request is refused');
select is((select count(*)::int from private.notification_outbox as o where o.dedupe_key like 'request.withdrawn:%'), 0,
  'with no push (03 §3.20: in-app only)');
select is((select pg_temp.out(r) from (select pg_temp.call('U-UNR', pg_temp.req('{}')) as r) as x), 'ok',
  'and U-UNR may ask again');

-- 11. search_trips' E9 (04 §2.2): a trip on which the caller has a pending or accepted request is not returned
-- to that caller; anyone else still finds it. The search is the trip's own campus and day, to the campus by
-- 08:00, from the Jounieh highway exit (inside both fixture routes' corridors); rolled back, so no rate-limit hit.
create function pg_temp.finds(p_code text, p_trip uuid) returns text
language sql as $$
  select case when r ? 'ok' then case when exists (select 1 from jsonb_array_elements(r -> 'ok') as x (v)
      where x.v ->> 'trip_id' = p_trip::text) then 'found' else 'absent' end else pg_temp.out(r) end
  from (select pg_temp.call(p_code, format('select public.search_trips(%L, %L::uuid, 33.9708, 35.6176, %L::date, %L::time)',
    'to_campus', t.campus_id, (t.departure_at at time zone 'Asia/Beirut')::date, '08:00')) as r
    from public.trips as t where t.id = p_trip) as s
$$;
select is(pg_temp.finds('U-PAST', 'a2800000-0000-4000-8000-000000000002'), 'found',
  'E9 control: U-PAST, with no request on T2, finds it');
create temp table e9 as select pg_temp.call('U-PAST', pg_temp.req(), true) as r;
select is((select pg_temp.out(r) from e9), 'ok', 'U-PAST asks for a seat on T2');
select is(pg_temp.finds('U-PAST', 'a2800000-0000-4000-8000-000000000002'), 'absent',
  'with its request pending, U-PAST no longer finds T2 (04 E9)');
select is(pg_temp.finds('U-ACC', 'a2800000-0000-4000-8000-000000000002'), 'found',
  'U-ACC, who has no request on T2, still finds it');
select is(pg_temp.out(pg_temp.withdraw('U-PAST', (select (r #>> '{ok,request_id}')::uuid from e9))), 'ok',
  'U-PAST withdraws its request');
select is(pg_temp.finds('U-PAST', 'a2800000-0000-4000-8000-000000000002'), 'found',
  'a withdrawn request hides nothing: U-PAST finds T2 again');
-- Round 2: nor does a declined, expired or cancelled one (E9 names pending and accepted only). Written as the owner,
-- each a closed row of U-PAST on T2, beside the withdrawn one.
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, status, expires_at, decided_at)
select 'request', t.id, pg_temp.uid('U-PAST'), t.driver_id, 'Fixture corner', s.st::public.ride_request_status,
  t.departure_at - interval '15 minutes', now()
from public.trips as t, (values ('declined'), ('expired'), ('cancelled')) as s (st)
where t.id = 'a2800000-0000-4000-8000-000000000002';
select is(pg_temp.finds('U-PAST', 'a2800000-0000-4000-8000-000000000002'), 'found',
  'nor a declined, an expired or a cancelled one: U-PAST still finds T2');
-- Since B33 part 2b (interim, doc item 19 (f)) a trip with a pickup or drop-off ever written is in nobody's search,
-- and the fixtures give T1 B1's pickup: T1 is read as B30 wrote it (its stops with a booking deleted, version 1),
-- so that only E9 can hide it. The control is U-PAST, with no request or seat on T1.
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and booking_id is not null;
update public.trips set route_version = 1 where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.finds('U-REQ', 'a2800000-0000-4000-8000-000000000001'), 'absent',
  'U-REQ, whose RQ1 on T1 is accepted (section 7), does not find T1 (04 E9)');
select is(pg_temp.finds('U-PAST', 'a2800000-0000-4000-8000-000000000001'), 'found', 'which U-PAST finds');

select * from finish();
rollback;
