-- B32 (design 05 M13, 03 §4.5): the Requests tab holds invites too. A passenger's pending invite is under To answer
-- and the driver's is under Sent, as Home's "1 invite" line, which opens that tab, already counts it. Fictitious
-- rows only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- As a persona: the box's rows as "kind role" for the invite, or null when it is not there.
create function pg_temp.box(p_code text, p_box text) returns text
language plpgsql as $$
declare
  v text;
begin
  perform tests.authenticate_as(p_code);
  select (x ->> 'kind') || ' ' || (x ->> 'role') into v
  from jsonb_array_elements(public.list_ride_requests(p_box)) as x
  where x ->> 'id' = 'a3100000-0000-4000-8000-0000000000e7';
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

-- U-DRV's invite from T1 to the owner of a fixture pin.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id,
  pickup_label, status, expires_at)
select 'a3100000-0000-4000-8000-0000000000e7', 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id,
  'Jal el Dib', 'pending', now() + interval '1 hour'
from public.trips as t, public.passenger_requests as p
where t.id = 'a2800000-0000-4000-8000-000000000001' and p.id = 'a3200000-0000-4000-8000-000000000002';
create temp table who on commit drop as
  select s.code from tests.personas as s join public.passenger_requests as p on p.passenger_id = s.user_id
  where p.id = 'a3200000-0000-4000-8000-000000000002';

select is(pg_temp.box((select code from who), 'to_answer'), 'invite passenger',
  'the invited passenger has it to answer');
select is(pg_temp.box((select code from who), 'sent'), null, 'it is not something they sent');
select is(pg_temp.box('U-DRV', 'sent'), 'invite driver', 'the driver has it under Sent');
select is(pg_temp.box('U-DRV', 'to_answer'), null, 'and nothing to answer');
select is(pg_temp.box('U-ACC', 'to_answer'), null, 'another member does not see it');
select is(pg_temp.box('U-ACC', 'sent'), null, 'in either box');

-- The boxes list it, as Home counts it, and a block or an expiry empties both boxes.
insert into public.blocks (blocker_id, blocked_id)
select p.passenger_id, pg_temp.uid('U-DRV') from public.passenger_requests as p
where p.id = 'a3200000-0000-4000-8000-000000000002';
select is(pg_temp.box((select code from who), 'to_answer'), null, 'a block hides it');
delete from public.blocks where blocked_id = pg_temp.uid('U-DRV');
update public.ride_requests set expires_at = now() - interval '1 minute'
where id = 'a3100000-0000-4000-8000-0000000000e7';
select is(pg_temp.box((select code from who), 'to_answer'), null, 'an expired invite is not to answer');
select is(pg_temp.box('U-DRV', 'sent'), null, 'nor listed as sent');
select * from finish();
rollback;
