-- B79 (X5): the urgence.numbers setting and get_trip_share_card (03 §4.7, §9 X5; 05 M50; 06 §9.10; review-log
-- X1-7). The matrix rows prove who may call while features.urgence is off; this file proves what the read answers
-- with the flag on, and what the setting refuses. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(46);
set local search_path = "$user", public, extensions;
-- The fixtures are moved by hand below (as the owner), past the transition triggers.
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql as $$ select user_id from tests.personas where code = p_code $$;

create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message;
end;
$$;
create function pg_temp.call() returns text language sql immutable as
  $$ select $q$select public.get_trip_share_card('a2800000-0000-4000-8000-000000000001')$q$::text $$;
create function pg_temp.card(p_code text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_sql constant text := pg_temp.call();
begin
  perform tests.authenticate_as(p_code);
  execute v_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;

-- 1. Grants and the setting row.
select function_privs_are('public', 'get_trip_share_card', array['uuid'], 'anon', '{}'::text[], 'anon cannot call it');
select function_privs_are('public', 'get_trip_share_card', array['uuid'], 'authenticated', array['EXECUTE'],
  'authenticated may call it');
select is((select s.visibility::text || ':' || s.editable || ':' || s.phase || ':' || s.setting_group
  from public.app_settings as s where s.key = 'urgence.numbers'), 'member:true:X5:urgence', 'the setting row');
select is((select jsonb_path_query_array(s.value, '$[*].number') from public.app_settings as s where s.key = 'urgence.numbers'),
  '["112", "140", "125"]'::jsonb, '112, 140, 125, in that order');
select is((select count(*)::int from public.app_settings as s, jsonb_array_elements(s.value) as e
  where s.key = 'urgence.numbers' and e ->> 'source_url' like 'https://%' and e ->> 'checked_on' = '2026-09-26'),
  3, 'each number carries its source and the date it was checked (research 09 §7.1)');

-- 2. Off by default.
select is(pg_temp.run_as('U-ACC', pg_temp.call()), 'PT400:invalid_input', 'refused while features.urgence is off');
select is(pg_temp.run_as('U-REQ', pg_temp.call()), 'PT404:not_found', 'a non-participant learns nothing, flag off');
update public.app_settings set value = 'true' where key = 'features.urgence';

-- 3. The passenger's card: the driver's name, the two ends, the times, the seat; no other rider, point or plate.
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.card('U-ACC')) as k),
  array['area_label', 'booking_status', 'campus_short_name', 'departure_at', 'direction', 'driver_name', 'dropoff_label',
    'latest_arrival_at', 'numbers', 'pickup_at', 'pickup_label', 'ref', 'relation'],
  'exactly these fields for a passenger');
select is(pg_temp.card('U-ACC') ->> 'relation', 'passenger', 'relation');
select is(pg_temp.card('U-ACC') ->> 'driver_name',
  (select p.first_name || ' ' || p.last_name from public.profiles as p where p.id = pg_temp.uid('U-DRV')),
  'the driver''s full name');
select is(pg_temp.card('U-ACC') ->> 'ref', 'A280', 'a short trip ref');
select is(pg_temp.card('U-ACC') ->> 'booking_status', 'confirmed', 'the seat''s status');
select is(pg_temp.card('U-ACC') -> 'numbers',
  (select s.value from public.app_settings as s where s.key = 'urgence.numbers'), 'the numbers ride along');

-- 4. The driver's card lists the live seats' full names (S0-34) and has no booking fields.
select is((select array_agg(k order by k) from jsonb_object_keys(pg_temp.card('U-DRV')) as k),
  array['area_label', 'campus_short_name', 'departure_at', 'direction', 'latest_arrival_at', 'numbers',
    'passenger_names', 'ref', 'relation'],
  'exactly these fields for a driver');
select is(pg_temp.card('U-DRV') -> 'passenger_names',
  (select jsonb_build_array(p.first_name || ' ' || p.last_name) from public.profiles as p where p.id = pg_temp.uid('U-ACC')),
  'the passengers'' full names');

