-- B32 part 5a, public.begin_pin_refine and svc.refine_pins_context (design 04 §2.3 and §2.6, the second batch form of
-- `refine`: one trip, up to ten pins; 03 §4.3, §4.4; 08 V-3, V-9; student decision 17 Dec 2026, decisions log): the
-- database side of the driver's pin refine. begin_pin_refine is the driver's own call (the trip, the ids, the quote
-- limit); svc.refine_pins_context is the function's read: the trip with its live stops (the driver's own, exact) and,
-- for each asked pin that search_passenger_requests would list, the centre of the pin's V-9 area and nothing else.
-- What it must never do: let a driver with several trips narrow a pin below its area, so no number measured from the
-- pin's true point can exist downstream: the point is the same for every true point of the cell. Who may execute them
-- is the generated matrix (supabase/tests/rpc/); this file proves the rules. Fictitious rows only; all rolled back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(76);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.set(p_key text, p_value jsonb) returns void
language sql as $$ update public.app_settings set value = p_value where key = p_key $$;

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
    v := jsonb_build_object('ok', v);
    raise exception using errcode = 'P0099', message = 'rollback', detail = v::text;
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
create function pg_temp.out(p jsonb) returns text
language sql immutable as $$
  select case when p ? 'ok' then 'ok'
    else concat_ws(' ', p ->> 'message', p #>> '{detail,field}', p #>> '{detail,rule}') end
$$;

create temp table k (name text primary key, v uuid) on commit drop;
grant all on k to public;
insert into k values ('t1', 'a2800000-0000-4000-8000-000000000001'), ('t2', 'a2800000-0000-4000-8000-000000000002'),
  ('r1', 'a3200000-0000-4000-8000-000000000001'), ('r2', 'a3200000-0000-4000-8000-000000000002'),
  ('r3', 'a3200000-0000-4000-8000-000000000003');
create function pg_temp.k(p text) returns uuid language sql stable as $$ select v from k where name = p $$;

-- An id list as SQL: pg_temp.ids('r1', 'r2') is array['a32...01', 'a32...02']::uuid[].
create function pg_temp.ids(variadic p text[]) returns text
language sql stable as $$
  select 'array[' || string_agg(quote_literal(pg_temp.k(x)), ', ' order by o) || ']::uuid[]' from unnest(p) with ordinality as u (x, o)
$$;

-- begin_pin_refine as a persona.
create function pg_temp.begin(p_code text, p_trip uuid, p_ids text) returns jsonb
language sql as $$ select pg_temp.call(p_code, format('select public.begin_pin_refine(%L, %s)', p_trip, p_ids)) $$;
-- svc.refine_pins_context for a caller (a persona code) as the service.
create function pg_temp.ctx(p_ids text, p_caller text default 'U-DRV', p_trip uuid default 'a2800000-0000-4000-8000-000000000001')
returns jsonb
language sql as $$
  select pg_temp.call('svc', format('select svc.refine_pins_context(%L::uuid, %L::uuid, %s)', pg_temp.uid(p_caller), p_trip, p_ids))
$$;
-- The pin ids of the context's `pins`, in order.
create function pg_temp.pin_ids(p jsonb) returns text[]
language sql immutable as $$
  select coalesce(array_agg(e ->> 'passenger_request_id' order by o), '{}')
  from jsonb_array_elements(p #> '{ok,pins}') with ordinality as x (e, o)
$$;
-- The ids search_passenger_requests lists for U-DRV on T1, in its order.
create function pg_temp.listed() returns text[]
language sql as $$
  select coalesce(array_agg(e ->> 'passenger_request_id' order by o), '{}')
  from jsonb_array_elements(pg_temp.call('U-DRV', format('select public.search_passenger_requests(%L)', pg_temp.k('t1'))) -> 'ok')
    with ordinality as x (e, o)
$$;
create function pg_temp.srt(p text[]) returns text[] language sql immutable as $$ select coalesce(array_agg(x order by x), '{}') from unnest(p) as u (x) $$;
-- p_setup (an owner statement), then: what the listing and the context both say for R1, R2 and R3; all rolled back.
create function pg_temp.agree(p_setup text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    v := jsonb_build_object('listed', to_jsonb(pg_temp.srt(pg_temp.listed())), 'context',
      to_jsonb(pg_temp.srt(pg_temp.pin_ids(pg_temp.ctx(pg_temp.ids('r1', 'r2', 'r3'))))));
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;

-- The `trips` of the context after a setup, rolled back.
create function pg_temp.trips_after(p_setup text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    raise exception using errcode = 'P0098', message = 'rollback', detail = (pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,trips}')::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;
-- agree(), for another trip of U-DRV and its own ids: what the listing and the context both say.
create function pg_temp.agree_on(p_setup text, p_trip uuid, p_ids text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    v := jsonb_build_object('listed', to_jsonb(pg_temp.srt(coalesce((
        select array_agg(e ->> 'passenger_request_id')
        from jsonb_array_elements(pg_temp.call('U-DRV', format('select public.search_passenger_requests(%L)', p_trip)) -> 'ok') as e), '{}'))),
      'context', to_jsonb(pg_temp.srt(pg_temp.pin_ids(pg_temp.ctx(p_ids, 'U-DRV', p_trip)))));
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;
create function pg_temp.both(p_ids text[]) returns jsonb
language sql immutable as $$ select jsonb_build_object('listed', to_jsonb(p_ids), 'context', to_jsonb(p_ids)) $$;

create function pg_temp.limit_twice() returns text
language plpgsql as $$
declare
  v text;
  v_t1 constant uuid := pg_temp.k('t1');
  v_r1 constant uuid := pg_temp.k('r1');
begin
  begin
    perform pg_temp.set('limits.quotes_per_min', '1'::jsonb);
    perform tests.authenticate_as('U-DRV');
    perform public.begin_pin_refine(v_t1, array[v_r1]);
    perform public.begin_pin_refine(v_t1, array[v_r1]);
    v := 'no error';
  exception when others then
    get stacked diagnostics v = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
-- p_setup (an owner statement) and then p_call (a select of one jsonb), all rolled back.
create function pg_temp.after_set(p_setup text, p_call text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_detail text;
begin
  begin
    execute p_setup;
    execute p_call into v;
    raise exception using errcode = 'P0098', message = 'rollback', detail = v::text;
  exception when sqlstate 'P0098' then
    get stacked diagnostics v_detail = pg_exception_detail;
    v := v_detail::jsonb;
  end;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------------------------------------------
-- begin_pin_refine: the driver's own call. The trip's driver, its trip scheduled, one to ten distinct ids.
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.ids('r1', 'r2'))), 'ok', 'the trip''s driver may begin a pin refine');
select is(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.ids('r1', 'r2')) #>> '{ok,requested_by}', pg_temp.uid('U-DRV')::text,
  'it names the caller, whom the function asks the service read about');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.ids('r1')) -> 'ok') as k),
  array['requested_by', 'trip_id'], 'it answers the caller and the trip, nothing of a pin');
