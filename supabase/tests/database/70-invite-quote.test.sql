-- B32 part 4 (design 03 §3.7, §4.3, §4.5; 02 §6.4.2; 08 V-3 as amended by S0-96, V-5, V-6, §9.1, AC-01): the invite
-- quote. trip-quote's mode `invite` starts with public.begin_invite_quote (the member's own call: the trip's driver
-- quoting an open pin that matches the trip, or the pin's owner quoting the pending invite on it), reads
-- svc.invite_quote_context, and stores through svc.store_route_quote, which now takes mode `invite` (a quote that
-- names its pin, subject_passenger_request_id, and no request). private.check_invite_quote (part 3a) is the
-- committing check: this file proves a stored invite quote passes it. Who may call each function is the generated
-- matrix (supabase/tests/rpc); this file proves the rules. Fictitious people and public corners only; everything
-- rolls back.
-- covers: public.begin_invite_quote, svc.invite_quote_context, svc.store_route_quote
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(65);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs a statement as a persona (the service when p_code is 'svc'): {"ok": result}, or {state, message, detail}.
-- Always rolled back.
create function pg_temp.call(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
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

-- The same, but kept when it succeeds.
create function pg_temp.run(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
  exception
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

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('r1', 'a3200000-0000-4000-8000-000000000001'),
  ('r2', 'a3200000-0000-4000-8000-000000000002'), ('r3', 'a3200000-0000-4000-8000-000000000003'),
  ('iv1', 'a3100000-0000-4000-8000-000000000002');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

create function pg_temp.begin(p_code text, p_trip uuid, p_pin uuid) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.begin_invite_quote(%L, %L)', p_trip, p_pin))
$$;
create function pg_temp.ctx(p_trip uuid, p_pin uuid) returns jsonb
language sql as $$
  select pg_temp.call('svc', format('select svc.invite_quote_context(%L, %L)', p_trip, p_pin))
$$;

-- IV1, U-DRV's pending invite to U-INV on T1, from R1 (as 58-invites builds it): no point, the area's locality.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point,
  pickup_label, status, expires_at)
select 'a3100000-0000-4000-8000-000000000002', 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id, null,
  coalesce(private.point_area(p.pin) ->> 'locality', '—'), 'pending',
  least(t.departure_at - interval '15 minutes', now() + interval '12 hours', p.expires_at)
from public.trips as t join public.passenger_requests as p on p.id = 'a3200000-0000-4000-8000-000000000001'
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- ---------------------------------------------------------------------------------------------------------------
-- 1. begin_invite_quote: the driver quoting a matching open pin, the owner quoting the invite on its pin.
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) -> 'ok',
  jsonb_build_object('requested_by', pg_temp.uid('U-DRV'), 'trip_id', pg_temp.k('t1'), 'pin_id', pg_temp.k('r2')),
  'U-DRV quotes R2 on T1: {requested_by, trip_id, pin_id}');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) -> 'ok',
  jsonb_build_object('requested_by', pg_temp.uid('U-INV'), 'trip_id', pg_temp.k('t1'), 'pin_id', pg_temp.k('r1')),
  'U-INV quotes R1 on T1: it holds IV1 from U-DRV');
select is(pg_temp.begin('U-PIN', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found',
  'U-PIN owns R2 but holds no invite on T1: not_found');
select is(pg_temp.begin('U-ACC', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,field}', 'passenger_request_id',
  'another member: not_found (passenger_request_id)');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found',
  'a member who is not the pin''s owner nor the trip''s driver: not_found');
select is(pg_temp.begin('U-DRV', gen_random_uuid(), pg_temp.k('r2')) #>> '{detail,field}', 'passenger_request_id',
  'an unknown trip answers as another member does: no probe of a trip id');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), gen_random_uuid()) #>> '{detail,field}', 'passenger_request_id',
  'an unknown pin: not_found (passenger_request_id)');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r3')) ->> 'message', 'not_found',
  'R3, across U-DRV''s block of U-BLK: not_found');
