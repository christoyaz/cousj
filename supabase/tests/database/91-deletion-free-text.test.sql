-- B43, attack test PT-PRIV-02 and the coordinator's brief (24 Dec): a deleted member's own free words and typed place names do not stay on
-- the rows that do (the trips they drove, the seats they booked). The place names (trips.home_label, bookings.pickup_label) are NOT NULL
-- with a non-empty check, so they become one neutral character; the words (trips.notes, trips.cancel_reason_text, and a booking's
-- cancel_reason_text when the member made that cancel: the passenger's on a seat cancelled_by_passenger, the driver's on cancelled_by_driver)
-- become null. The other person's words stay (a driver's reason on a seat the passenger lost). A report's evidence is a copy made when
-- it was filed and is not touched. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(25);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.erase(p_code text) returns text language plpgsql as $$
begin
  perform pg_temp.flip(format($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days' where user_id = %L $q$,
    pg_temp.uid(p_code)));
  return svc.delete_account(pg_temp.uid(p_code), now() + interval '11 days') ->> 'user_id';
end;
$$;

-- The words and place names that are there before: T1 and T2 of U-DRV (T2 cancelled by the driver with a reason), B2 (U-CXL cancelled
-- it, with a reason), B3 (U-DRV cancelled it, with a reason), and a report with its evidence.
select pg_temp.flip($q$ update public.trips set notes = 'Meet at the red door', home_label = 'Rue Fictive 12'
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.trips set status = 'cancelled', cancelled_at = now(), cancelled_by = 'member', cancel_reason_text = 'Car trouble',
  home_label = 'Rue Fictive 14' where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select pg_temp.flip($q$ update public.trip_stops as s set label = t.home_label from public.trips as t
  where s.trip_id = t.id and s.kind = 'origin' and t.id::text like 'a2800000-%' $q$);
select pg_temp.flip($q$ update public.trip_stops as s set label = b.pickup_label from public.bookings as b
  where s.booking_id = b.id and b.id::text like 'a3300000-%' $q$);
select pg_temp.flip($q$ update public.bookings set cancel_reason_text = 'Lecture moved', pickup_label = 'Rue Fictive 3'
  where id = 'a3300000-0000-4000-8000-000000000002' $q$);
select pg_temp.flip($q$ update public.bookings set cancel_reason_text = 'Weather words', pickup_label = 'Rue Fictive 4'
  where id = 'a3300000-0000-4000-8000-000000000003' $q$);
select pg_temp.flip($q$ insert into public.ride_requests (kind, trip_id, passenger_id, driver_id, pickup_label, note, status, closed_reason, expires_at)
  values ('invite', 'a2800000-0000-4000-8000-000000000001', (select user_id from tests.personas where code = 'U-ACC'),
    (select user_id from tests.personas where code = 'U-DRV'), 'Rue Fictive 9', 'Come along, I leave early', 'expired', 'expired', now()),
    ('request', 'a2800000-0000-4000-8000-000000000001', (select user_id from tests.personas where code = 'U-ACC'),
    (select user_id from tests.personas where code = 'U-DRV'), 'Rue Fictive 8', 'Please wait for me', 'expired', 'expired', now()) $q$);
-- T1 is a trip somebody really rode (B1 completed): its place names stay as design 02 keeps them; T2 was cancelled and nobody rode it.
select pg_temp.flip($q$ update public.bookings set status = 'completed', pickup_label = 'Rue Fictive 5'
  where id = 'a3300000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.trip_stops as s set label = b.pickup_label from public.bookings as b
  where s.booking_id = b.id and b.id::text like 'a3300000-%' $q$);
create temp table before_reports as select md5(coalesce(string_agg(r.evidence::text, '|' order by r.id), '')) as h from public.reports as r;
grant select on before_reports to public;

select is((select count(*) from public.trip_stops as s where s.kind = 'origin' and s.owner_id = pg_temp.uid('U-DRV') and s.label <> '—'), 2::bigint,
  'before: the driver owns the origin stops of both trips, and their labels are place names');

select is(pg_temp.erase('U-BLK'), pg_temp.uid('U-BLK')::text, 'a passenger is deleted');
select is((select b.cancel_reason_text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000003'), 'Weather words',
  'the driver''s reason on the seat that passenger lost stays (it is the driver''s words, not theirs)');
select is((select b.pickup_label from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000003'), '—',
  'but the place the passenger typed does not');
select is((select t.notes from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'Meet at the red door',
  'the driver''s trip keeps its notes while the driver is here');

select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where target_user_id = (select user_id from tests.personas where code = 'U-DRV') $q$);
select is(pg_temp.erase('U-DRV'), pg_temp.uid('U-DRV')::text, 'the driver is deleted');
select is((select t.notes from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), null, 'their trip''s notes are gone');
select is((select t.home_label from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'), 'Rue Fictive 12',
  'but the place name of a trip somebody rode stays, as design 02 keeps it');
select is((select t.home_label from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), '—',
  'while the place name of a trip nobody rode is gone');
select is((select t.cancel_reason_text from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), null,
  'the reason they gave for cancelling a trip is gone');
select is((select t.notes from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000002'), null, 'and the notes of the other trip');
select is((select b.cancel_reason_text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000003'), null,
  'the reason they gave a passenger whose seat they cancelled is gone');
select is((select b.cancel_reason_text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000002'), 'Lecture moved',
  'but the reason a living passenger gave for cancelling their own seat stays, though the driver is gone');
select is((select s.label from public.trip_stops as s where s.kind = 'origin' and s.trip_id = 'a2800000-0000-4000-8000-000000000001'), 'Rue Fictive 12',
  'the origin stop of the trip somebody rode keeps its name (the stop copies the trip''s)');
select is((select s.label from public.trip_stops as s where s.kind = 'origin' and s.trip_id = 'a2800000-0000-4000-8000-000000000002'), '—',
  'and the one of the trip nobody rode is gone');

select is(pg_temp.erase('U-CXL'), pg_temp.uid('U-CXL')::text, 'the living passenger is deleted later');
select is((select b.cancel_reason_text from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000002'), null,
  'and then their own reason goes');
select is((select r.note from public.ride_requests as r where r.kind = 'invite' and r.pickup_label = 'Rue Fictive 9'), null,
  'the words of an invite the driver sent are gone');
select is((select r.note from public.ride_requests as r where r.kind = 'request' and r.pickup_label = 'Rue Fictive 8'), 'Please wait for me',
  'but a passenger''s own request note, written by someone still here, stays');
select is(pg_temp.erase('U-ACC'), pg_temp.uid('U-ACC')::text, 'the passenger who rode is deleted');
select is((select b.pickup_label from public.bookings as b where b.id = 'a3300000-0000-4000-8000-000000000001'), 'Rue Fictive 5',
  'and the place they typed for a seat they rode stays, as design 02 keeps it');
select is((select s.label from public.trip_stops as s where s.booking_id = 'a3300000-0000-4000-8000-000000000001'), 'Rue Fictive 5',
  'with the pickup stop of that seat');
select is((select s.label from public.trip_stops as s where s.booking_id = 'a3300000-0000-4000-8000-000000000002'), '—',
  'while the pickup stop of a seat that never completed is gone, though its trip was ridden');
select is((select count(*) from public.trips as t where t.id in ('a2800000-0000-4000-8000-000000000001', 'a2800000-0000-4000-8000-000000000002')),
  2::bigint, 'the trips themselves stay');
select is((select md5(coalesce(string_agg(r.evidence::text, '|' order by r.id), '')) from public.reports as r), (select h from before_reports),
  'a report''s evidence copy is not touched');

select * from finish();
rollback;
