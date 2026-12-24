-- B43: design 03 T-VER-7 (§3.19). The earned "Verified" mark outlives the history it was earned on: after
-- private.job_pseudonymise_history takes the members' ids off the trip, profiles.verified_at is as it was; a completed
-- account deletion removes it with the profile. Still owed with their retention jobs: job_retention_reliability and
-- job_retention_moderation change nothing. On the fixtures' T1. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.t1() returns uuid
language sql immutable as $$ select 'a2800000-0000-4000-8000-000000000001'::uuid $$;
create function pg_temp.marks() returns text
language sql volatile as $$
  select string_agg(coalesce(p.verified_at::text, 'none'), ' ' order by p.id) from public.profiles as p
  where p.id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'))
$$;

-- T1 finished a year ago: both members earned the mark, no seat or request left open, no case naming the trip.
alter table public.profiles disable trigger user;
alter table public.trips disable trigger trips_status;
alter table public.bookings disable trigger bookings_status;
alter table public.reports disable trigger user;
alter table public.disputes disable trigger user;
alter table public.ride_requests disable trigger user;
update public.profiles set verified_at = '2026-01-01T08:00:00Z'
where id in (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
update public.bookings set status = 'completed', completed_at = now()
where trip_id = pg_temp.t1() and status in ('confirmed', 'boarded');
update public.trips set status = 'completed', completed_at = now() where id = pg_temp.t1();
update public.ride_requests set status = 'expired' where trip_id = pg_temp.t1() and status = 'pending';
delete from public.reports
where trip_id = pg_temp.t1() or booking_id in (select id from public.bookings where trip_id = pg_temp.t1());
delete from public.disputes where trip_id = pg_temp.t1();
create temp table before_ as select pg_temp.marks() as marks;

select ok(private.job_pseudonymise_history(now() + interval '12 months 1 day') >= 1, 'T-VER-7: the history job runs on T1');
select is((select count(t.driver_id) + count(b.passenger_id) from public.trips as t
    left join public.bookings as b on b.trip_id = t.id where t.id = pg_temp.t1()), 0::bigint,
  'T-VER-7: nothing on T1 names the driver or a passenger any more');
select is(pg_temp.marks(), (select marks from before_), 'T-VER-7: and both marks are as they were');

-- The completion of a deletion takes the mark away with the profile.
create temp table gone_ as select pg_temp.uid('U-INV') as inv;
update public.profiles set verified_at = now() where id = (select inv from gone_);
select tests.authenticate_as('U-INV');
select public.request_account_deletion();
select set_config('role', 'postgres', true), set_config('request.jwt.claims', '', true);
select lives_ok(format('select svc.delete_account(%L, now() + interval ''11 days'')', (select inv from gone_)),
  'T-VER-7: a verified member''s deletion completes');
select is((select count(*) from public.profiles where id = (select inv from gone_)), 0::bigint,
  'T-VER-7: and no profile is left to carry the mark');
select * from finish();
rollback;