select is(pg_temp.out(pg_temp.begin('U-ACC', pg_temp.k('t1'), pg_temp.ids('r1'))), 'not_found trip_id', 'a passenger of the trip is not_found');
select is(pg_temp.out(pg_temp.begin('U-BLK', pg_temp.k('t1'), pg_temp.ids('r1'))), 'not_found trip_id', 'another member is not_found');
select is(pg_temp.out(pg_temp.begin('U-DRV', gen_random_uuid(), pg_temp.ids('r1'))), 'not_found trip_id', 'an unknown trip is not_found, as a trip that is not theirs');
select is(pg_temp.out(pg_temp.begin('U-SUS', pg_temp.k('t1'), pg_temp.ids('r1'))), 'account_inactive', 'a suspended member: account_inactive');
select is(pg_temp.out(pg_temp.after_set('update public.trips set status = ''cancelled'', cancelled_at = now() where id = ' || quote_literal(pg_temp.k('t1')),
  format('select pg_temp.begin(%L, %L, %L)', 'U-DRV', pg_temp.k('t1'), pg_temp.ids('r1')))), 'invalid_state trip', 'a trip that is not scheduled is invalid_state');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), 'array[]::uuid[]')), 'invalid_input passenger_request_ids one_to_ten', 'no id is invalid_input');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), 'null::uuid[]')), 'invalid_input passenger_request_ids one_to_ten', 'no list is invalid_input');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), 'array(select gen_random_uuid() from generate_series(1, 11))')),
  'invalid_input passenger_request_ids one_to_ten', 'eleven ids are invalid_input (match.refine_top_n is the ceiling)');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), 'array(select gen_random_uuid() from generate_series(1, 10))')),
  'ok', 'ten ids are fine, and an id nobody can see is no error here (the read leaves it out)');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), pg_temp.ids('r1', 'r1'))), 'invalid_input passenger_request_ids distinct', 'a repeated id is invalid_input');
