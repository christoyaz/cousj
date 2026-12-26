-- B43 (PT-PRIV-02, 26 Dec 2026): a rider's pickup is a vertex of the driver's saved route. A trip that is over keeps
-- no route once somebody who held a seat on it is deleted (notice v3: the exact points of your own trips and ride
-- requests are removed). A trip still ahead keeps its line for the recompute sweep to draw again, so it keeps its line here.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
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

-- T1 is over and U-ACC rode it. T2 (U-DRV's) is over too at first, without U-ACC, then ahead again: it holds a seat
-- U-BLK no longer has.
select pg_temp.flip($q$ update public.trips set status = 'completed', started_at = now(), arrived_at = now(), completed_at = now()
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'completed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed' $q$);
select pg_temp.flip($q$ update public.trips set status = 'completed', started_at = now(), arrived_at = now(), completed_at = now()
  where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() $q$);
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id in (select user_id from tests.personas where code in ('U-ACC', 'U-BLK')) $q$);

select isnt((select route_line from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'the finished trip has its route before the deletion');
select is(svc.delete_account(pg_temp.uid('U-ACC'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-ACC')::text,
  'the rider is deleted');
select is((select route_line from public.trips where id = 'a2800000-0000-4000-8000-000000000001'), null,
  'the finished trip they rode keeps no route');
select isnt((select route_line from public.trips where id = 'a2800000-0000-4000-8000-000000000002'), null,
  'a finished trip they held no seat on keeps its route');
select pg_temp.flip($q$ update public.trips set status = 'scheduled', started_at = null, arrived_at = null, completed_at = null
  where id = 'a2800000-0000-4000-8000-000000000002' $q$);
select is(svc.delete_account(pg_temp.uid('U-BLK'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-BLK')::text,
  'a rider of a trip still ahead is deleted');
select isnt((select route_line from public.trips where id = 'a2800000-0000-4000-8000-000000000002'), null,
  'and that trip keeps its line, for the sweep to draw again');

select * from finish();
rollback;
