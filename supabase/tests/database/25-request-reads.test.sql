-- B31 part 1c, the request reads (design 02 §7.1; 03 §4.5; 05 M26, M13, M29 and the requests boxes, §4.4; 08
-- §6.3, §6.4, V-4, V-9): get_trip with the requester's view (the trip, its two ends without legs, order or ETAs,
-- the caller's own request and its estimated pickup) and the driver's pending count; get_ride_request for the
-- request's two members; list_ride_requests' three boxes. Who may call them is the generated matrix
-- (supabase/tests/rpc/); this file proves the rules. Fictitious people and public corners only; everything
-- rolls back.
begin;
-- The reference places of b15_reference_places are left out: these cases count places they set up themselves.
delete from public.places where name not like 'Fixture%';
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(62);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Runs one statement as a persona: {"ok": result} or {state, message, detail}; always rolled back.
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
  return v;
end;
$$;

create function pg_temp.keys(p jsonb) returns text
language sql immutable as $$
  select string_agg(k, ',' order by k) from jsonb_object_keys(p) as k
$$;

create function pg_temp.trip(p_code text, p_id text default 'a2800000-0000-4000-8000-000000000001') returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.get_trip(%L)', p_id))
$$;

create function pg_temp.box(p_code text, p_box text) returns jsonb
language sql as $$
  select pg_temp.call(p_code, format('select public.list_ride_requests(%L)', p_box))
$$;

-- 1. get_trip, the requester's view (02 §7.1; 05 M26; 08 V-4, V-9; the B31 round 2 decision).
-- B30 part 1a's fixtures give T1 a route line; the view is read first without one (the line is set again below).
update public.trips set route_line = null where id = 'a2800000-0000-4000-8000-000000000001';
-- Since B33 the fixtures give T1 B1's live pickup; it has no point for this first read, so T1 shows no other rider
-- (B33 part 1a round 2), and gets it back before rv2 below.
update public.trip_stops set point = null where booking_id = 'a3300000-0000-4000-8000-000000000001';
create temp table rv as select pg_temp.trip('U-REQ') -> 'ok' as v;
select is((select v ->> 'relation' from rv), 'requester', 'U-REQ, with RQ1 pending, is a requester of T1');
select is((select pg_temp.keys(v) from rv),
  'campus,departure_at,direction,driver,edit_seq,ends,est_pickup_eta_at,id,is_full,latest_arrival_at,my_request,notes,'
  || 'relation,route,route_version,seats_left,series_weekdays,status,stops',
  'the requester''s keys: the other stops as areas, no co-riders, no planned arrival, no pending count');
select is((select v -> 'stops' from rv), '[]'::jsonb, 'another rider''s pickup with no point: no area');
select is((select string_agg(e ->> 'kind', ',' order by o) from rv, jsonb_array_elements(v -> 'ends') with ordinality as x (e, o)),
  'origin,destination', 'the trip''s two ends, origin then destination');
select is((select string_agg(pg_temp.keys(e), ' / ') from rv, jsonb_array_elements(v -> 'ends') as e), 'kind,label,point / kind,label,point',
  'each end with its kind, label and point only: no seq, leg, ETA or owner (round 2)');