-- The pin must be one an invite could go to: open, the passenger active and inviting, outside a block either way.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'));
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found', 'a block by the passenger: not_found');
delete from public.blocks where blocker_id = pg_temp.uid('U-PIN');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found', 'a suspended passenger: not_found');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-PIN');
update public.profile_private set accept_invites = false where user_id = pg_temp.uid('U-PIN');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found',
  '"Drivers may invite me" off: not_found (08 §9.1)');
update public.profile_private set accept_invites = true where user_id = pg_temp.uid('U-PIN');
update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found', 'a cancelled pin: not_found');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');
-- A pin the trip does not match (T-CAMP-5): another campus, another direction, another day, outside the corridor.
update public.passenger_requests set campus_id = (select c.id from public.campuses as c
  where c.id <> (select campus_id from public.trips where id = pg_temp.k('t1')) order by c.code limit 1)
where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,rule}', 'no_match',
  'a pin for another campus: invalid_input no_match');
update public.passenger_requests set campus_id = (select campus_id from public.trips where id = pg_temp.k('t1'))
where id = pg_temp.k('r2');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.7000 34.2000)' where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,rule}', 'no_match',
  'a pin outside the corridor: no_match');
select ok(position('35.7' in (pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')))::text) = 0,
  'and no error echoes a coordinate (08 §20.7)');
update public.passenger_requests set pin = 'SRID=4326;POINT(35.5951 33.9235)' where id = pg_temp.k('r2');
update public.passenger_requests set local_date = local_date + 1, needed_at = needed_at + interval '1 day',
  expires_at = expires_at + interval '1 day' where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,rule}', 'no_match',
  'a pin for another day: no_match');
update public.passenger_requests set local_date = local_date - 1, needed_at = needed_at - interval '1 day',
  expires_at = expires_at - interval '1 day' where id = pg_temp.k('r2');
-- The owner's side: the invite must be pending and not across a block.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-INV'), pg_temp.uid('U-DRV'));
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) ->> 'message', 'not_found',
  'the owner across its own block of the driver: not_found');
delete from public.blocks where blocker_id = pg_temp.uid('U-INV');
-- A free seat, a scheduled trip.
update public.trips set seats_total = 1 where id = pg_temp.k('t1');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'trip_full', 'a full trip: trip_full (the driver)');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) ->> 'message', 'seat_unavailable',
  'a full trip: seat_unavailable (the owner, as accept answers)');
update public.trips set seats_total = 3 where id = pg_temp.k('t1');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) #>> '{ok,trip_id}', pg_temp.k('t1')::text,
  'and quoting resumes once a seat is free');

-- 1b. begin_invite_quote_for_request: the invite's passenger, from the invite's own id (the app has no pin id).
select is(pg_temp.call('U-INV', format('select public.begin_invite_quote_for_request(%L)', pg_temp.k('iv1'))) -> 'ok',
  jsonb_build_object('requested_by', pg_temp.uid('U-INV'), 'trip_id', pg_temp.k('t1'), 'pin_id', pg_temp.k('r1')),
  'U-INV quotes IV1 by its request id: the same answer as begin_invite_quote');
select is(pg_temp.call('U-DRV', format('select public.begin_invite_quote_for_request(%L)', pg_temp.k('iv1'))) #>> '{detail,field}',
  'request_id', 'the inviting driver may not use it: not_found (request_id)');
select is(pg_temp.call('U-ACC', format('select public.begin_invite_quote_for_request(%L)', pg_temp.k('iv1'))) ->> 'message',
  'not_found', 'another member: not_found');
select is(pg_temp.call('U-INV', format('select public.begin_invite_quote_for_request(%L)', gen_random_uuid())) ->> 'message',
  'not_found', 'an unknown request: not_found');
select is(pg_temp.call('U-REQ', format('select public.begin_invite_quote_for_request(%L)',
  'a3100000-0000-4000-8000-000000000001')) ->> 'message', 'not_found', 'a request, not an invite: not_found');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-INV'));
select is(pg_temp.call('U-INV', format('select public.begin_invite_quote_for_request(%L)', pg_temp.k('iv1'))) ->> 'message',
  'not_found', 'across a block: not_found');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');

