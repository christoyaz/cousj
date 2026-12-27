-- B32: a pending invite past expires_at is gone before job_trip_tick closes the row, so it no longer shows the
-- inviting driver the pin's row (private.rls_pin_inviter; the reads already treat it as gone). An accepted invite
-- keeps its view. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- How many rows of R1, U-INV's pin, U-DRV reads; rolled back.
create function pg_temp.seen() returns int
language plpgsql as $$
declare
  v int;
begin
  begin
    perform tests.authenticate_as('U-DRV');
    select count(*) into v from public.passenger_requests where id = 'a3200000-0000-4000-8000-000000000001';
    raise exception using errcode = 'P0099', message = v::text;
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v = message_text;
  end;
  return v;
end;
$$;

-- U-DRV's pending invite to U-INV on T1, from R1.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, scope, passenger_request_id,
  pickup_label, status, expires_at)
select 'a3100000-0000-4000-8000-000000000320', 'invite', t.id, p.passenger_id, t.driver_id, 'occurrence', p.id,
  '—', 'pending', now() + interval '1 second'
from public.trips as t join public.passenger_requests as p on p.id = 'a3200000-0000-4000-8000-000000000001'
where t.id = 'a2800000-0000-4000-8000-000000000001';

select is(pg_temp.seen(), 1, 'a pending invite still in time shows the driver the pin');

update public.ride_requests set expires_at = now() where id = 'a3100000-0000-4000-8000-000000000320';
select is(pg_temp.seen(), 0, 'at its expiry the view ends');

update public.ride_requests set expires_at = now() - interval '20 seconds'
where id = 'a3100000-0000-4000-8000-000000000320';
select is((select status::text from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000320'), 'pending',
  'the row is still pending: no tick has closed it');
select is(pg_temp.seen(), 0, 'expired: the driver no longer reads the pin');

-- Accepted before it expired: the expiry no longer matters.
with b as (
  insert into public.bookings (trip_id, passenger_id, driver_id, status, pickup_label, window_start_at, window_end_at,
    edit_seq_seen)
  select t.id, pg_temp.uid('U-INV'), t.driver_id, 'confirmed', 'Jounieh', t.departure_at, t.window_end_at, 1
  from public.trips as t where t.id = 'a2800000-0000-4000-8000-000000000001'
  returning id)
update public.ride_requests as r set status = 'accepted', decided_at = now(), booking_id = b.id from b
where r.id = 'a3100000-0000-4000-8000-000000000320';
select is(pg_temp.seen(), 1, 'an accepted invite still shows it, whatever its old expiry');

select * from finish();
rollback;
