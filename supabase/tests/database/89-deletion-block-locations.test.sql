-- B43 part 5b, security review of 24 Dec: a block hides a member's exact locations (a trip's home pin, a request's pickup) from the
-- member they blocked. When the blocker is deleted the block row cascades and the other id on those rows becomes null, which the
-- readers count as "no block": the blocked member read the pin and the pickup again. The deletion now takes the deleted member's own
-- exact locations off the rows that stay: the pin and the stops they own on their trips, and their ride requests altogether.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- How many rows of T1 the persona reads with an exact pin, and how many rows of the request R1 with its pickup point.
create function pg_temp.pins(p_code text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  perform tests.authenticate_as(p_code);
  select count(*) into v from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001' and t.home_pin is not null;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.stop_points(p_code text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  perform tests.authenticate_as(p_code);
  select count(*) into v from public.trip_stops as s where s.trip_id = 'a2800000-0000-4000-8000-000000000001' and s.kind = 'origin'
    and s.point is not null;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
-- The route the trip page draws for the persona (its first vertex is the driver's pin).
create function pg_temp.route(p_code text) returns text language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_code);
  select public.get_trip('a2800000-0000-4000-8000-000000000001') ->> 'route' into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.requests(p_code text) returns bigint language plpgsql as $$
declare
  v bigint;
begin
  perform tests.authenticate_as(p_code);
  select count(*) into v from public.ride_requests as r where r.id = 'a3100000-0000-4000-8000-000000000001' and r.pickup_point is not null;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.block(p_blocker text, p_target uuid) returns void language plpgsql as $$
begin
  perform tests.authenticate_as(p_blocker);
  perform public.block_user(p_target, gen_random_uuid());
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;

-- A request: U-REQ asked U-DRV's trip T1 (R1, pending, with a pickup point). U-REQ blocks U-DRV, then is deleted.
select is(pg_temp.requests('U-DRV'), 1::bigint, 'before any block the driver reads the request with its pickup point');
select pg_temp.block('U-REQ', pg_temp.uid('U-DRV'));
select is(pg_temp.requests('U-DRV'), 0::bigint, 'the block hides it from the driver');
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-REQ') $q$);
select is(svc.delete_account(pg_temp.uid('U-REQ'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-REQ')::text, 'the requester is deleted');
select is(pg_temp.requests('U-DRV'), 0::bigint, 'and the driver still does not read their pickup point');

-- A trip: T1 is over (U-ACC rode it, B1 completed). U-DRV blocks U-ACC, then is deleted (their report is closed here).
select pg_temp.flip($q$ update public.trips set status = 'completed', started_at = now(), arrived_at = now(), completed_at = now()
  where id = 'a2800000-0000-4000-8000-000000000001' $q$);
select pg_temp.flip($q$ update public.bookings set status = 'completed' where trip_id = 'a2800000-0000-4000-8000-000000000001' and status = 'confirmed' $q$);
select is(pg_temp.pins('U-ACC'), 1::bigint, 'before any block the passenger who rode T1 reads its home pin');
select isnt(pg_temp.route('U-ACC'), null, 'and the route drawn from it');
select pg_temp.block('U-DRV', pg_temp.uid('U-ACC'));
select is(pg_temp.pins('U-ACC'), 0::bigint, 'the block hides it');
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-DRV') $q$);
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where target_user_id = (select user_id from tests.personas where code = 'U-DRV') $q$);
select is(svc.delete_account(pg_temp.uid('U-DRV'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-DRV')::text, 'the driver is deleted');
select is(pg_temp.pins('U-ACC') + pg_temp.stop_points('U-ACC'), 0::bigint, 'and the passenger reads no pin and no origin point');
select is(pg_temp.route('U-ACC'), null, 'nor the route drawn from the pin');

select * from finish();
rollback;
