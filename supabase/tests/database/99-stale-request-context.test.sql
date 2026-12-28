-- Issue #220 (B31): a pending request or invite past expires_at is gone before job_trip_tick closes the row, so
-- it must no longer link the two members (private.in_ride_context branch (1), private.rls_trip_requester; the
-- reads and writes already treat it as gone, #202). Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(10);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$
  select p.user_id from tests.personas as p where p.code = p_code
$$;

-- One read as a persona, its single value as text (or the SQLSTATE when refused); rolled back.
create function pg_temp.read_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v text;
  v_state text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql into v;
    raise exception using errcode = 'P0099', message = coalesce(v, '<null>');
  exception
    when sqlstate 'P0099' then
      get stacked diagnostics v = message_text;
    when others then
      get stacked diagnostics v_state = returned_sqlstate;
      v := v_state;
  end;
  return v;
end;
$$;

-- U-UNR, linked to U-DRV by nothing else, asks for a seat on T2.
insert into public.ride_requests (id, kind, trip_id, passenger_id, driver_id, pickup_point, pickup_label, status, expires_at)
values ('a3100000-0000-4000-8000-000000000220', 'request', 'a2800000-0000-4000-8000-000000000002', pg_temp.uid('U-UNR'),
  pg_temp.uid('U-DRV'), 'SRID=4326;POINT(35.6176 33.9708)', 'Jounieh highway exit', 'pending', now() + interval '1 second');

create function pg_temp.links() returns text
language sql volatile as $$
  select row(
    private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-UNR')),
    private.in_ride_context(pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV')),
    pg_temp.read_as('U-UNR', 'select private.rls_trip_requester(''a2800000-0000-4000-8000-000000000002'')::text'),
    pg_temp.read_as('U-UNR', format('select first_name is not null from public.profiles where id = %L', pg_temp.uid('U-DRV'))),
    pg_temp.read_as('U-DRV', format('select first_name is not null from public.profiles where id = %L', pg_temp.uid('U-UNR')))
  )::text
$$;

select is(pg_temp.links(), '(t,t,true,true,true)', 'a pending request still in time links the two, both ways');

-- expires_at = now() is already gone: the reads ask for expires_at > now().
update public.ride_requests set expires_at = now() where id = 'a3100000-0000-4000-8000-000000000220';
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-UNR')), 'at its expiry: no context for the driver');
select ok(not private.in_ride_context(pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV')), 'at its expiry: no context for the passenger');

update public.ride_requests set expires_at = now() - interval '20 seconds' where id = 'a3100000-0000-4000-8000-000000000220';
select is((select status::text from public.ride_requests where id = 'a3100000-0000-4000-8000-000000000220'), 'pending',
  'the row is still pending: no tick has closed it');
select ok(not private.in_ride_context(pg_temp.uid('U-DRV'), pg_temp.uid('U-UNR')), 'expired: no context for the driver');
select ok(not private.in_ride_context(pg_temp.uid('U-UNR'), pg_temp.uid('U-DRV')), 'expired: no context for the passenger');
select is(pg_temp.read_as('U-UNR', 'select private.rls_trip_requester(''a2800000-0000-4000-8000-000000000002'')::text'),
  'false', 'expired: the passenger is no longer a requester of the trip');
select is(pg_temp.read_as('U-UNR', 'select private.rls_trip_linked(''a2800000-0000-4000-8000-000000000002'')::text'),
  'false', 'expired: nor linked to it');
select is(pg_temp.read_as('U-UNR', format('select count(*) from public.profiles where id = %L', pg_temp.uid('U-DRV'))),
  '0', 'expired: the passenger cannot read the driver''s name');
select is(pg_temp.read_as('U-DRV', format('select count(*) from public.profiles where id = %L', pg_temp.uid('U-UNR'))),
  '0', 'expired: the driver cannot read the passenger''s name');

select * from finish();
rollback;
