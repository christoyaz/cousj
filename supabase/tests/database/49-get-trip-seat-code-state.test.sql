-- B38, DS-07: get_trip tells the driver, per seat, whether the pickup code can still board it (design 02 §7.1; 03 §4.7
-- BK-5, DL-19; 05 M36). `code_state` is get_pickup_code's open / used / locked seen from the driver's side, null on a
-- seat that is not live. A seat the passenger marked on board is still open (the server takes the code for it); one
-- boarded by code is used; five wrong codes, or the driver's « Picked up without code », lock it. The code and the
-- try count never reach the driver, and a passenger's or a requester's page gains nothing. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(23);
set local search_path = "$user", public, extensions;
-- The fixtures are moved by hand below (as the owner), past the transition triggers; the read needs none of them.
set local session_replication_role = replica;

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

-- The driver's view of B1's seat state, and of the whole seat's keys.
create function pg_temp.state() returns text
language sql as $$ select pg_temp.t1('U-DRV') #>> '{seats,0,code_state}' $$;

-- Whether an answer holds the code, at any depth: a number equal to it, or a string or key with its digits anywhere in
-- it, even glued to other digits. The page carries now()-derived timestamps and uuids that can hold the same four by
-- chance, so those are cut out of a string or key before it is read; a longer JSON number is another number.
create function pg_temp.holds_code(p_doc jsonb, p_code text) returns boolean
language sql immutable as $$
  with node(v) as (select jsonb_path_query(p_doc, 'strict $.**')),
  word(w) as (
    select v #>> '{}' from node where jsonb_typeof(v) = 'string'
    union all
    select jsonb_object_keys(v) from node where jsonb_typeof(v) = 'object'
  )
  select exists (select 1 from node where v = to_jsonb(p_code::numeric))
    or exists (select 1 from word where regexp_replace(w,
        '[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}'
        '|[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([+-][0-9]{2}(:[0-9]{2})?|Z)?', ' ', 'g')
      like '%' || p_code || '%')
$$;
select ok(pg_temp.holds_code('{"code": "4821"}', '4821'), 'holds_code: the code as a string');
select ok(pg_temp.holds_code('{"a": 4821}', '4821'), 'holds_code: the code as a number');
select ok(pg_temp.holds_code('{"seats": [{"x": {"anything": [0, "4821"]}}]}', '4821'), 'holds_code: nested, under any key');
select ok(pg_temp.holds_code('{"note": "Your code is 4821."}', '4821'), 'holds_code: inside a sentence');
select ok(pg_temp.holds_code('{"seats": [{"4821": true}]}', '4821'), 'holds_code: as a key');
select ok(pg_temp.holds_code('{"note": "5b000000-4821-4000-8000-000000000001 at 2026-12-24T02:08:36.004821+00:00: 4821"}', '4821'),
  'holds_code: beside a uuid and a timestamp in one text');
select ok(not pg_temp.holds_code('{"at": "2026-12-24T02:08:36.004821+00:00", "id": "5b000000-4821-4000-8000-000000004821",
  "lat": 33.4821, "n": 48210}', '4821'), 'holds_code: not the digits of a timestamp, a uuid or a longer number');
select ok(pg_temp.holds_code('{"s": "148210"}', '4821'), 'holds_code: inside longer digits of a string');
select ok(pg_temp.holds_code('{"s": "48210"}', '4821') and pg_temp.holds_code('{"s": "004821"}', '4821'),
  'holds_code: glued to a digit after it, or zeros before it');
select ok(pg_temp.holds_code('{"at": "2026-12-24 02:08:36.12+004821"}', '4821'), 'holds_code: glued to a timestamp''s offset');

-- 1. B1 is confirmed and the fixtures gave it a code row with no wrong try: open.
select is(pg_temp.state(), 'open', 'a confirmed seat with its code unused is open');

-- 2. A seat nobody asked a code for has no code row yet: still open (reading makes no row).
delete from private.pickup_codes where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.state(), 'open', 'no code row yet: open');
select is((select count(*) from private.pickup_codes where booking_id = 'a3300000-0000-4000-8000-000000000001'), 0::bigint,
  'the driver''s read made no code row');
insert into private.pickup_codes (booking_id, code) values ('a3300000-0000-4000-8000-000000000001', '4821');

-- 3. The passenger taps « I'm on board »: boarded by their own tap, no driver event, no proof: the code still counts.
update public.trips set status = 'in_progress', boarding_at = now() - interval '20 minutes',
  started_at = now() - interval '5 minutes' where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set status = 'boarded', at_pickup_at = now() - interval '4 minutes',
  boarded_at = now() - interval '3 minutes' where id = 'a3300000-0000-4000-8000-000000000001';
insert into public.arrival_events (trip_id, booking_id, kind, source, actor_id, client_event_id, received_at)
select b.trip_id, b.id, 'boarded', 'passenger_tap', b.passenger_id, 'c9000000-0000-4000-8000-0000000000b1', now()
from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.t1('U-DRV') #>> '{seats,0,status}', 'boarded', 'the seat is boarded');
select is(pg_temp.state(), 'open', 'a seat the passenger marked on board is still open for the driver''s code');

-- 4. Five wrong codes lock it.
update private.pickup_codes set wrong_tries = 4 where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.state(), 'open', 'four wrong codes: still open');
update private.pickup_codes set wrong_tries = 5 where booking_id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.state(), 'locked', 'five wrong codes: locked');
update private.pickup_codes set wrong_tries = 0 where booking_id = 'a3300000-0000-4000-8000-000000000001';

-- 5. The driver boarded the seat without code (a driver_tap boarded event, no proof): locked.
update public.arrival_events set source = 'driver_tap', actor_id = (select driver_id from public.trips
  where id = 'a2800000-0000-4000-8000-000000000001') where client_event_id = 'c9000000-0000-4000-8000-0000000000b1';
select is(pg_temp.state(), 'locked', 'boarded by the driver without code: locked');

-- 6. The code matched: used, whatever else is true of the seat.
update public.bookings set pickup_code_at = now() - interval '2 minutes' where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.state(), 'used', 'boarded by code: used');

-- 7. A seat that is not live has no state.
update public.bookings set status = 'no_show', pickup_code_at = null where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.t1('U-DRV') #> '{seats,0,code_state}', 'null'::jsonb, 'a no_show seat: null (the key is there)');
update public.bookings set status = 'confirmed', boarded_at = null, at_pickup_at = null
where id = 'a3300000-0000-4000-8000-000000000001';
delete from public.arrival_events where client_event_id = 'c9000000-0000-4000-8000-0000000000b1';

-- 8. Nothing of the code itself reaches the driver, and only the driver's seats carry the key.
select ok((select not (pg_temp.t1('U-DRV') #> '{seats,0}' ?| array['code', 'wrong_tries', 'tries_left', 'pickup_code_at'])
    and not pg_temp.holds_code(pg_temp.t1('U-DRV'), '4821')), 'no code, no try count and no proof time on the seat');
select ok((select not (pg_temp.t1('U-ACC')::text ~ 'code_state')), 'the booked passenger''s page has no code_state');
select ok((select not (pg_temp.t1('U-REQ')::text ~ 'code_state')), 'a requester''s page has no code_state');

select * from finish();
rollback;
