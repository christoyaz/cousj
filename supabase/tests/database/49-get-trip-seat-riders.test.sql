-- B38, get_trip names the rider on each of the driver's seats (design 02 §7.1 person fields, §12.2; 05 M36; decisions
-- log, 17 Dec 2026). The driver's seats carry `rider`: id, first and last name and the boolean `verified`, exactly the
-- keys of private.person, null across a block either way and for a suspended rider; never an e-mail, a badge, a phone
-- or a coordinate. A booked passenger has no seats list and sees another rider only through co_riders (as before); a
-- requester sees no rider at all. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(20);
set local search_path = "$user", public, extensions;
set local session_replication_role = replica;

-- Runs get_trip as a persona: {"ok": result} or {state, message}. The call is rolled back.
create function pg_temp.trip(p_code text, p_trip text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute format('select public.get_trip(%s)', p_trip) into v;
    raise exception using errcode = 'P0099', message = 'rollback', detail = jsonb_build_object('ok', v)::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v_detail = pg_exception_detail;
      v := v_detail::jsonb;
    when others then
      get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
      v := jsonb_build_object('state', v_state, 'message', v_message);
  end;
  return v;
end;
$$;

create function pg_temp.t1(p_code text) returns jsonb
language sql as $$
  select pg_temp.trip(p_code, '''a2800000-0000-4000-8000-000000000001''') -> 'ok'
$$;

create function pg_temp.uid(p_code text) returns uuid
language sql as $$ select p.user_id from tests.personas as p where p.code = p_code $$;

-- A second seat for U-PIN (a no_show one, with no pickup stop), after B1, so the list has two riders.
insert into public.bookings (id, trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
  edit_seq_seen)
select 'a3300000-0000-4000-8000-0000000000e1', t.id, q.id, t.driver_id, 'no_show', 'Jounieh highway exit',
  t.departure_at, t.window_end_at, t.edit_seq
from public.trips as t cross join (select pg_temp.uid('U-PIN') as id) as q
where t.id = 'a2800000-0000-4000-8000-000000000001';

-- 1. The driver reads each seat's rider: the person fields of private.person, nothing more.
create temp table d1 as select pg_temp.t1('U-DRV') as v;
select is((select jsonb_array_length(v -> 'seats') from d1), 2, 'two seats: B1 and U-PIN''s');
select is((select v #> '{seats,0,rider}' from d1),
  jsonb_build_object('id', pg_temp.uid('U-ACC'), 'first_name', 'Maya', 'last_name', 'Khoury',
    'verified', private.is_verified(pg_temp.uid('U-ACC')), 'has_photo', false),
  'seat 0: U-ACC''s full name, id and mark');
select is((select v #> '{seats,0,rider,verified}' from d1), 'false'::jsonb, 'no completed ride yet: not verified, a plain boolean');
select is((select array_agg(x -> 'rider' order by o) from d1, jsonb_array_elements(v -> 'seats') with ordinality as q (x, o)),
  array[private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC')), private.person(pg_temp.uid('U-DRV'), pg_temp.uid('U-PIN'))],
  'each rider is private.person as the driver sees them, nothing of its own');
update public.profiles set verified_at = now() where id = pg_temp.uid('U-ACC');
select is((select pg_temp.t1('U-DRV') #> '{seats,0,rider,verified}'), 'true'::jsonb, 'the mark once given shows as true (S0-35)');
select is((select array_agg(k order by k) from d1, jsonb_object_keys(v #> '{seats,0,rider}') as k),
  array['first_name', 'has_photo', 'id', 'last_name', 'verified'],
  'the rider has exactly the five person keys: no e-mail, badge, faculty, role or phone');
select is((select v #> '{seats,1,rider}' from d1),
  jsonb_build_object('id', pg_temp.uid('U-PIN'), 'first_name', 'Nour', 'last_name', 'Salameh',
    'verified', private.is_verified(pg_temp.uid('U-PIN')), 'has_photo', false),
  'seat 1 (a no_show seat with no pickup stop) names its rider as well');
select is((select (v #> '{seats,0}') - 'rider' - 'code_state' from d1),
  (select jsonb_build_object('booking_id', 'a3300000-0000-4000-8000-000000000001'::uuid, 'status', 'confirmed',
    'pickup_seq', 1, 'at_pickup_at', null, 'boarded_at', null,
    'here_opens_at', s.promised_at - interval '15 minutes', 'absent_opens_at', s.promised_at + interval '5 minutes')
   from public.bookings as b join public.trip_stops as s on s.id = b.pickup_stop_id
   where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'the seat''s other keys are what they were (49-get-trip-day-state)');
select ok((select not (v::text ~* '(@|\.test|badge|faculty|phone|"role")') from d1),
  'nothing on the driver''s page looks like an e-mail, a badge, a faculty, a phone or a role');

-- 2. A block between the driver and a rider, either way: that seat's rider is null; the seat stays.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is((select pg_temp.t1('U-DRV') #> '{seats,0,rider}'), 'null'::jsonb, 'the driver blocked the rider: rider is null');
select is((select pg_temp.t1('U-DRV') #>> '{seats,0,status}'), 'confirmed', 'and the seat is still listed with its status');
select is((select pg_temp.t1('U-DRV') #>> '{seats,1,rider,first_name}'), 'Nour', 'the other seat is unaffected');
delete from public.blocks;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is((select pg_temp.t1('U-DRV') #> '{seats,0,rider}'), 'null'::jsonb, 'the rider blocked the driver: rider is null too (DM-7)');
delete from public.blocks;

-- 3. A suspended or banned rider is null, as private.person shows them everywhere else.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '3 days'
where user_id = pg_temp.uid('U-PIN');
select is((select pg_temp.t1('U-DRV') #> '{seats,1,rider}'), 'null'::jsonb, 'a suspended rider: null');
update public.profile_private set account_status = 'banned', suspended_until = null where user_id = pg_temp.uid('U-PIN');
select is((select pg_temp.t1('U-DRV') #> '{seats,1,rider}'), 'null'::jsonb, 'a banned rider: null');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-PIN');
select is((select pg_temp.t1('U-DRV') #>> '{seats,1,rider,last_name}'), 'Salameh', 'and an active one is named again');

-- 4. A passenger has no seats list; another rider reaches them through co_riders only, as the person fields.
create temp table p1 as select pg_temp.t1('U-ACC') as v;
select ok((select not (v ? 'seats') from p1), 'U-ACC reads no seats list, so no rider of one');
select is((select array_agg(k order by k) from p1, jsonb_array_elements(v -> 'co_riders') as c, jsonb_object_keys(c) as k),
  array['first_name', 'has_photo', 'id', 'last_name', 'verified'], 'its co_riders carry the person keys only, as before');

-- 5. A requester sees no rider and no rider's name.
create temp table r1 as select pg_temp.t1('U-REQ') as v;
select ok((select not (v ?| array['seats', 'co_riders', 'rider']) and v::text !~ 'Maya|Khoury|Nour|Salameh' from r1),
  'a requester page has no seats, no co_riders and no rider name');

-- 6. The grants and the refusals are as they were.
select is((select has_function_privilege('anon', 'public.get_trip(uuid)', 'execute')), false, 'anon still cannot call get_trip');
select * from finish();
rollback;