select is(pg_temp.out(pg_temp.begin('U-DRV', pg_temp.k('t1'), format('array[%L, null]::uuid[]', pg_temp.k('r1')))),
  'invalid_input passenger_request_ids uuid', 'a null among the ids is invalid_input');
select is(pg_temp.limit_twice(), 'rate_limited', 'the second call in a minute is rate_limited at limits.quotes_per_min = 1');

-- ---------------------------------------------------------------------------------------------------------------
-- svc.refine_pins_context. The answer: the campus, the settings, the holidays, the one trip and the pins.
select is(pg_temp.out(pg_temp.ctx(pg_temp.ids('r1', 'r2'))), 'ok', 'the service reads the context for the driver''s own trip');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.ctx(pg_temp.ids('r1', 'r2')) -> 'ok') as k),
  array['campus', 'holidays', 'pins', 'settings', 'trips'], 'it holds the campus, settings, holidays, trips and pins');
select is(jsonb_array_length(pg_temp.ctx(pg_temp.ids('r1', 'r2')) #> '{ok,trips}'), 1, 'one trip');
select is(pg_temp.ctx(pg_temp.ids('r1', 'r2')) #>> '{ok,trips,0,trip_id}', pg_temp.k('t1')::text, 'it is the asked trip');
select is((select array_agg(s ->> 'kind' order by (s ->> 'seq')::int) from jsonb_array_elements(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,trips,0,stops}') as s),
  array['origin', 'pickup', 'destination'], 'the trip''s live stops in order (the removed pickup is not among them)');
select is((select (s #> '{point}')::text from jsonb_array_elements(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,trips,0,stops}') as s where s ->> 'kind' = 'pickup'),
  (select jsonb_build_array(st_x(point::geometry), st_y(point::geometry))::text from public.trip_stops
   where trip_id = pg_temp.k('t1') and kind = 'pickup' and status <> 'removed'),
  'the driver''s own stops are exact: it knows where its rider waits');
select ok((select bool_and(s -> 'promised_at' = 'null'::jsonb and s -> 'planned_eta_at' = 'null'::jsonb and s -> 'leg_distance_m' = 'null'::jsonb
    and s -> 'leg_duration_s' = 'null'::jsonb) from jsonb_array_elements(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,trips,0,stops}') as s),
  'no promise, planned time or stored leg is sent: the chain is recomputed from points');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.ctx(pg_temp.ids('r1', 'r2')) #> '{ok,pins,0}') as k),
  array['passenger_request_id', 'point'], 'a pin is its id and one point: no name, label, note, time, passenger or true point');
select is(pg_temp.pin_ids(pg_temp.ctx(pg_temp.ids('r1', 'r2'))), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text], 'the pins asked, in the order asked');
select is(pg_temp.pin_ids(pg_temp.ctx(pg_temp.ids('r2', 'r1'))), array[pg_temp.k('r2')::text, pg_temp.k('r1')::text], 'and in another order when asked so');
select is(pg_temp.pin_ids(pg_temp.ctx(pg_temp.ids('r1', 'r2', 'r3'))), array[pg_temp.k('r1')::text, pg_temp.k('r2')::text],
  'R3 (U-DRV blocked its owner) is left out in silence, as search_passenger_requests leaves it out');
select is((select p -> 'point' from jsonb_array_elements(pg_temp.ctx(pg_temp.ids('r2')) #> '{ok,pins}') as p),
  (select jsonb_build_array((private.point_area(pin) #>> '{centre,lng}')::numeric, (private.point_area(pin) #>> '{centre,lat}')::numeric)
   from public.passenger_requests where id = pg_temp.k('r2')),
  'the pin is the centre of its V-9 area, [lng, lat]');
select ok(position('35.5951' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0 and position('33.9235' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0
  and position('Jal el Dib' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0 and position('Zouk Mikael' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0
  and position('Rana' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0 and position('Nassar' in pg_temp.ctx(pg_temp.ids('r1', 'r2'))::text) = 0,
  'R2''s true coordinates, the pins'' labels and the passengers'' names appear nowhere in the answer');

-- The residual of 17 Dec: a driver with several trips must not narrow a pin below its area. Every true point of one
-- cell gives the very same context, so no number computed from it can tell them apart: R2 moved four ways inside its
-- cell (the precondition: its area does not change), the whole answer is the same as with R2 where it is.
select ok(bool_and(private.point_area(st_setsrid(st_makepoint(35.5951 + d.dx, 33.9235 + d.dy), 4326)::geography)
    = private.point_area('SRID=4326;POINT(35.5951 33.9235)'::geography)), 'precondition: the five moved points lie in R2''s cell (the same area)')
  from (values (0.0006, 0), (0.0030, 0), (0, 0.0006), (0, -0.0006), (0.0030, 0.0015)) as d (dx, dy);
select is(pg_temp.after_set(format('update public.passenger_requests set pin = ''SRID=4326;POINT(35.5957 33.9235)'' where id = %L', pg_temp.k('r2')),
    format('select pg_temp.ctx(%L)', pg_temp.ids('r1', 'r2'))), pg_temp.ctx(pg_temp.ids('r1', 'r2')), 'R2 moved 55 m east: the same context');
select is(pg_temp.after_set(format('update public.passenger_requests set pin = ''SRID=4326;POINT(35.5981 33.9250)'' where id = %L', pg_temp.k('r2')),
    format('select pg_temp.ctx(%L)', pg_temp.ids('r1', 'r2'))), pg_temp.ctx(pg_temp.ids('r1', 'r2')), 'R2 moved 280 m east and 165 m north: the same context');
select is(pg_temp.after_set(format('update public.passenger_requests set pin = ''SRID=4326;POINT(35.5951 33.9241)'' where id = %L', pg_temp.k('r2')),
    format('select pg_temp.ctx(%L)', pg_temp.ids('r1', 'r2'))), pg_temp.ctx(pg_temp.ids('r1', 'r2')), 'R2 moved 65 m north: the same context');
select is(pg_temp.after_set(format('update public.passenger_requests set pin = ''SRID=4326;POINT(35.5951 33.9229)'' where id = %L', pg_temp.k('r2')),
    format('select pg_temp.ctx(%L)', pg_temp.ids('r1', 'r2'))), pg_temp.ctx(pg_temp.ids('r1', 'r2')), 'R2 moved 65 m south: the same context');
select isnt(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,pins,0,point}', pg_temp.ctx(pg_temp.ids('r2')) #> '{ok,pins,0,point}',
  'two pins in different cells still have different points: the area is the unit, not nothing');
-- The same pin read through the driver's other trip (T2 goes to CSM, so a CST pin is not one of its pins at all).
select is(pg_temp.pin_ids(pg_temp.ctx(pg_temp.ids('r1', 'r2'), 'U-DRV', pg_temp.k('t2'))), '{}'::text[],
  'a pin for another campus is never read through a trip of that other campus (T-CAMP-5)');

-- The pins it leaves out are exactly those search_passenger_requests would not list: the same state changes are applied
-- to both (53-pin-search's), and the two answers must be the same set every time.
select is(pg_temp.agree('select 1'), pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'at rest both give R1 and R2');
select is(pg_temp.agree(format('delete from public.blocks where blocker_id = %L and blocked_id = %L', pg_temp.uid('U-DRV'), pg_temp.uid('U-BLK'))),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text, pg_temp.k('r3')::text]), 'without the block, R3 is in both');
select is(pg_temp.agree(format('update public.profile_private set accept_invites = false where user_id = %L', pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), '"Drivers may invite me" off: out of both');
select is(pg_temp.agree(format('insert into public.blocks (blocker_id, blocked_id) values (%L, %L)', pg_temp.uid('U-PIN'), pg_temp.uid('U-DRV'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a block by the passenger: out of both');
select is(pg_temp.agree(format('update public.profile_private set account_status = ''suspended'', suspended_until = now() + interval ''3 days'' where user_id = %L', pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a suspended passenger: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set local_time = ''08:31'', needed_at = needed_at + interval ''31 minutes'', expires_at = expires_at + interval ''31 minutes'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), '36 minutes after the promise: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set local_time = ''08:25'', needed_at = needed_at + interval ''25 minutes'', expires_at = expires_at + interval ''25 minutes'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'exactly 30 minutes after it: in both (the bound is inclusive)');
select is(pg_temp.agree(format('update public.passenger_requests set direction = ''from_campus'', time_kind = ''depart_at'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'another direction: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set local_date = local_date + 1, needed_at = needed_at + interval ''1 day'', expires_at = expires_at + interval ''1 day'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'another day: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set pin = ''SRID=4326;POINT(35.6400 33.8850)'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'outside the corridor: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set status = ''cancelled'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a cancelled pin: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set expires_at = now() - interval ''1 second'' where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'an expired pin: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set campus_id = (select id from public.campuses where code = ''CSM'') where id = %L', pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a pin for another campus: out of both');
select is(pg_temp.agree(format('insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, pickup_point, pickup_label, status, expires_at)
    select ''request'', t.id, %L, t.driver_id, ''occurrence'', ''SRID=4326;POINT(35.5951 33.9235)'', ''Jal el Dib roundabout'', ''pending'',
      least(t.departure_at - interval ''15 minutes'', now() + interval ''12 hours'') from public.trips as t where t.id = %L', pg_temp.uid('U-PIN'), pg_temp.k('t1'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a passenger with a pending request on the trip: out of both');
select is(pg_temp.agree(format('insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
    select t.id, %L, t.driver_id, ''confirmed'', ''Jal el Dib roundabout'', t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = %L', pg_temp.uid('U-PIN'), pg_temp.k('t1'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a passenger with a live seat on the trip: out of both');
select is(pg_temp.agree(format('update public.passenger_requests set passenger_id = %L where id = %L', pg_temp.uid('U-DRV'), pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'the driver''s own pin: out of both');


-- The cases the filters above did not reach: the invited exception, the three seat clauses, the cut-off, from a campus.
-- A pending invite of the caller's own, from R2, keeps R2 in both (the one exception to "no pending link").
select is(pg_temp.agree(format('insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point, pickup_label, status, expires_at)
    select ''invite'', t.id, p.passenger_id, t.driver_id, ''occurrence'', p.id, null, ''Jal el Dib'', ''pending'', least(t.departure_at - interval ''15 minutes'', now() + interval ''12 hours'', p.expires_at)
    from public.trips as t join public.passenger_requests as p on p.id = %L where t.id = %L', pg_temp.k('r2'), pg_temp.k('t1'))),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'a pending invite of the driver''s own from R2 keeps R2 in both');
-- An accepted invite from R2 whose seat was cancelled afterwards (the request row stays accepted): R2 stays out of both.
select is(pg_temp.agree(format('insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, confirmed_at, cancelled_at, edit_seq_seen)
    select t.id, p.passenger_id, t.driver_id, ''cancelled_by_passenger'', ''Jal el Dib'', t.departure_at, t.window_end_at, now(), now(), t.edit_seq from public.trips as t join public.passenger_requests as p on p.id = %L where t.id = %L;
    insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point, pickup_label, status, expires_at, decided_at, booking_id)
    select ''invite'', t.id, p.passenger_id, t.driver_id, ''occurrence'', p.id, null, ''Jal el Dib'', ''accepted'', t.departure_at - interval ''15 minutes'', now(), b.id
    from public.trips as t join public.passenger_requests as p on p.id = %L join public.bookings as b on b.trip_id = t.id and b.passenger_id = p.passenger_id where t.id = %L', pg_temp.k('r2'), pg_temp.k('t1'), pg_temp.k('r2'), pg_temp.k('t1'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'an accepted invite whose seat was cancelled: R2 stays out of both');
-- The invited exception is one pin only: a second open pin of R2's member stays out beside the pending invite from R2.
select is(pg_temp.agree_on(format('insert into public.passenger_requests select (jsonb_populate_record(p, jsonb_build_object(''id'', ''a3200000-0000-4000-8000-0000000000b2''))).* from public.passenger_requests as p where p.id = %L;
    insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, scope, passenger_request_id, pickup_point, pickup_label, status, expires_at)
    select ''invite'', t.id, p.passenger_id, t.driver_id, ''occurrence'', p.id, null, ''Jal el Dib'', ''pending'', least(t.departure_at - interval ''15 minutes'', now() + interval ''12 hours'', p.expires_at)
    from public.trips as t join public.passenger_requests as p on p.id = %L where t.id = %L', pg_temp.k('r2'), pg_temp.k('r2'), pg_temp.k('t1')),
    pg_temp.k('t1'), format('array[%L, %L, ''a3200000-0000-4000-8000-0000000000b2'']::uuid[]', pg_temp.k('r1'), pg_temp.k('r2'))),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'a second open pin of the invited member stays out of both');
-- A boarded seat on the trip.
select is(pg_temp.agree(format('insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
    select t.id, %L, t.driver_id, ''boarded'', ''Jal el Dib roundabout'', t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = %L', pg_temp.uid('U-PIN'), pg_temp.k('t1'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a boarded seat on the trip: out of both');
-- A seat on another trip of the same direction on the same Beirut day (a later one, no overlap): out of both.
select is(pg_temp.agree(format('insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at, latest_arrival_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version)
    select ''a2800000-0000-4000-8000-0000000000f3'', t.occurrence_date, t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, t.departure_at + interval ''4 hours'', t.latest_arrival_at + interval ''4 hours'', t.planned_arrival_at + interval ''4 hours'', t.window_end_at + interval ''4 hours'', 3, t.route_line, t.route_distance_m, t.route_duration_s, 1 from public.trips as t where t.id = %L;
    insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
    select t.id, %L, t.driver_id, ''confirmed'', ''Jal el Dib roundabout'', t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = ''a2800000-0000-4000-8000-0000000000f3''', pg_temp.k('t1'), pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a seat on another same-direction trip the same day: out of both (the member rides that day)');
-- A seat on a trip of the other direction whose window overlaps this one's: out of both.
select is(pg_temp.agree(format('insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version)
    select ''a2800000-0000-4000-8000-0000000000f4'', t.occurrence_date, (select user_id from tests.personas where code = ''U-BLK''), t.campus_id, ''from_campus'', t.home_pin, t.home_label, t.departure_at + interval ''10 minutes'', t.planned_arrival_at + interval ''10 minutes'', t.window_end_at, 3, t.route_line, t.route_distance_m, t.route_duration_s, 1 from public.trips as t where t.id = %L;
    insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
    select t.id, %L, t.driver_id, ''confirmed'', ''Jal el Dib roundabout'', t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = ''a2800000-0000-4000-8000-0000000000f4''', pg_temp.k('t1'), pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a seat on an overlapping trip of the other direction: out of both');
-- The cut-off (DL-11): the invite cut-off just past, no pin in either.
select is(pg_temp.agree('update public.app_settings set value = ''100000'' where key = ''trip.publish_min_lead'';
    update public.app_settings set value = to_jsonb(ceil(extract(epoch from (select departure_at from public.trips where id = ''a2800000-0000-4000-8000-000000000001'') - now()) / 60)::int) where key = ''request.expiry_before_departure'''),
  pg_temp.both('{}'::text[]), 'past the invite cut-off: no pin in either');
-- A live stop with no point cannot be chained: the read gives no trip and no pin (fails closed), though the search still lists the pins.
select is(pg_temp.agree('update public.trip_stops set point = null where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup'' and status <> ''removed'''),
  jsonb_build_object('listed', to_jsonb(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'context', '[]'::jsonb),
  'a live stop without a point: the search still lists R1 and R2, the read none (fails closed)');
select is(pg_temp.trips_after('update public.trip_stops set point = null where trip_id = ''a2800000-0000-4000-8000-000000000001'' and kind = ''pickup'' and status <> ''removed'''),
  '[]'::jsonb, 'a live stop without a point: no trip is sent either (never a null coordinate)');
-- From a campus (the time fit reads the departure): U-DRV's trip from CST at 17:30 and U-UNR's pin leaving at 17:45.
select is(pg_temp.agree_on('insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version)
    select ''a2800000-0000-4000-8000-0000000000f1'', t.occurrence_date, t.driver_id, t.campus_id, ''from_campus'', t.home_pin, t.home_label, (t.occurrence_date + time ''17:30'') at time zone ''Asia/Beirut'', (t.occurrence_date + time ''17:52'') at time zone ''Asia/Beirut'', (t.occurrence_date + time ''18:30'') at time zone ''Asia/Beirut'', 3, t.route_line, t.route_distance_m, t.route_duration_s, 1 from public.trips as t where t.id = ''a2800000-0000-4000-8000-000000000001'';
    insert into public.passenger_requests (id, passenger_id, campus_id, direction, pin, pin_label, time_kind, local_date, local_time, needed_at, expires_at)
    select ''a3200000-0000-4000-8000-0000000000f2'', (select user_id from tests.personas where code = ''U-UNR''), p.campus_id, ''from_campus'', p.pin, p.pin_label, ''depart_at'', p.local_date, time ''17:45'', (p.local_date + time ''17:45'') at time zone ''Asia/Beirut'', (p.local_date + time ''17:30'') at time zone ''Asia/Beirut'' from public.passenger_requests as p where p.id = ''a3200000-0000-4000-8000-000000000002''',
    'a2800000-0000-4000-8000-0000000000f1', 'array[''a3200000-0000-4000-8000-0000000000f2'', ''a3200000-0000-4000-8000-000000000001'']::uuid[]'),
  pg_temp.both(array['a3200000-0000-4000-8000-0000000000f2']), 'a from-campus trip lists a from-campus pin only, in both');
-- A member whose account deletion is scheduled is no longer active: out of both.
select is(pg_temp.agree(format('update public.profile_private set deletion_requested_at = now() where user_id = %L', pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text]), 'a passenger with a scheduled deletion: R2 out of both');
-- A removed stop may have lost its point (a deleted account): it hides nothing.
select is(pg_temp.agree('update public.trip_stops set point = null where trip_id = ''a2800000-0000-4000-8000-000000000001'' and status = ''removed'''),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'a removed stop without a point: both pins stay in both');
select is(pg_temp.trips_after('alter table public.trips disable trigger user; update public.trips set route_line = null where id = ''a2800000-0000-4000-8000-000000000001'''),
  '[]'::jsonb, 'a trip with no route line: no trip is sent');
-- A seat on the other direction, hours later, does not mean the member rides this one's way that day.
select is(pg_temp.agree(format('insert into public.trips (id, occurrence_date, driver_id, campus_id, direction, home_pin, home_label, departure_at, planned_arrival_at, window_end_at, seats_total, route_line, route_distance_m, route_duration_s, route_version)
    select ''a2800000-0000-4000-8000-0000000000f5'', t.occurrence_date, (select user_id from tests.personas where code = ''U-BLK''), t.campus_id, ''from_campus'', t.home_pin, t.home_label, t.departure_at + interval ''4 hours'', t.planned_arrival_at + interval ''4 hours'', t.window_end_at + interval ''4 hours'', 3, t.route_line, t.route_distance_m, t.route_duration_s, 1 from public.trips as t where t.id = %L;
    insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at, edit_seq_seen)
    select t.id, %L, t.driver_id, ''confirmed'', ''Jal el Dib roundabout'', t.departure_at, t.window_end_at, 1 from public.trips as t where t.id = ''a2800000-0000-4000-8000-0000000000f5''', pg_temp.k('t1'), pg_temp.uid('U-PIN'))),
  pg_temp.both(array[pg_temp.k('r1')::text, pg_temp.k('r2')::text]), 'a seat on the other direction, not overlapping: both stay');
-- What the context says of the trip and the campus, exactly.
select is(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,campus}', (select jsonb_build_object('point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)), 'label', c.short_name)
  from public.trips as t join public.campuses as c on c.id = t.campus_id where t.id = pg_temp.k('t1')), 'the campus is its point and its short name');
select is((pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,trips,0}') - 'stops', (select jsonb_build_object('trip_id', t.id, 'route_version', t.route_version, 'direction', t.direction,
    'departure_at', t.departure_at, 'latest_arrival_at', t.latest_arrival_at, 'route_distance_m', null, 'route_duration_s', null)
  from public.trips as t where t.id = pg_temp.k('t1')), 'the trip is its id, version, direction and times, and no stored route total');
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.ctx(pg_temp.ids('r1')) #> '{ok,settings}') as k),
  array['dataset_version', 'detour_bucket_s', 'dwell_s', 'max_detour_s', 'max_snap_m', 'min_distance_m', 'simplify_tolerance_m', 'slice_s', 'tod_factors'],
  'the settings are the computation''s and nothing else');

-- Who may read it, and the trip's own rules.
select is(pg_temp.out(pg_temp.ctx(pg_temp.ids('r1'), 'U-ACC')), 'not_found trip_id', 'a caller who does not drive the trip: not_found');
select is(pg_temp.out(pg_temp.ctx(pg_temp.ids('r1'), 'U-DRV', gen_random_uuid())), 'not_found trip_id', 'an unknown trip: not_found');
select is(pg_temp.out(pg_temp.ctx(pg_temp.ids('r1'), 'U-SUS')), 'account_inactive', 'a suspended caller: account_inactive');
select is(pg_temp.out(pg_temp.after_set('update public.trips set status = ''cancelled'', cancelled_at = now() where id = ' || quote_literal(pg_temp.k('t1')),
  format('select pg_temp.ctx(%L)', pg_temp.ids('r1')))), 'invalid_state', 'a trip that is not scheduled: invalid_state');
select is(pg_temp.out(pg_temp.ctx('array(select gen_random_uuid() from generate_series(1, 11))')), 'invalid_input passenger_request_ids one_to_ten', 'eleven ids: invalid_input');
select is(pg_temp.out(pg_temp.ctx('null::uuid[]')), 'invalid_input passenger_request_ids one_to_ten', 'no list: invalid_input');
select is(pg_temp.pin_ids(pg_temp.ctx(format('array[%L, %L]::uuid[]', pg_temp.k('r1'), pg_temp.k('r1')))), array[pg_temp.k('r1')::text], 'a repeated id counts once');
select is(pg_temp.pin_ids(pg_temp.ctx(format('array[gen_random_uuid(), %L, gen_random_uuid()]::uuid[]', pg_temp.k('r1')))), array[pg_temp.k('r1')::text],
  'an id nobody can see is left out in silence');

select * from finish();
rollback;
