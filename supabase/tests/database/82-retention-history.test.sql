-- B43 part 7c (design 02 §10.1; 08 §20.7, T-RET-01): private.job_pseudonymise_history takes the member ids off a
-- trip, its bookings and requests 12 months after the trip ended, and deletes its stops and change history. An open
-- report or contest row (open or closed: the staff party guards read the trip's ids, 06 R-11), or a seat or request
-- not finished, keeps the whole trip. On the fixtures' T1. Fictitious people only.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(27);
set local search_path = "$user", public, extensions;

create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
-- What still names a member or a place on T1: driver, booking ids, request ids, stops, changes.
create function pg_temp.kept() returns text
language sql volatile as $$
  select concat_ws(' ',
    (select count(t.driver_id) + count(t.series_id) from public.trips as t where t.id = pg_temp.t1()),
    (select count(b.passenger_id) + count(b.driver_id) from public.bookings as b where b.trip_id = pg_temp.t1()),
    (select count(r.passenger_id) + count(r.driver_id) from public.ride_requests as r where r.trip_id = pg_temp.t1()),
    (select count(*) from public.trip_stops as s where s.trip_id = pg_temp.t1()),
    (select count(*) from public.trip_changes as c where c.trip_id = pg_temp.t1()))
$$;

create function pg_temp.others() returns text
language sql volatile as $$
  select concat_ws(' ',
    (select count(*) from public.bookings where trip_id <> pg_temp.t1() and passenger_id is not null),
    (select count(*) from public.ride_requests where trip_id <> pg_temp.t1() and passenger_id is not null),
    (select count(*) from public.trip_stops where trip_id <> pg_temp.t1()),
    (select count(*) from public.trip_changes where trip_id <> pg_temp.t1()),
    (select count(*) from public.trips where id <> pg_temp.t1() and driver_id is not null))
$$;
create function pg_temp.run(p_after interval default '1 day') returns integer
language plpgsql volatile as $$
begin
  return private.job_pseudonymise_history((select due from before_) + p_after);
end;
$$;
create function pg_temp.call(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    v := 'ok';
  exception when others then
    v := sqlstate;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- T1 as it looks a year later: completed, its seats finished, no contest or report left, an occurrence of a series.
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.ride_requests disable trigger user;
insert into public.trip_series (id, driver_id, campus_id, direction, home_pin, home_label, weekdays,
  local_departure_time, local_latest_arrival_time, seats_total, starts_on, route_line, route_distance_m, route_duration_s)
select 'a2900000-0000-4000-8000-000000000000', t.driver_id, t.campus_id, t.direction, t.home_pin, t.home_label, '{1}',
  '07:30', '07:55', 3, '2026-11-30', t.route_line, t.route_distance_m, t.route_duration_s
from public.trips as t where t.id = pg_temp.t1();
insert into public.trip_series_exceptions (series_id, local_date, kind) values
  ('a2900000-0000-4000-8000-000000000000', (now() at time zone 'Asia/Beirut')::date - 30, 'skip'),
  ('a2900000-0000-4000-8000-000000000000', (now() at time zone 'Asia/Beirut')::date + 30, 'skip');
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now(),
  series_id = 'a2900000-0000-4000-8000-000000000000' where id = pg_temp.t1();
update public.ride_requests set status = 'expired' where trip_id = pg_temp.t1() and status = 'pending';
create temp table report_ as select * from public.reports
where trip_id = pg_temp.t1() or booking_id in (select id from public.bookings where trip_id = pg_temp.t1()) limit 1;
create temp table contest_ as select * from public.disputes where trip_id = pg_temp.t1() limit 1;
delete from public.reports
where trip_id = pg_temp.t1() or booking_id in (select id from public.bookings where trip_id = pg_temp.t1());
delete from public.disputes where trip_id = pg_temp.t1();
insert into public.trip_changes (trip_id, edit_seq, changed_by, actor, fields, shifted_stops)
select t.id, 99, t.driver_id, 'member', '{"seats": 1}', '[]' from public.trips as t where t.id = pg_temp.t1();
create function pg_temp.skips() returns text
language sql volatile as $$
  select string_agg((local_date - (now() at time zone 'Asia/Beirut')::date)::text, ',' order by local_date)
  from public.trip_series_exceptions where series_id = 'a2900000-0000-4000-8000-000000000000'
$$;
create temp table before_ as select pg_temp.kept() as kept, pg_temp.others() as others,
  now() + interval '12 months' as due;

select ok((select kept from before_) !~ '(^| )0( |$)', 'T1 starts with every kind of row');
savepoint early;
select is(pg_temp.run('-1 day'), 0, 'not before 12 months');
rollback to savepoint early;
select is(pg_temp.call('U-UNR', format('select public.get_trip_wrap_up(%L)', pg_temp.t1())), 'PT404',
  'an outsider cannot read the trip day');

savepoint due;
select is(pg_temp.run(), 1, 'then T1 is due');
select is(pg_temp.kept(), '0 0 0 0 0', 'no member id, series link, stop or change is left');
select is(pg_temp.others(), (select others from before_), 'other trips are untouched');
select is((select t.status::text from public.trips as t where t.id = pg_temp.t1()), 'completed', 'the trip stays');
select is(pg_temp.skips(), '30', 'a skip dated over 12 months before the run goes, a coming one stays');
select is(pg_temp.run(), 0, 'a second run is empty');
select throws_ok($$ delete from public.trip_changes $$, 'PT403', 'forbidden', 'the history guard is back on');
select is(pg_temp.call('U-UNR', format('select public.get_trip_wrap_up(%L)', pg_temp.t1())), 'PT404',
  'and an outsider still cannot read it once it names no driver');
rollback to savepoint due;

savepoint h1;
insert into public.disputes select * from contest_;
update public.disputes set status = 'open';
select is(pg_temp.run(), 0, 'an open contest holds');
update public.disputes set status = 'withdrawn';
select is(pg_temp.run(), 0, 'so does a closed one, while its row lasts');
rollback to savepoint h1;
savepoint h2;
insert into public.reports select * from report_;
update public.reports set status = 'dismissed', closed_at = now(), trip_id = pg_temp.t1(), booking_id = null
where id = (select id from report_);
select is(pg_temp.run(), 0, 'a closed report on the trip holds');
rollback to savepoint h2;
savepoint h3;
insert into public.reports select * from report_;
update public.reports set status = 'in_review', closed_at = null, trip_id = null,
  booking_id = (select b.id from public.bookings as b where b.trip_id = pg_temp.t1() limit 1)
where id = (select id from report_);
select is(pg_temp.run(), 0, 'a report on a seat');
rollback to savepoint h3;
savepoint h4;
update public.bookings set status = 'confirmed', completed_at = null where trip_id = pg_temp.t1() and status = 'completed';
select is(pg_temp.run(), 0, 'an unfinished seat');
rollback to savepoint h4;
savepoint h5;
update public.trips set status = 'arrived' where id = pg_temp.t1();
select is(pg_temp.run(), 0, 'an unfinished trip');
rollback to savepoint h5;
savepoint h6;
update public.ride_requests set status = 'pending'
where id = (select id from public.ride_requests where trip_id = pg_temp.t1() and passenger_id is not null limit 1);
select is(pg_temp.run(), 0, 'a request still pending');
rollback to savepoint h6;
savepoint later_end;
update public.trips set completed_at = now() + interval '1 month' where id = pg_temp.t1();
select is(pg_temp.run(), 0, 'the trip end is when it completed, not its planned window');
rollback to savepoint later_end;
savepoint other_ends;
update public.trips set status = 'lapsed', completed_at = null where id = pg_temp.t1();
-- A lapsed trip ends at its window: T1's is tomorrow morning, more than a day ahead just after midnight in Beirut.
select is(pg_temp.run('2 days'), 1, 'a lapsed trip is pseudonymised too');
rollback to savepoint other_ends;
savepoint cancelled;
update public.trips set status = 'cancelled', completed_at = null, cancelled_at = now(),
  cancel_reason_code = 'other' where id = pg_temp.t1();
select is(pg_temp.run(), 1, 'and a cancelled one');
rollback to savepoint cancelled;
savepoint leftovers;
update public.trips set driver_id = null where id = pg_temp.t1();
select is(pg_temp.run(), 1, 'a deleted driver''s trip is still cleared');
rollback to savepoint leftovers;
savepoint young_skip;
select private.job_pseudonymise_history(now() + interval '10 months');
select is(pg_temp.skips(), '-30,30', 'a skip under 12 months old stays');
rollback to savepoint young_skip;

savepoint nightly;
select private.job_privacy_retention((select due from before_) + interval '1 day');
select is(pg_temp.kept(), '0 0 0 0 0', 'privacy-retention runs the step');
select is((select r.error from private.job_runs as r where r.job = 'privacy-retention' order by r.id desc limit 1),
  null::text, 'with no error');
rollback to savepoint nightly;
-- The other steps still run: T1's closed requests are decided lately, so the request step leaves them.
update public.ride_requests set decided_at = (select due from before_)
where trip_id = pg_temp.t1() and status in ('declined', 'withdrawn', 'expired', 'cancelled');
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
