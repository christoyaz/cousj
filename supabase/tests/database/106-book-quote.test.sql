-- B90 part 2a (extra X7; review-log X7-1): the passenger's quote for booking an instant trip in one call.
-- begin_book_quote checks the caller and the trip with the member's token, svc.book_quote_context reads the trip, and
-- svc.store_route_quote stores an insert quote that names no request. Who may call each is the generated matrices;
-- this file proves the rules. Fictitious people and public corners only; everything rolls back. The helpers are
-- 27-insert-quote's.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(28);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- T1's live stop of a kind (its one pickup, B1's, while no other is added).
create function pg_temp.sid(p_kind text) returns uuid
language sql stable as $$
  select s.id from public.trip_stops as s
  where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.kind::text = p_kind and s.status <> 'removed'
$$;

-- An instant as trip-quote sends it, in UTC with its offset (03 §1.5).
create function pg_temp.iso(p timestamptz) returns text
language sql immutable as $$
  select to_char(p at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
$$;

-- Runs one statement, as a persona when p_code is given: 'ok', or the SQLSTATE, the message and the detail's
-- field/rule. The raw detail is kept in cousj_test.detail (to prove no coordinate is echoed). Always rolled back.
create function pg_temp.run(p_sql text, p_code text default null) returns text
language plpgsql
as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    if p_code is not null then
      perform tests.authenticate_as(p_code);
    end if;
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  if v_state = 'P0U01' then
    return 'ok';
  end if;
  perform pg_catalog.set_config('cousj_test.detail', coalesce(v_detail, ''), true);
  return v_state || ' ' || v_message || case when v_detail like '{%'
    then coalesce(' ' || (v_detail::jsonb ->> 'field') || '/' || (v_detail::jsonb ->> 'rule'), '') else '' end;
end;
$$;

-- A valid insert quote of U-DRV for RQ1 on T1 at route version 2: the start, RQ1's new pickup (the Jounieh
-- highway exit), B1's pickup and the campus, each existing stop with its id and the legs; B1's pickup shifted
-- 240 s later. p_over is merged in and p_drop removed.
create function pg_temp.iq(p_over jsonb default '{}', p_drop text[] default '{}') returns jsonb
language sql stable as $$
  select (jsonb_build_object(
    'mode', 'insert', 'trip_id', t.id, 'route_version', 2, 'subject_request_id', 'a3100000-0000-4000-8000-000000000001',
    'requested_by', t.driver_id, 'inputs_hash', repeat('2', 64),
    'stops', jsonb_build_array(
      jsonb_build_object('seq', 0, 'kind', 'origin', 'stop_id', pg_temp.sid('origin'), 'point', '[35.6267, 33.9817]'::jsonb,
        'label', 'Kaslik', 'eta_at', pg_temp.iso(t.departure_at)),
      jsonb_build_object('seq', 1, 'kind', 'pickup', 'point', '[35.6176, 33.9708]'::jsonb, 'label', 'Jounieh highway exit',
        'eta_at', pg_temp.iso(t.departure_at + interval '4 minutes'), 'leg_distance_m', 1500, 'leg_duration_s', 240),
      jsonb_build_object('seq', 2, 'kind', 'pickup', 'stop_id', pg_temp.sid('pickup'), 'point', '[35.6106, 33.9532]'::jsonb,
        'label', 'Zouk Mosbeh roundabout', 'eta_at', pg_temp.iso(t.departure_at + interval '15 minutes'),
        'promised_at', pg_temp.iso(t.departure_at + interval '15 minutes'), 'leg_distance_m', 2100, 'leg_duration_s', 660),
      jsonb_build_object('seq', 3, 'kind', 'destination', 'stop_id', pg_temp.sid('destination'),
        'point', jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)), 'label', c.short_name,
        'eta_at', pg_temp.iso(t.departure_at + interval '24 minutes'), 'leg_distance_m', 17300, 'leg_duration_s', 540)),
    'route_line', jsonb_build_object('type', 'LineString', 'coordinates',
      jsonb_build_array('[35.6267, 33.9817]'::jsonb, '[35.6176, 33.9708]'::jsonb, '[35.6106, 33.9532]'::jsonb,
        jsonb_build_array(st_x(c.location::geometry), st_y(c.location::geometry)))),
    'distance_m', 20900, 'duration_s', 1440, 'detour_m', 600, 'detour_s', 120,
    'campus_eta_at', pg_temp.iso(t.departure_at + interval '24 minutes'), 'breaks_promise', false,
    'shifts', jsonb_build_array(jsonb_build_object('stop_id', pg_temp.sid('pickup'), 'shift_s', 240)),
    'provider', 'osrm') || p_over) - p_drop
  from public.trips as t join public.campuses as c on c.id = t.campus_id
  where t.id = 'a2800000-0000-4000-8000-000000000001'