select is((select v #> '{ends,0,point}' from rv), '{"lat": 33.9817, "lng": 35.6267}'::jsonb, 'the start exact (S0-100)');
select is((select pg_temp.keys(v -> 'driver') from rv), 'first_name,has_photo,id,last_name,verified', 'the driver: the name and the mark');
select is((select row(v #>> '{my_request,id}', v #>> '{my_request,status}', v #>> '{my_request,pickup_label}',
    v #> '{my_request,pickup,lat}', (v #>> '{my_request,expires_at}')::timestamptz = r.expires_at)::text
  from rv, public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001'),
  '(a3100000-0000-4000-8000-000000000001,pending,"Jounieh highway exit",33.9708,t)', 'the caller''s own request, its pickup exact');
select is((select v ->> 'est_pickup_eta_at' from rv), null, 'no route line on T1 in the fixtures: no estimated pickup');
-- A live pickup of another rider on T1 (round 1): never an end, nor a point of the requester's view. Since B33 the
-- fixtures have one, B1's at seq 1 (the Zouk Mosbeh roundabout), the campus at seq 2: its point back.
update public.trip_stops set point = 'SRID=4326;POINT(35.6106 33.9532)' where booking_id = 'a3300000-0000-4000-8000-000000000001';
create temp table rv2 as select pg_temp.trip('U-REQ') -> 'ok' as v;
select is((select (select string_agg(e ->> 'kind', ',' order by o) from jsonb_array_elements(v -> 'ends') with ordinality as x (e, o))
    || ' ' || jsonb_array_length(v -> 'ends') from rv2), 'origin,destination 2',
  'with a live pickup on T1, the ends are still the two ends (round 1)');
select ok((select v::text !~ '35\.6106|33\.9532|Zouk' from rv2), 'and the pickup''s point and label are nowhere in the view');
-- 1c review round 1 (cloud lane): the other stops reach a requester as search_trips shows them, stop_view's areas
-- in the mode visibility.stops_before_acceptance names (BUILD-STEPS B30 S0-95, B31 scope; 08 V-9).
select is((select v -> 'stops' from rv2), private.stop_view('a2800000-0000-4000-8000-000000000001',
    private.setting('visibility.stops_before_acceptance') #>> '{}'), 'the live pickup as stop_view''s area, as search_trips shows it');
select is((select jsonb_array_length(v -> 'stops') || ' ' || (v #>> '{stops,0,kind}') || ' ' || (v #>> '{stops,0,count}')
    || ' ' || (v #> '{stops,0}' ? 'centre')::text from rv2), '1 pickup 1 true', 'one area: a pickup, counted once, with a centre');
select is((select string_agg(pg_temp.keys(e), ' / ') from rv2, jsonb_array_elements(v -> 'ends') as e), 'kind,label,point / kind,label,point',
  'each end still kind, label and point only');
update public.trips set route_line = st_makeline(st_setsrid(st_makepoint(35.6267, 33.9817), 4326),
    (select c.location::geometry from public.campuses as c where c.code = 'CST'))::geography, route_duration_s = 1320
where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.trip('U-REQ') #>> '{ok,est_pickup_eta_at}'), null,
  'with B1''s pickup on T1 (version 2), the line is not the one its driver published: no estimated pickup (B33 part 2b; waits for the student, doc item 19 (f))');
-- The line as its driver published it: version 1 and no pickup or drop-off ever written. B1's pickup leaves T1 for
-- the rest of this file (nothing below reads T1's stops).
delete from public.trip_stops where trip_id = 'a2800000-0000-4000-8000-000000000001' and kind in ('pickup', 'dropoff');
update public.trips set route_version = 1 where id = 'a2800000-0000-4000-8000-000000000001';
select is((pg_temp.trip('U-REQ') #>> '{ok,est_pickup_eta_at}')::timestamptz,
  (select t.departure_at + make_interval(secs => round(st_linelocatepoint(t.route_line::geometry, r.pickup_point::geometry)
    * t.route_duration_s)) from public.trips as t, public.ride_requests as r
   where t.id = 'a2800000-0000-4000-8000-000000000001' and r.id = 'a3100000-0000-4000-8000-000000000001'),
  'the estimated pickup: the departure plus the route''s share up to the pickup, as search_trips computes it');
select is((pg_temp.trip('U-DRV') #>> '{ok,pending_requests_count}'), '1', 'the driver sees one pending request (05 M26)');
select is((pg_temp.trip('U-DRV') #>> '{ok,relation}'), 'driver', 'and stays the driver');
select is((pg_temp.trip('U-UNR') ->> 'message'), 'not_found', 'an unlinked member: not_found');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is((pg_temp.trip('U-REQ') #> '{ok,driver}'), 'null'::jsonb,
  'get_trip gives a requester no driver object while the driver is suspended (03 §3.17 DL-19 (j); round 1, fail closed); the profile and person-card reads follow in_ride_context, which drops a suspended subject too (#203)');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');
select is((pg_temp.trip('U-REQ', 'a2800000-0000-4000-8000-000000000002') ->> 'message'), 'not_found', 'nor T2 for U-REQ');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is((pg_temp.trip('U-REQ') ->> 'message'), 'not_found', 'a block between the requester and the driver: not_found');
delete from public.blocks where blocker_id = pg_temp.uid('U-REQ');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-REQ');
select is((pg_temp.trip('U-REQ') ->> 'message'), 'account_inactive', 'a suspended requester: account_inactive (doc item 20 (d))');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-REQ');

-- 2. get_ride_request (05 M29): its two members only.
create temp table gr as select pg_temp.call('U-REQ', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') -> 'ok' as v;
select is((select pg_temp.keys(v) from gr),
  'closed_reason,created_at,decided_at,expires_at,id,kind,note,other_member,pickup,scope,status,trip',
  'the request''s keys');
select is((select v -> 'other_member' from gr),
  jsonb_build_object('id', pg_temp.uid('U-DRV'), 'first_name', 'Karim', 'last_name', 'Haddad', 'verified', false, 'has_photo', false),
  'for the passenger, the other member is the driver: the name and the mark only');
select is((select pg_temp.keys(v -> 'trip') from gr),
  'campus,departure_at,direction,edit_seq,id,latest_arrival_at,route_version,seats_left,status', 'the trip card');
select is((select v #>> '{pickup,label}' from gr), 'Jounieh highway exit', 'the pickup''s label');
select is((pg_temp.call('U-DRV', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') #>> '{ok,other_member,first_name}'),
  'Jad', 'for the driver, the other member is the passenger');
select is((pg_temp.call('U-UNR', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') ->> 'message'), 'not_found',
  'a stranger: not_found');
select is((pg_temp.call('U-REQ', 'select public.get_ride_request(gen_random_uuid())') ->> 'message'), 'not_found', 'an unknown request');
select is((pg_temp.call('U-REQ', 'select public.get_ride_request(null)') ->> 'message'), 'not_found', 'no request');
-- Across a block, either way, the request is not_found to both members, as get_trip (02 §7.1: never reveal a
-- block; DM-7; round 2).
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-REQ'));
select is((pg_temp.call('U-REQ', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') ->> 'message')
  || ' ' || (pg_temp.call('U-DRV', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') ->> 'message'), 'not_found not_found',
  'U-DRV blocks U-REQ: the request is not_found to the passenger and to the driver (round 2)');
delete from public.blocks where blocker_id = pg_temp.uid('U-DRV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is((pg_temp.call('U-REQ', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') ->> 'message')
  || ' ' || (pg_temp.call('U-DRV', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')') ->> 'message'), 'not_found not_found',
  'U-REQ blocks U-DRV: the same both ways');
delete from public.blocks where blocker_id = pg_temp.uid('U-REQ');

-- 3. list_ride_requests (05 requests boxes): to_answer, sent, history; 50 a box at most.
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'to_answer') -> 'ok')), 1, 'U-DRV has one request to answer');
select is((select row(e ->> 'id', e ->> 'role', e #>> '{other_member,first_name}', e #>> '{other_member,verified}', e #>> '{trip,id}')::text
    from jsonb_array_elements(pg_temp.box('U-DRV', 'to_answer') -> 'ok') as e),
  '(a3100000-0000-4000-8000-000000000001,driver,Jad,false,a2800000-0000-4000-8000-000000000001)',
  'RQ1, Jad Tannous with verified false, on T1 (02 §12.3)');
select is((select pg_temp.keys(e) from jsonb_array_elements(pg_temp.box('U-DRV', 'to_answer') -> 'ok') as e),
  'closed_reason,created_at,decided_at,expires_at,id,kind,note,other_member,pickup_label,role,status,trip', 'a row''s keys');
select is((select row(e ->> 'role', e #>> '{other_member,first_name}')::text
    from jsonb_array_elements(pg_temp.box('U-REQ', 'sent') -> 'ok') as e), '(passenger,Karim)', 'U-REQ sent RQ1 to Karim');
select is((select jsonb_array_length(pg_temp.box('U-REQ', 'to_answer') -> 'ok')), 0, 'U-REQ has nothing to answer');
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'sent') -> 'ok')), 0, 'U-DRV has sent nothing');
select is((pg_temp.box('U-DRV', 'inbox') #>> '{detail,rule}'), 'one_of', 'a box outside the three: invalid_input');
select is((pg_temp.box('U-DRV', null) ->> 'message'), 'invalid_input', 'no box: invalid_input');
select is((pg_temp.box('U-SUS', 'sent') ->> 'message'), 'account_inactive', 'an inactive member: account_inactive (doc item 20 (d))');
update public.ride_requests set expires_at = now() - interval '1 minute' where id = 'a3100000-0000-4000-8000-000000000001';
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'to_answer') -> 'ok')) || ' ' || (select jsonb_array_length(pg_temp.box('U-REQ', 'sent') -> 'ok')),
  '0 0', 'a pending request past its expiry is in neither box');
select is((pg_temp.trip('U-DRV') #>> '{ok,pending_requests_count}'), '0', 'nor in the driver''s count (round 1)');
select is((pg_temp.trip('U-REQ') ->> 'message'), 'not_found', 'nor does it make its passenger a requester of T1 (round 1)');
update public.ride_requests set expires_at = now() + interval '1 hour' where id = 'a3100000-0000-4000-8000-000000000001';
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-REQ');
select is((select e -> 'other_member' from jsonb_array_elements(pg_temp.box('U-DRV', 'to_answer') -> 'ok') as e), 'null'::jsonb,
  'a banned requester''s name and mark leave the driver''s box (round 1)');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-REQ');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is((select e -> 'other_member' from jsonb_array_elements(pg_temp.box('U-REQ', 'sent') -> 'ok') as e), 'null'::jsonb,
  'and a suspended driver''s leave the passenger''s');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'));
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'to_answer') -> 'ok')) || ' ' || (select jsonb_array_length(pg_temp.box('U-REQ', 'sent') -> 'ok')),
  '0 0', 'across a block, RQ1 is in neither member''s box, the driver''s nor the passenger''s (round 1)');
delete from public.blocks where blocker_id = pg_temp.uid('U-REQ');
-- The history: closed rows of the last 7 × 24 h, for both members, with names (doc item 20 (c)).
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, status, expires_at, decided_at, closed_reason)
select 'request', 'a2800000-0000-4000-8000-000000000002', pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV'), 'Jounieh highway exit', s.st,
  now() + interval '1 hour', now() - s.ago, s.why
from (values ('declined'::public.ride_request_status, interval '1 day', null),
             ('withdrawn', interval '7 days' - interval '1 minute', null),
             ('expired', interval '7 days' + interval '1 minute', 'expiry')) as s (st, ago, why);
select is((select string_agg(e ->> 'status', ',' order by e ->> 'decided_at' desc) from jsonb_array_elements(pg_temp.box('U-UNR', 'history') -> 'ok') as e),
  'declined,withdrawn', 'U-UNR''s history: the declined and the withdrawn requests, not the one closed more than 7 × 24 h ago');
select is((select string_agg(e #>> '{other_member,first_name}', ',') from jsonb_array_elements(pg_temp.box('U-UNR', 'history') -> 'ok') as e),
  'Karim,Karim', 'with the driver''s name for 7 days (doc item 20 (c))');
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'history') -> 'ok')), 2, 'the driver''s history holds the same two');
select is((select jsonb_array_length(pg_temp.box('U-UNR', 'sent') -> 'ok')), 0, 'and no closed row is ever sent or to answer');
insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, status, expires_at, decided_at)
select 'request', 'a2800000-0000-4000-8000-000000000002', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'), 'Jounieh highway exit', 'withdrawn',
  now() + interval '1 hour', now() - make_interval(secs => g) from generate_series(1, 55) as g;
select is((select jsonb_array_length(pg_temp.box('U-PIN', 'history') -> 'ok')), 50, 'a box holds 50 rows at most');
select is((select (e ->> 'decided_at')::timestamptz from jsonb_array_elements(pg_temp.box('U-PIN', 'history') -> 'ok') with ordinality as x (e, o)
  where o = 1), now() - interval '1 second', 'newest first');
delete from public.ride_requests where passenger_id = pg_temp.uid('U-PIN');
update public.profile_private set account_status = 'deleting' where user_id = pg_temp.uid('U-UNR');
select is((select string_agg((e -> 'other_member')::text, ',') from jsonb_array_elements(pg_temp.box('U-DRV', 'history') -> 'ok') as e)
  || ' ' || (select jsonb_array_length(pg_temp.box('U-DRV', 'history') -> 'ok')), 'null,null 2',
  'a deleting member''s two rows stay in the driver''s history with no name (round 2: the rows are there, the names gone)');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-UNR');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV'));
select is((select jsonb_array_length(pg_temp.box('U-UNR', 'history') -> 'ok')), 0, 'across a block, no row of the other member (DM-7)');
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'history') -> 'ok')), 0,
  'from the other side too: U-DRV''s history drops U-UNR''s rows (round 1)');
delete from public.blocks where blocker_id = pg_temp.uid('U-UNR');
select is((select jsonb_array_length(pg_temp.box('U-DRV', 'history') -> 'ok')), 2, 'and holds them again once the block is lifted');
-- 4: a closed request older than the history window shows no name (round 1).
select is((select row(r ->> 'status', r #> '{other_member}')::text
    from (select pg_temp.call('U-UNR', format('select public.get_ride_request(%L)', x.id)) -> 'ok' as r
          from public.ride_requests as x where x.passenger_id = pg_temp.uid('U-UNR') and x.status = 'expired') as y),
  '(expired,null)', 'a request closed more than 168 h ago keeps its own fields but no name (round 1)');
select is((select r #>> '{other_member,first_name}'
    from (select pg_temp.call('U-UNR', format('select public.get_ride_request(%L)', x.id)) -> 'ok' as r
          from public.ride_requests as x where x.passenger_id = pg_temp.uid('U-UNR') and x.status = 'declined') as y),
  'Karim', 'inside the window the name is there');

-- 4. Once closed, the request leaves get_trip's requester view (03 §3.4).
update public.ride_requests set status = 'withdrawn', decided_at = now() where id = 'a3100000-0000-4000-8000-000000000001';
select is((pg_temp.trip('U-REQ') ->> 'message'), 'not_found', 'after the withdrawal U-REQ reads T1 no more');
select is((pg_temp.trip('U-DRV') #>> '{ok,pending_requests_count}'), '0', 'and the driver''s count is 0');

select * from finish();
rollback;