-- 2. svc.invite_quote_context: the trip, its live stops, the pin as the new stop with the area's locality as its
-- label (never the passenger's own: S0-96), the context, and the detour bucket.
insert into public.places (name, kind, location, locality, district, active)
values ('Fixture corner, Dbayeh', 'landmark', 'SRID=4326;POINT(35.5990 33.9240)', 'Dbayeh', 'Metn', true);
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #>> '{ok,request,id}', pg_temp.k('r2')::text,
  'the context names the pin as the request');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #>> '{ok,request,label}', 'Dbayeh',
  'its label is the pin''s area locality');
select isnt(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #>> '{ok,request,label}',
  (select p.pin_label from public.passenger_requests as p where p.id = pg_temp.k('r2')),
  'and not the label the passenger typed');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #> '{ok,request,point}', '[35.5951, 33.9235]'::jsonb,
  'the point is the pin''s own (lng, lat)');
select ok((pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #> '{ok}') ?& array['trip_id', 'route_version', 'direction',
    'departure_at', 'latest_arrival_at', 'stops', 'campus', 'settings', 'holidays', 'detour_bucket_s'],
  'the context carries the trip, its stops, the campus, the settings and the detour bucket');
select is((pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) #>> '{ok,detour_bucket_s}')::integer,
  (private.setting('match.detour_bucket_s') #>> '{}')::integer, 'the bucket is match.detour_bucket_s');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r1')) #>> '{ok,request,id}', pg_temp.k('r1')::text,
  'a pin with a pending invite on the trip reads as well');
update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found',
  'a pin no longer open with no pending invite: not_found');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');
update public.trips set seats_total = 1 where id = pg_temp.k('t1');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'seat_unavailable', 'a full trip: seat_unavailable');
update public.trips set seats_total = 3 where id = pg_temp.k('t1');

