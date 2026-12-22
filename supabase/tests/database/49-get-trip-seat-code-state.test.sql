-- B38, DS-07: get_trip tells the driver, per seat, whether the pickup code can still board it (design 02 §7.1; 03 §4.7
-- BK-5, DL-19; 05 M36). `code_state` is get_pickup_code's open / used / locked seen from the driver's side, null on a
-- seat that is not live. A seat the passenger marked on board is still open (the server takes the code for it); one
-- boarded by code is used; five wrong codes, or the driver's « Picked up without code », lock it. The code and the
-- try count never reach the driver, and a passenger's or a requester's page gains nothing. Fictitious people only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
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
    and pg_temp.t1('U-DRV')::text !~ '4821'), 'no code, no try count and no proof time on the seat');
select ok((select not (pg_temp.t1('U-ACC')::text ~ 'code_state')), 'the booked passenger''s page has no code_state');
select ok((select not (pg_temp.t1('U-REQ')::text ~ 'code_state')), 'a requester''s page has no code_state');

select * from finish();
rollback;
