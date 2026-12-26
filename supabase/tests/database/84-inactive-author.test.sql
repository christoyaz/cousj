-- B47: private.refuse_inactive_author on each table it guards, and for both sides of a ride request. A BEFORE
-- INSERT trigger runs before the NOT NULL checks, so one column is enough: the author's own insert is refused by the
-- trigger, and any other insert gets past it and fails on the missing columns (23502). The races of a ride request, a
-- pin and a one-off publish are in tools/races. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

-- One insert with the given persona's id in the given column, signed in as p_as (null: a job, no auth.uid()).
create function pg_temp.ins(p_as text, p_table text, p_column text, p_author text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  perform set_config('request.jwt.claims', coalesce((select json_build_object('sub', p.user_id)::text
    from tests.personas as p where p.code = p_as), ''), true);
  begin
    execute format('insert into public.%I (%I) select p.user_id from tests.personas as p where p.code = %L',
      p_table, p_column, p_author);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
  end;
  perform set_config('request.jwt.claims', '', true);
  return case when v_state = '23502' then 'past the trigger' else v_message end;
end;
$$;

select is(pg_temp.ins('U-BAN', 'trips', 'driver_id', 'U-BAN'), 'account_inactive', 'a banned driver''s trip');
select is(pg_temp.ins('U-BAN', 'trip_series', 'driver_id', 'U-BAN'), 'account_inactive', 'a banned driver''s series');
select is(pg_temp.ins('U-SUS', 'ride_requests', 'passenger_id', 'U-SUS'), 'account_inactive',
  'a suspended passenger''s request');
select is(pg_temp.ins('U-SUS', 'ride_requests', 'driver_id', 'U-SUS'), 'account_inactive',
  'a suspended driver''s invite');
select is(pg_temp.ins('U-SUS', 'passenger_requests', 'passenger_id', 'U-SUS'), 'account_inactive',
  'a suspended passenger''s pin');
select is(pg_temp.ins('U-SUS', 'vehicles', 'owner_id', 'U-SUS'), 'account_inactive', 'a suspended member''s car');
select is(pg_temp.ins('U-DRV', 'vehicles', 'owner_id', 'U-DRV'), 'past the trigger', 'an active member''s car is not refused');
select is(pg_temp.ins('U-DRV', 'trips', 'driver_id', 'U-DRV'), 'past the trigger', 'an active driver is not refused');
select is(pg_temp.ins(null, 'trips', 'driver_id', 'U-BAN'), 'past the trigger', 'a job is not checked');
select is(pg_temp.ins('U-DRV', 'ride_requests', 'passenger_id', 'U-SUS'), 'past the trigger',
  'a row about another member is left to the call''s own checks');

select * from finish();
rollback;