-- 3. svc.store_route_quote, mode invite: QI2's stops are U-DRV's quote for R2 (the live stops with their ids and R2's
-- new pickup before the campus), as trip-quote will send it.
create function pg_temp.vq(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select (jsonb_build_object('mode', 'invite', 'trip_id', q.trip_id, 'route_version', q.route_version,
      'subject_passenger_request_id', q.subject_passenger_request_id, 'requested_by', q.requested_by,
      'inputs_hash', repeat('4', 64), 'stops', q.stops,
      'route_line', '{"type": "LineString", "coordinates": [[35.6267, 33.9817], [35.6106, 33.9532], [35.5951, 33.9235], [35.5, 33.88]]}'::jsonb,
      'distance_m', q.distance_m, 'duration_s', q.duration_s, 'detour_m', q.detour_m, 'detour_s', q.detour_s,
      'campus_eta_at', to_char(q.campus_eta_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'breaks_promise', false,
      'provider', 'osrm') || p_over) - p_drop
  from private.route_quotes as q where q.id = 'a1500000-0000-4000-8000-000000000003'
$$;
create function pg_temp.store(p_quote jsonb) returns jsonb
language sql as $$
  select pg_temp.call('svc', format('select svc.store_route_quote(%L::jsonb)', p_quote::text))
$$;

select ok(pg_temp.store(pg_temp.vq()) ? 'ok', 'a valid invite quote for R2 on T1 is stored');
create temp table kept as select (svc.store_route_quote(pg_temp.vq()) ->> 'quote_id')::uuid as id;
select is((select row(q.mode, q.trip_id, q.route_version, q.subject_passenger_request_id, q.subject_request_id is null,
    q.requested_by = pg_temp.uid('U-DRV'), q.detour_s, jsonb_array_length(q.stops))::text
  from private.route_quotes as q where q.id = (select id from kept)),
  row('invite', pg_temp.k('t1'), 2, pg_temp.k('r2'), true, true, 90, 4)::text,
  'stored as mode invite, naming its pin and no request, at the trip''s route version');
select ok((select q.expires_at > now() from private.route_quotes as q where q.id = (select id from kept)),
  'with the server''s expiry');
select is((select count(*)::int from public.ride_requests where latest_quote_id = (select id from kept)
  or invite_quote_id = (select id from kept)), 0, 'no request is touched: only create_invite links the quote');
select is((select (private.check_invite_quote((select id from kept), pg_temp.k('t1'), pg_temp.k('r2'),
    pg_temp.uid('U-DRV'), now())).id = (select id from kept)), true, 'create_invite''s check takes the stored quote');
select is(pg_temp.store(pg_temp.vq('{"subject_request_id": "a3100000-0000-4000-8000-000000000002"}')) #>> '{detail,rule}',
  'invite_has_no_request', 'an invite quote naming a request: refused');
select is(pg_temp.store(pg_temp.vq(p_drop => array['subject_passenger_request_id'])) #>> '{detail,rule}', 'required',
  'an invite quote without its pin: refused');
select is(pg_temp.store(pg_temp.vq(jsonb_build_object('subject_passenger_request_id', gen_random_uuid()))) #>> '{detail,rule}',
  'open_pin_on_trip', 'an unknown pin: refused');
select is(pg_temp.store(pg_temp.vq(jsonb_build_object('route_version', 1))) #>> '{detail,rule}', 'stale',
  'an old route version: stale, never stored');
select is(pg_temp.store(jsonb_set(pg_temp.vq(), '{stops,2,point}', '[35.6000, 33.9300]'::jsonb)) #>> '{detail,rule}',
  'new_stop_point', 'a new stop more than 1 m from the pin: refused');
select is(pg_temp.store(pg_temp.vq('{"mode": "insert"}')) #>> '{detail,rule}',
  'only_an_invite_names_a_pin', 'a pin under mode insert: refused (the modes stay apart)');
select is(pg_temp.store(pg_temp.vq('{"mode": "refine"}')) #>> '{detail,rule}', 'publish_insert_or_invite',
  'a mode other than publish, insert and invite: refused');

-- 4. More refusals of the store: the pin must be open and of the trip's campus and direction; only an invite quote names one.
update public.passenger_requests set status = 'cancelled' where id = pg_temp.k('r2');
select is(pg_temp.store(pg_temp.vq()) #>> '{detail,rule}', 'open_pin_on_trip', 'a pin no longer open: refused');
update public.passenger_requests set status = 'open' where id = pg_temp.k('r2');
update public.passenger_requests set direction = 'from_campus', time_kind = 'depart_at' where id = pg_temp.k('r2');
select is(pg_temp.store(pg_temp.vq()) #>> '{detail,rule}', 'open_pin_on_trip', 'a pin of the other direction: refused');
update public.passenger_requests set direction = 'to_campus', time_kind = 'arrive_by' where id = pg_temp.k('r2');
update public.passenger_requests set campus_id = (select c.id from public.campuses as c
  where c.id <> (select campus_id from public.trips where id = pg_temp.k('t1')) order by c.code limit 1)
where id = pg_temp.k('r2');
select is(pg_temp.store(pg_temp.vq()) #>> '{detail,rule}', 'open_pin_on_trip', 'a pin of another campus: refused');
update public.passenger_requests set campus_id = (select campus_id from public.trips where id = pg_temp.k('t1'))
where id = pg_temp.k('r2');
select is(pg_temp.store(pg_temp.vq('{"mode": "publish", "trip_id": null, "route_version": null, "base_distance_m": 1, "base_duration_s": 1}')) #>> '{detail,rule}', 'only_an_invite_names_a_pin',
  'a publish quote naming a pin: refused');

-- 5. The driver learns nothing of where else the passenger rides (03 §4.5 step 8, 08 V-3, §9.2): a live seat of U-PIN on
-- another trip whose window meets T1's makes R2 the pin's own not_found, as create_invite and the search answer it.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m,
  route_duration_s, route_version)
select 'a2800000-0000-4000-8000-0000000000f1', occurrence_date, pg_temp.uid('U-REQ'), campus_id, 'from_campus', home_pin,
  home_label, departure_at, null, planned_arrival_at, window_end_at, 3, route_line, route_distance_m, route_duration_s, 1
from public.trips where id = pg_temp.k('t1');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'x', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f1';
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,field}', 'passenger_request_id',
  'a pin whose owner holds a live seat that meets the trip''s window: not_found, as create_invite answers');
-- The seat is checked last, in create_invite's order, so it never hides a mismatch (no oracle across the trips).
update public.passenger_requests set campus_id = (select c.id from public.campuses as c
  where c.id <> (select campus_id from public.trips where id = pg_temp.k('t1')) order by c.code limit 1)
where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,rule}', 'no_match',
  'with the seat, a pin of another campus is still no_match, not not_found');
