-- B43 part 7c (design 02 §10.1; 08 §20.7, T-RET-01): private.job_pseudonymise_history takes the member ids off a
-- trip, its bookings and requests 12 months after the trip ended, and deletes its stops and change history. An open
-- report or contest, or a booking not finished, keeps the whole trip. On the fixtures' T1. Fictitious people only.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
-- What still names a member or a place on T1: driver, booking ids, request ids, stops, changes.
create function pg_temp.kept() returns text
language sql volatile as $$
  select concat_ws(' ',
    (select count(t.driver_id) from public.trips as t where t.id = pg_temp.t1()),
    (select count(b.passenger_id) + count(b.driver_id) from public.bookings as b where b.trip_id = pg_temp.t1()),
    (select count(r.passenger_id) + count(r.driver_id) from public.ride_requests as r where r.trip_id = pg_temp.t1()),
    (select count(*) from public.trip_stops as s where s.trip_id = pg_temp.t1()),
    (select count(*) from public.trip_changes as c where c.trip_id = pg_temp.t1()))
$$;

-- T1 as it looks a year later: completed, its seats finished, no contest or report left open.
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
alter table public.reports disable trigger user;
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now() where id = pg_temp.t1();
update public.ride_requests set status = 'expired' where trip_id = pg_temp.t1() and status = 'pending';
update public.disputes set status = 'withdrawn' where trip_id = pg_temp.t1() and status = 'open';
update public.reports set status = 'dismissed', closed_at = now() where status in ('open', 'in_review', 'escalated');
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops)
select t.id, 99, t.driver_id, 'member', '{"seats": 1}', '[]' from public.trips as t where t.id = pg_temp.t1();
create temp table before_ as select pg_temp.kept() as kept,
  (select count(*) from public.trips where driver_id is not null) as named,
  now() + interval '12 months' as due;

select ok((select kept from before_) !~ '(^| )0( |$)', 'T1 starts with every kind of row');
select is(private.job_pseudonymise_history((select due from before_) - interval '1 day'), 0, 'not before 12 months');

savepoint due;
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 1, 'then T1 is due');
select is(pg_temp.kept(), '0 0 0 0 0', 'no member id, stop or change is left');
select is((select count(*) from public.trips where driver_id is not null), (select named - 1 from before_),
  'other trips keep their driver');
select is((select t.status::text from public.trips as t where t.id = pg_temp.t1()), 'completed', 'the trip stays');
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'a second run is empty');
select throws_ok($$ delete from public.trip_changes $$, 'PT403', 'forbidden', 'the history guard is back on');
rollback to savepoint due;

savepoint h1;
update public.disputes set status = 'open' where trip_id = pg_temp.t1();
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'an open contest holds');
rollback to savepoint h1;
savepoint h2;
update public.reports set status = 'open', closed_at = null, trip_id = pg_temp.t1()
where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'a report on the trip');
rollback to savepoint h2;
savepoint h3;
update public.reports set status = 'escalated', closed_at = null, trip_id = null,
  booking_id = (select b.id from public.bookings as b where b.trip_id = pg_temp.t1() limit 1)
where id = 'a3900000-0000-4000-8000-000000000001';
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'a report on a seat');
rollback to savepoint h3;
savepoint h4;
update public.bookings set status = 'confirmed', completed_at = null where trip_id = pg_temp.t1() and status = 'completed';
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'an unfinished seat');
rollback to savepoint h4;
savepoint h5;
update public.trips set status = 'arrived' where id = pg_temp.t1();
select is(private.job_pseudonymise_history((select due from before_) + interval '1 day'), 0, 'an unfinished trip');
rollback to savepoint h5;

savepoint nightly;
select private.job_privacy_retention((select due from before_) + interval '1 day');
select is(pg_temp.kept(), '0 0 0 0 0', 'privacy-retention runs the step');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');
rollback to savepoint nightly;
create function tests.refuse_delete() returns trigger language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = 'planted';
end;
$$;
create trigger refuse_delete before delete on public.trip_stops for each row execute function tests.refuse_delete();
select private.job_privacy_retention((select due from before_) + interval '1 day');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  'retention_history: P0001', 'a failure names the step');
select is(pg_temp.kept(), (select kept from before_), 'and changes nothing');

select * from finish();
rollback;