-- 5. Who is refused.
select is(pg_temp.run_as('U-REQ', pg_temp.call()), 'PT404:not_found', 'a requester is not a participant');
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
select is(pg_temp.run_as('U-ACC', pg_temp.call()), 'PT404:not_found', 'a block hides it, as get_trip does');
select is(pg_temp.card('U-DRV') -> 'passenger_names', '[]'::jsonb, 'and leaves the rider out of the driver''s list');
delete from public.blocks where blocker_id = pg_temp.uid('U-ACC');
update public.bookings set status = 'cancelled_by_passenger', cancelled_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', pg_temp.call()), 'PT404:not_found', 'a cancelled seat');
select is(pg_temp.card('U-DRV') -> 'passenger_names', '[]'::jsonb, 'and its rider is not listed');
update public.bookings set status = 'boarded', cancelled_at = null, boarded_at = now() where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'in_progress' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.card('U-ACC') ->> 'booking_status', 'boarded', 'during the ride');
update public.trips set status = 'completed', completed_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', pg_temp.call()), 'PT409:invalid_state', 'an ended trip: the driver');
select is(pg_temp.run_as('U-ACC', pg_temp.call()), 'PT409:invalid_state', 'an ended trip: the passenger');

-- A from-campus trip: everyone boards at the campus, and the seat's stored label is where the rider gets out.
update public.trips set status = 'boarding', direction = 'from_campus', latest_arrival_at = null
where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.card('U-ACC') ->> 'pickup_label', pg_temp.card('U-ACC') ->> 'campus_short_name',
  'from campus: picked up at the campus');
select is(pg_temp.card('U-ACC') ->> 'dropoff_label',
  (select b.pickup_label from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'),
  'and the seat''s label is the drop-off');
select is(pg_temp.card('U-ACC') ->> 'latest_arrival_at', null, 'no promised arrival from campus');
select is(pg_temp.card('U-DRV') ->> 'relation', 'driver', 'the driver''s card while boarding');
-- A hidden member is not named.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day' where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.card('U-ACC') ->> 'driver_name', null, 'a suspended driver is not named');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day' where user_id = pg_temp.uid('U-ACC');
select is(pg_temp.card('U-DRV') -> 'passenger_names', '[]'::jsonb, 'a suspended rider is not listed');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-ACC');
update public.bookings set status = 'no_show' where id = 'a3300000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-ACC', pg_temp.call()), 'PT404:not_found', 'a no-show seat');
update public.bookings set status = 'boarded' where id = 'a3300000-0000-4000-8000-000000000001';
update public.trips set status = 'lapsed' where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', pg_temp.call()), 'PT409:invalid_state', 'a lapsed trip');
update public.trips set status = 'cancelled', cancelled_at = now() where id = 'a2800000-0000-4000-8000-000000000001';
select is(pg_temp.run_as('U-DRV', pg_temp.call()), 'PT409:invalid_state', 'a cancelled trip');

-- 6. The setting's rules hold on every write path (a trigger, so admin_update_settings meets them too).
set local session_replication_role = origin;
create function pg_temp.set_numbers(p_value jsonb) returns text
language plpgsql as $$
declare
  v_detail text;
begin
  update public.app_settings set value = p_value where key = 'urgence.numbers';
  return 'ok';
exception when others then
  get stacked diagnostics v_detail = pg_exception_detail;
  return coalesce(v_detail::jsonb ->> 'rule', v_detail);
end;
$$;
create function pg_temp.row_of(p_over jsonb default '{}') returns jsonb
language sql immutable as $$
  select jsonb_build_object('number', '112', 'label', 'Police', 'service', 'Internal Security Forces',
    'source_url', 'https://example.test/', 'checked_on', '2026-09-26') || p_over
$$;
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of())), 'ok', 'a valid list is accepted');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"number": "140"}'), pg_temp.row_of())),
  'required_112', '112 must stay first');
select is(pg_temp.set_numbers('[]'), 'required_112', '112 cannot be removed');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of() - 'source_url')), 'shape', 'every row needs a source');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"source_url": "http://example.test/"}'))),
  'https', 'an https source');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"checked_on": "2026-02-30"}'))),
  'date', 'a real date');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of(), pg_temp.row_of('{"number": "1a2"}'))),
  'number', 'digits only');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of(), pg_temp.row_of())), 'duplicate', 'no number twice');

select is(pg_temp.set_numbers('[1]'), 'shape', 'a row that is not an object');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"label": "    "}'))), 'text', 'no blank label');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"service": "Police\nforce"}'))), 'text', 'one line');
select is(pg_temp.set_numbers(jsonb_build_array(pg_temp.row_of('{"checked_on": "2099-01-01"}'))), 'date',
  'a check that has happened');
select throws_ok($q$delete from public.app_settings where key = 'urgence.numbers'$q$, 'PT403', 'forbidden',
  'the row cannot be deleted');
select throws_ok($q$update public.app_settings set key = 'urgence.other' where key = 'urgence.numbers'$q$, 'PT403',
  'forbidden', 'nor renamed');

select * from finish();
rollback;