update public.passenger_requests set campus_id = (select campus_id from public.trips where id = pg_temp.k('t1'))
where id = pg_temp.k('r2');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000f1';
-- The same direction on the same Beirut day, on a window that does not meet T1's, is a seat for the same need too.
insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label,
  departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m,
  route_duration_s, route_version)
select 'a2800000-0000-4000-8000-0000000000f2', occurrence_date, pg_temp.uid('U-REQ'), campus_id, direction, home_pin,
  home_label, departure_at + interval '5 hours', latest_arrival_at + interval '5 hours', planned_arrival_at + interval '5 hours',
  window_end_at + interval '5 hours', 3, route_line, route_distance_m, route_duration_s, 1
from public.trips where id = pg_temp.k('t1');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'x', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f2';
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{detail,field}', 'passenger_request_id',
  'a seat of the same direction on the same day, on a window that does not meet it: not_found too');
delete from public.bookings where trip_id = 'a2800000-0000-4000-8000-0000000000f2';
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) #>> '{ok,pin_id}', pg_temp.k('r2')::text,
  'and quoting resumes when that seat is gone');
update public.passenger_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('r2');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'not_found',
  'a pin past its expiry (the search hides it too): not_found');
update public.passenger_requests set expires_at = needed_at - interval '15 minutes' where id = pg_temp.k('r2');

-- 6. The quote limit (03 §4.3): limits.quotes_per_min a minute, shared with the other quotes. Kept calls count.
update public.app_settings set value = '2'::jsonb where key = 'limits.quotes_per_min';
select is(pg_temp.run('U-DRV', format('select public.begin_invite_quote(%L, %L)', pg_temp.k('t1'), pg_temp.k('r2'))) #>> '{pin_id}',
  pg_temp.k('r2')::text, 'the first quote of a minute');
select is(pg_temp.run('U-DRV', format('select public.begin_invite_quote(%L, %L)', pg_temp.k('t1'), pg_temp.k('r2'))) #>> '{pin_id}',
  pg_temp.k('r2')::text, 'the second');
select is(pg_temp.run('U-DRV', format('select public.begin_invite_quote(%L, %L)', pg_temp.k('t1'), pg_temp.k('r2'))) ->> 'message',
  'rate_limited', 'the third: rate_limited');
update public.app_settings set value = '30'::jsonb where key = 'limits.quotes_per_min';

-- 7. The owner's invite past its expiry has nothing to quote.
update public.ride_requests set expires_at = now() - interval '1 second' where id = pg_temp.k('iv1');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) ->> 'message', 'not_found',
  'an invite past its expiry: not_found');
update public.ride_requests set expires_at = now() + interval '1 hour' where id = pg_temp.k('iv1');

-- Kept last: a declined invite never goes back to pending.
update public.ride_requests set status = 'declined', decided_at = now() where id = pg_temp.k('iv1');
select is(pg_temp.begin('U-INV', pg_temp.k('t1'), pg_temp.k('r1')) ->> 'message', 'not_found',
  'an invite no longer pending: the owner has nothing to quote (not_found)');
select is(pg_temp.call('U-INV', format('select public.begin_invite_quote_for_request(%L)', pg_temp.k('iv1'))) ->> 'message',
  'not_found', 'and the request-id form says the same');

-- Kept last: a trip never goes back to scheduled.
update public.trips set status = 'boarding' where id = pg_temp.k('t1');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'invalid_state',
  'a trip that is no longer scheduled: invalid_state');
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  confirmed_at, edit_seq_seen)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'x', t.departure_at, t.window_end_at, now(), t.edit_seq
from public.trips as t where t.id = 'a2800000-0000-4000-8000-0000000000f1';
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'invalid_state',
  'and with the seat too: invalid_state, not not_found');
select is(pg_temp.ctx(pg_temp.k('t1'), pg_temp.k('r2')) ->> 'message', 'invalid_state', 'and the context says the same');

select * from finish();
rollback;