$$;

-- svc.store_route_quote as the service (the trip-quote Edge Function's key).
create function pg_temp.store(p_quote jsonb) returns text
language sql as $$
  select pg_temp.run(format('select svc.store_route_quote(%L::jsonb)', p_quote::text), 'svc')
$$;


-- The passenger's quote: RQ1's shape with no request named, asked by p_code.
create function pg_temp.bq(p_code text, p_over jsonb default '{}') returns jsonb
language sql stable as $$
  select pg_temp.iq(jsonb_build_object('requested_by', pg_temp.uid(p_code)) || p_over, array['subject_request_id'])
$$;

create function pg_temp.begin_as(p_code text) returns text
language sql as $$
  select pg_temp.run($q$select public.begin_book_quote('a2800000-0000-4000-8000-000000000001')$q$, p_code)
$$;

create function pg_temp.flag(p_on boolean) returns void
language sql as $$
  update public.app_settings set value = to_jsonb(p_on) where key = 'features.instant_booking'
$$;

create function pg_temp.instant(p_on boolean) returns void
language sql as $$
  update public.trips set instant_booking = p_on where id = 'a2800000-0000-4000-8000-000000000001'
$$;

-- 1. Off, or a trip that is not instant: no quote.
select pg_temp.instant(true);
select is(pg_temp.begin_as('U-UNR'), 'PT400 invalid_input instant_booking/not_available', 'the flag is off');
select is(pg_temp.store(pg_temp.bq('U-UNR')), 'PT400 invalid_input subject_request_id/required',
  'off: a quote naming no request is not stored');
select pg_temp.flag(true);
select pg_temp.instant(false);
select is(pg_temp.begin_as('U-UNR'), 'PT400 invalid_input trip_id/not_available', 'the trip is not instant');
select is(pg_temp.store(pg_temp.bq('U-UNR')), 'PT400 invalid_input subject_request_id/required',
  'nor is one stored for it');
select pg_temp.instant(true);

-- 2. Who may ask.
select is(pg_temp.begin_as('U-UNR'), 'ok', 'a member asks for an instant trip');
select is(pg_temp.begin_as('U-DRV'), 'PT400 invalid_input trip_id/own_trip', 'not the driver');
select is(pg_temp.begin_as('U-BLK'), 'PT404 not_found', 'a blocked member finds nothing');
select is(pg_temp.begin_as('U-SUS'), 'PT403 account_inactive', 'nor a suspended one');

-- 3. The read.
create temp table ctx as select svc.book_quote_context('a2800000-0000-4000-8000-000000000001', 33.9708, 35.6176,
  'Jounieh highway exit') as c;
select is((select c -> 'request' from ctx),
  '{"id": null, "label": "Jounieh highway exit", "point": [35.6176, 33.9708]}'::jsonb, 'the passenger''s pickup');
select is((select c ->> 'trip_id' from ctx), 'a2800000-0000-4000-8000-000000000001', 'on the trip');
select ok((select jsonb_array_length(c -> 'stops') >= 2 and c ? 'route_version' from ctx), 'with its live stops');
select is(pg_temp.run($q$select svc.book_quote_context('a2800000-0000-4000-8000-000000000001', 33.97, 35.61, '')$q$),
  'PT400 invalid_input pickup_label/required', 'a label is needed');

-- 4. The store.
select is(pg_temp.store(pg_temp.bq('U-UNR')), 'ok', 'a passenger''s quote that names no request is stored');
select is(pg_temp.store(pg_temp.bq('U-DRV')), 'PT400 invalid_input subject_request_id/required',
  'the driver''s still names one');
select is(pg_temp.store(pg_temp.iq()), 'ok', 'and the driver''s own quote is as before');
create temp table kept as select (svc.store_route_quote(pg_temp.bq('U-UNR')) ->> 'quote_id')::uuid as id;
select is((select row(q.mode, q.subject_request_id, q.requested_by = pg_temp.uid('U-UNR'))::text
  from private.route_quotes as q join kept as k on k.id = q.id), '(insert,,t)', 'kept for that passenger');
select is(pg_temp.run(format($q$select private.check_insert_quote(%L, 'a2800000-0000-4000-8000-000000000001',
  'a3100000-0000-4000-8000-000000000001')$q$, (select id from kept))),
  'PT400 invalid_input p_route_quote_id/quote_unknown', 'a driver''s accept cannot use it');

-- 5. The trip's state, checked at each step. p_setup runs as the owner, then p_sql as p_code; both are undone.
create function pg_temp.after(p_setup text, p_sql text, p_code text) returns text
language plpgsql
as $$
declare
  v_out text;
begin
  begin
    execute p_setup;
    v_out := pg_temp.run(p_sql, p_code);
    raise exception using errcode = 'P0U01', message = v_out;
  exception when sqlstate 'P0U01' then
    v_out := sqlerrm;
  end;
  return v_out;
end;
$$;
create temp table s as select
  $q$update public.trips set seats_total = 1 where id = 'a2800000-0000-4000-8000-000000000001'$q$ as full_trip,
  $q$update public.trips set status = 'cancelled', cancelled_at = now()
    where id = 'a2800000-0000-4000-8000-000000000001'$q$ as cancelled,
  $q$select public.begin_book_quote('a2800000-0000-4000-8000-000000000001')$q$ as begin_q,
  $q$select svc.book_quote_context('a2800000-0000-4000-8000-000000000001', 33.9708, 35.6176, 'Jounieh')$q$ as read_q;
grant select on s to authenticated, service_role;

select is((select pg_temp.after(full_trip, begin_q, 'U-UNR') from s), 'PT409 trip_full', 'a full trip');
select is((select pg_temp.after(cancelled, begin_q, 'U-UNR') from s), 'PT404 not_found', 'a cancelled trip');
select is((select pg_temp.after(format('update public.profile_private set account_status = ''suspended'', suspended_until = now() + interval ''1 day'' where user_id = %L',
  pg_temp.uid('U-DRV')), begin_q, 'U-UNR') from s), 'PT404 not_found', 'a suspended driver takes no booking');
select is((select pg_temp.after($q$update public.app_settings set value = '100000' where key =
  'request.expiry_before_departure'$q$, begin_q, 'U-UNR') from s), 'PT409 too_late', 'too close to the departure');
select is((select pg_temp.after(format($q$update public.app_settings set value = '1' where key = 'limits.quotes_per_min';
  select private.rl_hit('trip_quote', %L, 1, interval '1 minute')$q$, pg_temp.uid('U-UNR')::text),
  begin_q, 'U-UNR') from s), 'PT429 rate_limited', 'the quote limit');
select is((select pg_temp.after(full_trip, read_q, null) from s), 'PT409 trip_full', 'the read refuses a full trip');
select is((select pg_temp.after(cancelled, read_q, null) from s), 'PT404 not_found', 'and a cancelled one');
select is(pg_temp.run($q$select svc.book_quote_context('a2800000-0000-4000-8000-000000000001', 48.85, 2.35, 'Paris')$q$),
  'PT400 pin_out_of_area pin/outside_lebanon', 'a pickup outside the area');
select is((select pg_temp.after(cancelled, format('select svc.store_route_quote(%L::jsonb)',
  pg_temp.bq('U-UNR')::text), null) from s), 'PT400 invalid_input subject_request_id/required',
  'no quote is stored for a cancelled trip');

select is((select pg_temp.after(full_trip, format('select svc.store_route_quote(%L::jsonb)',
  pg_temp.bq('U-UNR')::text), null) from s), 'PT400 invalid_input subject_request_id/required',
  'nor for a full one');
select is(pg_temp.store(pg_temp.bq('U-UNR', jsonb_build_object('requested_by', upper(pg_temp.uid('U-DRV')::text)))),
  'PT400 invalid_input subject_request_id/required', 'the driver''s id in capitals is still the driver''s');

select * from finish();
rollback;
