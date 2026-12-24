-- B43 part 1c, design 03 §1.8 level 4: a deletion takes the user locks of the member and of every passenger of a trip it cancels
-- in one ascending pass, before it cancels anything. Taken as the member's own lock first and each passenger's later (as the
-- first version did), it deadlocks with a driver's interrupt_trip, which locks its passengers in ascending order, when a
-- passenger of the member's trip has a lower id than the member and also sits on a trip in progress with the member.
-- The test logs each 'user' lock key (private.lock_key is replaced inside this rolled-back transaction by a copy that
-- writes the id to a temp table) and asserts that the first acquisition of each id comes in ascending id order.
-- Its first lock, on the member's trip_series rows, is FOR NO KEY UPDATE and not FOR UPDATE: a driver's cancel of a weekly trip holds
-- the trip row and needs only KEY SHARE on its series, so a FOR UPDATE on the series (taken first, trips second) deadlocks with it
-- (found by the ban-sessions review). pgrowlocks, created and rolled back here, reads the series row's lock mode at the moment
-- of the first user lock, after the series lock and before anything updates the series.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;

-- The member is U-INV (id ...04), the driver of T1 for this test; U-ACC (...02) has the seat on T1: a passenger with a LOWER id.
update public.trips set driver_id = (select p.user_id from tests.personas as p where p.code = 'U-INV')
where id = 'a2800000-0000-4000-8000-000000000001';
update public.bookings set driver_id = (select p.user_id from tests.personas as p where p.code = 'U-INV')
where trip_id = 'a2800000-0000-4000-8000-000000000001';
create extension pgrowlocks with schema extensions;
update public.trip_series set driver_id = (select p.user_id from tests.personas as p where p.code = 'U-INV')
where driver_id = (select p.user_id from tests.personas as p where p.code = 'U-DRV');
create temp table series_modes (modes text[] not null);
grant all on series_modes to public;
create temp table lock_log (seq bigserial primary key, id uuid not null);
grant all on lock_log to public;
grant usage on sequence lock_log_seq_seq to public;
create or replace function private.lock_key(p_kind text, p_id uuid) returns bigint
language plpgsql volatile set search_path = ''
as $$
begin
  if p_kind is null or p_id is null then
    raise exception using errcode = 'XX000', message = 'lock_key_null';
  end if;
  if p_kind = 'user' then
    if not exists (select 1 from pg_temp.lock_log) then
      insert into pg_temp.series_modes select r.modes from extensions.pgrowlocks('public.trip_series') as r;
    end if;
    insert into pg_temp.lock_log (id) values (p_id);
  end if;
  return ('x' || left(md5(p_kind || ':' || p_id::text), 16))::bit(64)::bigint;
end;
$$;

select is((select count(*) from public.bookings as b where b.trip_id = 'a2800000-0000-4000-8000-000000000001'
    and b.status in ('confirmed', 'boarded')), 1::bigint, 'the member''s trip carries one passenger');
select cmp_ok((select p.user_id from tests.personas as p where p.code = 'U-ACC'),
  '<', (select p.user_id from tests.personas as p where p.code = 'U-INV'), 'with an id lower than the member''s');
select is(private.deletion_effects((select p.user_id from tests.personas as p where p.code = 'U-INV'), now()) ->> 'trips_cancelled',
  '1', 'a deletion cancels that trip');
select is((select array_agg(f.id order by f.first_seq) from (select l.id, min(l.seq) as first_seq from lock_log as l group by l.id) as f),
  (select array_agg(p.user_id order by p.user_id) from tests.personas as p where p.code in ('U-ACC', 'U-INV')),
  'and takes the user locks of the member and the passenger in ascending id order');
select ok(exists (select 1 from series_modes as m where m.modes && array['For No Key Update', 'No Key Update']),
  'the deletion holds the member''s series row FOR NO KEY UPDATE when the user locks start');
select is((select count(*) from series_modes as m where m.modes @> array['For Update']), 0::bigint,
  'and not FOR UPDATE, which would deadlock with a driver''s cancel of a weekly trip (it needs KEY SHARE on the series)');

select * from finish();
rollback;
