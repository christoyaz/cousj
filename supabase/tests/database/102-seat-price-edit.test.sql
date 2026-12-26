-- B70 part 2b, extra X3 (docs/design/03-domain-logic.md §3.8): update_trip and update_trip_series take the price
-- choice, downwards only. Golden G2's figures (04 §7.8: 380 for one paid seat, 230 for two). Fictitious people;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns public.trips
language sql stable as $$ select t from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001' $$;
-- The driver's edit of T1 with its current edit_seq: 'ok', or 'code rule'.
create function pg_temp.upd(p_patch text) returns text
language plpgsql volatile as $$
declare
  v_detail text;
  v_message text;
  v_seq constant integer := (pg_temp.t1()).edit_seq;
begin
  begin
    perform tests.authenticate_as('U-DRV');
    perform public.update_trip('a2800000-0000-4000-8000-000000000001', v_seq, p_patch::jsonb);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return concat_ws(' ', v_message, case when v_detail ~ '^\s*\{'
    then coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end);
end;
$$;
create function pg_temp.choice() returns text
language sql stable as $$
  select (pg_temp.t1()).price_mode::text || ' ' || coalesce((pg_temp.t1()).price_cap_minor::text, '-')
$$;
create function pg_temp.locked() returns bigint
language sql stable as $$
  select b.price_locked_minor from public.bookings as b
  where b.trip_id = 'a2800000-0000-4000-8000-000000000001' and b.passenger_id = pg_temp.uid('U-PIN')
$$;

select is(pg_temp.upd('{"price_mode": "free"}'), 'invalid_input not_available', 'off: the key is refused');

update public.vehicle_models set l_per_100km = 15.6810 where slug = 'fixture-hatch';
update public.fuel_prices set status = 'superseded' where status = 'approved';
update public.fx_rates set status = 'superseded' where status = 'approved' and rate_lbp_per_usd = 90000;
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
update public.trips set base_distance_m = 20300, base_duration_s = 1320,
  vehicle_id = 'a5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set peak_applied = true where id = 'a2800000-0000-4000-8000-000000000001';
update public.app_settings set value = 'true' where key = 'features.pricing';
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now()
where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed';
insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, pickup_offset_s,
  window_start_at, window_end_at, edit_seq_seen, leg_duration_s)
select t.id, pg_temp.uid('U-PIN'), t.driver_id, 'confirmed', 'Jounieh highway exit', 660, t.departure_at,
  t.window_end_at, t.edit_seq, 660
from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';

select is(pg_temp.locked(), 380::bigint, 'one rider is locked at the price for one');
select is(pg_temp.upd('{"price_mode": "lowered"}'), 'invalid_input price_mode', 'lowered needs its figure');
select is(pg_temp.upd('{"price_cap_minor": 300}'), 'invalid_input price_mode', 'a figure needs lowered');
select is(pg_temp.upd('{"price_mode": "half"}'), 'invalid_input allowed', 'three modes only');
select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": "300"}'), 'invalid_input price_mode',
  'a figure is a number');
select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": 400}'), 'invalid_input price_increase',
  'not above the suggestion');
select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": 50}'), 'invalid_input below_minimum',
  'not below the minimum seat');
select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": 302}'), 'invalid_input step', 'in the step');
select is(pg_temp.upd('{"price_mode": "auto"}'), 'invalid_input no_change', 'the same choice is no edit');
select is(pg_temp.choice(), 'auto -', 'nothing was written by a refusal');

select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": 300}'), 'ok', 'the driver lowers');
select is(pg_temp.choice() || ' ' || pg_temp.locked(), 'lowered 300 300', 'and the kept amount follows');
select is((select c.fields ? 'price_cap_minor' and c.fields ? 'price_mode' from public.trip_changes as c
  where c.trip_id = 'a2800000-0000-4000-8000-000000000001' order by c.edit_seq desc limit 1), true,
  'the change is recorded for the riders');
select is(pg_temp.upd('{"price_cap_minor": 250.4}'), 'invalid_input step', 'a figure is whole');
select is(pg_temp.upd('{"price_cap_minor": 350}'), 'invalid_input price_increase', 'never up again');
select is(pg_temp.upd('{"price_mode": "auto"}'), 'invalid_input price_increase', 'nor back to automatic');
select is(pg_temp.upd('{"price_cap_minor": 200}'), 'ok', 'lower still, naming the figure only');
select is(pg_temp.locked(), 200::bigint, 'the amount follows again');

update public.trips set status = 'boarding' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.upd('{"price_mode": "free"}'), 'ok', 'free while boarding');
select is(pg_temp.choice() || ' ' || pg_temp.locked(), 'free - 0', 'free, and the seat with it');
select is(pg_temp.upd('{"price_mode": "lowered", "price_cap_minor": 200}'), 'invalid_input price_increase',
  'free stays free');
update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001';
update public.trips set price_mode = 'auto' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.upd('{"price_mode": "free"}'), 'invalid_state price_mode', 'not once under way');

-- A weekly trip (the fixtures' S1, U-DRV's): the choice of the dates still to be made.
create function pg_temp.series(p_patch text) returns text
language plpgsql volatile as $$
declare
  v_detail text;
  v_message text;
  v_seq integer;
begin
  select s.edit_seq into v_seq from public.trip_series as s where s.id = 'a2900000-0000-4000-8000-000000000001';
  begin
    perform tests.authenticate_as('U-DRV');
    perform public.update_trip_series('a2900000-0000-4000-8000-000000000001', v_seq, p_patch::jsonb);
    perform pg_catalog.set_config('role', 'postgres', true);
    perform pg_catalog.set_config('request.jwt.claims', '', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return concat_ws(' ', v_message, case when v_detail ~ '^\s*\{'
    then coalesce(v_detail::jsonb ->> 'rule', v_detail::jsonb ->> 'field') end);
end;
$$;
select is(pg_temp.series('{"price_mode": "lowered", "price_cap_minor": 200}'), 'ok', 'a weekly trip lowers too');
select is((select s.price_mode::text || ' ' || s.price_cap_minor from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001'), 'lowered 200', 'kept on the series');
select is(pg_temp.series('{"price_cap_minor": 250}'), 'invalid_input price_increase', 'and never up');
select is(pg_temp.series('{"price_cap_minor": 1e400}'), 'invalid_input step', 'nor a number past any price');
select is(pg_temp.series('{"price_cap_minor": 150}'), 'ok', 'lower again, naming the figure only');
select is((select s.price_cap_minor || ' ' || s.edit_seq from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001'), '150 3', 'the figure and the version move');

select ok(not has_function_privilege('authenticated', 'private.patch_price(jsonb, public.price_mode, bigint)',
  'execute'), 'no client calls the rule');
select * from finish();
rollback;
