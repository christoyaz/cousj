-- B37 part 8h (design 03 §3.6 SB-2, SB-4, §3.17, §1.8): a member's own standing weekly seats follow the member's sanction. A ban
-- ends them (SB-4), a suspension pauses them (SB-2; the way back is the renewal's, part 8e); a seat already ended is left as it
-- is, another passenger's seat on the same series is not touched, and a driver's ban still ends the seats of their series. The
-- seat's reason is the neutral ended_by_passenger (the driver reads it, and it must not say why). The series of the member's live
-- seats are locked FOR NO KEY UPDATE before the trips (03 §1.8 level 2). Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(11);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;
-- The seats of S1 by weekday: status and, for an ended one, its reason.
create function pg_temp.seats() returns text
language sql stable as $$
  select string_agg(sb.status::text || coalesce(':' || sb.ended_reason, ''), ',' order by sb.weekday)
  from public.series_bookings as sb where sb.series_id = 'a2900000-0000-4000-8000-000000000001'
$$;

-- SB1 is U-ACC's Monday on S1 (the fixtures); U-REQ takes Tuesday on the same series.
insert into public.series_bookings (series_id, passenger_id, driver_id, weekday, pickup_label, pickup_offset_s)
values ('a2900000-0000-4000-8000-000000000001', pg_temp.uid('U-REQ'), pg_temp.uid('U-DRV'), 2, 'Dbayeh', 120);
select is(pg_temp.seats(), 'active,active', 'set-up: two live standing seats on S1');

savepoint ban;
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_passenger,active',
  'a ban ends the passenger''s own seat with the neutral reason, and not another passenger''s');
select ok((select sb.ended_at is not null from public.series_bookings as sb where sb.id = 'a3700000-0000-4000-8000-000000000001'),
  'and stamps its end');
select is((select jsonb_build_object('driver', count(*) filter (where n.user_id = pg_temp.uid('U-DRV')),
    'passenger', count(*) filter (where n.user_id = pg_temp.uid('U-ACC')))
  from public.notifications as n where n.type = 'series_booking.ended'
    and n.ctx ->> 'series_booking_id' = 'a3700000-0000-4000-8000-000000000001'),
  '{"driver": 1, "passenger": 0}'::jsonb, 'the driver is told once, as for any ended seat, and the banned passenger is not told here');
rollback to savepoint ban;

savepoint suspension;
select private.suspend_effects(pg_temp.uid('U-ACC'), now() + interval '3 days', now());
select is(pg_temp.seats(), 'active,active', 'a suspension changes no seat of the passenger (a paused seat would show the driver why)');
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_passenger,active', 'a ban after the suspension ends the seat');
rollback to savepoint suspension;

savepoint ended_already;
select private.end_standing_seat('a3700000-0000-4000-8000-000000000001', 'ended_by_driver', now() - interval '1 day', false);
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select is(pg_temp.seats(), 'ended:ended_by_driver,active', 'a seat that already ended keeps its first ending');
rollback to savepoint ended_already;

savepoint driver_ban;
select private.suspend_effects(pg_temp.uid('U-DRV'), 'infinity', now());
select is(pg_temp.seats(), 'ended:series_ended,ended:series_ended', 'a driver''s ban still ends the seats of their series');
rollback to savepoint driver_ban;

-- 03 §1.8 level 2: the passenger's series is held FOR NO KEY UPDATE after the call (a copy of S1 that this transaction never updated,
-- so that only the sanction can have locked it).
savepoint lock_mode;
create extension pgrowlocks with schema extensions;
insert into public.trip_series select (jsonb_populate_record(null::public.trip_series,
  to_jsonb(s) || '{"id": "a2900000-0000-4000-8000-0000000000f3"}'::jsonb)).* from public.trip_series as s
  where s.id = 'a2900000-0000-4000-8000-000000000001';
update public.series_bookings set series_id = 'a2900000-0000-4000-8000-0000000000f3' where id = 'a3700000-0000-4000-8000-000000000001';
select private.suspend_effects(pg_temp.uid('U-ACC'), 'infinity', now());
select ok((select l.modes @> array['For No Key Update'] and not l.modes && array['For Update']
    from extensions.pgrowlocks('public.trip_series') as l join public.trip_series as s on s.ctid = l.locked_row
    where s.id = 'a2900000-0000-4000-8000-0000000000f3'),
  'the passenger''s series is held FOR NO KEY UPDATE, not FOR UPDATE, after a ban');
rollback to savepoint lock_mode;

select ok(position('or s.id in (select sb.series_id from public.series_bookings' in p.prosrc) between 1
    and position('private.sanction_trips(p_uid, p_until)' in p.prosrc) - 1,
  'the series of the passenger''s seats are locked before the trips of the sanction')
from pg_proc as p where p.oid = 'private.suspend_effects(uuid, timestamptz, timestamptz)'::regprocedure;
select is(has_function_privilege('authenticated', 'private.suspend_effects(uuid, timestamptz, timestamptz)', 'execute'), false,
  'no member can call the sanction''s effects');

select * from finish();
rollback;
