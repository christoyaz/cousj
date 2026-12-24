-- B36, the inbox's trip notices (05 M43; decisions log, Sat 28 Nov 2026, the ctx contract): private.emit fills what an
-- emitter's ctx lacks from the trip it names: campus_id, direction and departure_at on every trip event (03 §3.20), and
-- on trip.edited, trip.route_changed and trip.cancelled the driver's full name (driver_name), with trip.edited's
-- old_departure_at and new_departure_at from that edit's trip_changes row. A key the emitter wrote is kept. When the
-- driver's profile is deleted, their name leaves the other members' notices. Fictitious people only; rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- Emits to U-ACC about T1 (the fixture trip of U-DRV), with p_extra, and returns the stored ctx.
create function pg_temp.told(p_type text, p_key text, p_extra jsonb default '{}') returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform private.emit(p_type, pg_temp.uid('U-ACC'),
    jsonb_build_object('trip_id', 'a2800000-0000-4000-8000-000000000001') || p_extra, p_key);
  select n.ctx into v from public.notifications as n where n.dedupe_key = p_key;
  return v;
end;
$$;

create temp table trip as
  select t.campus_id, t.direction, to_char(t.departure_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as departure
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001';

insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields)
select 'a2800000-0000-4000-8000-000000000001', 7, pg_temp.uid('U-DRV'), 'member',
  '{"departure_at": ["2030-03-04T05:30:00+00:00", "2030-03-04T05:15:00+00:00"]}'::jsonb;

select is(pg_temp.told('trip.cancelled', 'c1', '{"late": true, "reason_text": "Car would not start"}')
    - 'trip_id',
  (select jsonb_build_object('late', true, 'reason_text', 'Car would not start', 'campus_id', campus_id,
    'direction', direction, 'departure_at', departure, 'driver_name', 'Karim Haddad') from trip),
  'trip.cancelled names the driver, the campus, the direction and the departure');
select is(pg_temp.told('trip.route_changed', 'r1') ->> 'driver_name', 'Karim Haddad',
  'trip.route_changed names the driver');
select is(pg_temp.told('trip.edited', 'e1', '{"edit_seq": 7}') - 'trip_id' - 'campus_id' - 'direction' - 'departure_at',
  '{"edit_seq": 7, "driver_name": "Karim Haddad", "old_departure_at": "2030-03-04T05:30:00Z",
    "new_departure_at": "2030-03-04T05:15:00Z"}'::jsonb,
  'trip.edited carries the old and new departure of its edit');
select is(pg_temp.told('trip.edited', 'e2', '{"edit_seq": 8}') ?| array['old_departure_at', 'new_departure_at'],
  false, 'an edit that did not move the departure carries no old or new one');
select is(pg_temp.told('request.accepted', 'a1') ->> 'departure_at', (select departure from trip),
  'another trip event gets the departure for its second line');
select is(pg_temp.told('request.accepted', 'a2') ? 'driver_name', false, 'but not the driver''s name');
select is(pg_temp.told('trip.cancelled', 'c2', '{"driver_name": "Kept Name", "departure_at": "2031-01-01T00:00:00Z"}')
    ->> 'driver_name', 'Kept Name', 'what the emitter wrote is kept');
select is(pg_temp.told('moderation.warned', 'm1') - 'trip_id', '{}'::jsonb, 'an account event is left as written');
select lives_ok($$select private.emit('trip.cancelled', pg_temp.uid('U-ACC'), '{"trip_id": "not-a-uuid"}', 'bad')$$,
  'a ctx whose trip_id is no uuid is stored as written');

-- The real cancellation, end to end.
select tests.authenticate_as('U-DRV');
select public.cancel_trip('a2800000-0000-4000-8000-000000000001', 'occurrence', 'car_problem', 'Car would not start', true);
reset role;
select set_config('request.jwt.claims', '', true);
select is((select n.ctx ->> 'driver_name' from public.notifications as n
    where n.type = 'trip.cancelled' and n.user_id = pg_temp.uid('U-ACC') and n.dedupe_key like 'trip.cancelled:%'),
  'Karim Haddad', 'cancel_trip''s notice names the driver');

-- As at an erasure, after the deletion's effects: no trip of theirs is still to start.
update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'member', cancel_reason_code = 'other',
  late_cancel = false where driver_id = pg_temp.uid('U-DRV') and status <> 'cancelled';
delete from public.profiles where id = pg_temp.uid('U-DRV');
select is((select count(*)::integer from public.notifications as n
    where n.user_id = pg_temp.uid('U-ACC') and n.ctx ? 'driver_name' and n.dedupe_key <> 'c2'), 0,
  'deleting the driver''s profile takes their name out of the others'' notices');

select * from finish();
rollback;
