-- B76 (05 M29 and M32; 02 §7.1; 03 §3.14): a pending seat request shows the other member's counts and grouped
-- average behind features.ratings; a closed one shows the name alone. Fictitious people; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(9);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.read_as(p_code text, p_sql text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  execute p_sql into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
-- U-REQ's pending request on U-DRV's trip, as U-DRV reads it, alone and in the box.
create function pg_temp.one() returns jsonb
language sql as $$
  select pg_temp.read_as('U-DRV', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')')
    -> 'other_member'
$$;
-- The same request as U-REQ, its passenger, reads it: the other member is the driver.
create function pg_temp.mine() returns jsonb
language sql as $$
  select pg_temp.read_as('U-REQ', 'select public.get_ride_request(''a3100000-0000-4000-8000-000000000001'')')
    -> 'other_member'
$$;
create function pg_temp.sent() returns jsonb
language sql as $$
  select r.x -> 'other_member' from jsonb_array_elements(
    pg_temp.read_as('U-REQ', 'select public.list_ride_requests(''sent'')')) as r (x)
  where r.x ->> 'id' = 'a3100000-0000-4000-8000-000000000001'
$$;
create function pg_temp.row_in(p_box text) returns jsonb
language sql as $$
  select r.x -> 'other_member' from jsonb_array_elements(
    pg_temp.read_as('U-DRV', format('select public.list_ride_requests(%L)', p_box))) as r (x)
  where r.x ->> 'id' = 'a3100000-0000-4000-8000-000000000001'
$$;

delete from public.reliability_events where user_id = pg_temp.uid('U-REQ');
update public.profile_private set public_rating_avg = 4.00, public_rating_count = 3 where user_id = pg_temp.uid('U-REQ');
update public.profile_private set public_rating_avg = 2.00, public_rating_count = 6 where user_id = pg_temp.uid('U-DRV');

select ok(not pg_temp.one() ? 'rating' and not pg_temp.row_in('to_answer') ? 'reliability',
  'flag off: a request says nothing of them');
update public.app_settings set value = 'true' where key = 'features.ratings';
select is(pg_temp.one() -> 'rating', '{"average": 4.00, "count": 3}'::jsonb, 'a pending request: the average');
select is(pg_temp.one() -> 'reliability', '{"late_cancellations": 0, "no_shows": 0, "late_arrivals": 0}'::jsonb,
  'a pending request: the counts');
select is(pg_temp.row_in('to_answer') -> 'rating', '{"average": 4.00, "count": 3}'::jsonb, 'the box row too');
select is(pg_temp.mine() -> 'rating', '{"average": 2.00, "count": 6}'::jsonb,
  'the passenger is shown the driver''s average, not their own');
select is(pg_temp.sent() -> 'rating', '{"average": 2.00, "count": 6}'::jsonb, 'the sent box too');
update public.profile_private set account_status = 'banned' where user_id = pg_temp.uid('U-REQ');
select ok(pg_temp.one() is null or pg_temp.one() = 'null'::jsonb, 'a banned member stays null, with no ratings');
update public.profile_private set account_status = 'active' where user_id = pg_temp.uid('U-REQ');
update public.ride_requests set status = 'declined', decided_at = now(), closed_reason = null
where id = 'a3100000-0000-4000-8000-000000000001';
select ok(pg_temp.one() ? 'first_name' and not pg_temp.one() ? 'rating', 'a closed request: the name alone');
select ok(pg_temp.row_in('history') ? 'first_name' and not pg_temp.row_in('history') ? 'reliability',
  'history: the name alone');

select * from finish();
rollback;
