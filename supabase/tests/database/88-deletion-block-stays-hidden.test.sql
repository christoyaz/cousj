-- B43 part 5b, attack read of 24 Dec: a block hides the pair's thread from both sides because the block row names the other
-- member. When the member who blocked is deleted the block row cascades and the other id in the thread becomes null; a null
-- other party used to count as "not blocked", so the blocked member saw the thread again. A thread closed because of a block
-- stays hidden when its other member is gone. The seat a block ended (cancelled_by_system, no reason) in My trips is the same. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(8);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.sees_thread(p_code text) returns boolean language plpgsql as $$
declare
  v boolean;
begin
  perform tests.authenticate_as(p_code);
  select exists (select 1 from jsonb_array_elements(public.list_conversations()) as x
    where x ->> 'id' = 'a3500000-0000-4000-8000-000000000001') into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.sees_seat(p_code text) returns boolean language plpgsql as $$
declare
  v boolean;
begin
  perform tests.authenticate_as(p_code);
  select exists (select 1 from jsonb_array_elements(public.list_my_trips(now() - interval '1 day', now() + interval '20 days')) as x
    where x ->> 'trip_id' = 'a2800000-0000-4000-8000-000000000001' and x ->> 'side' = 'riding') into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.flip(p_sql text) returns void language plpgsql as $$
begin
  set local session_replication_role = replica;
  execute p_sql;
  set local session_replication_role = origin;
end;
$$;

-- C1 is the thread of U-DRV (driver) and U-ACC (passenger), both before any block.
select is(pg_temp.sees_thread('U-ACC'), true, 'before any block the passenger sees the thread');
select is(pg_temp.sees_seat('U-ACC'), true, 'and the seat in My trips');

-- U-DRV blocks U-ACC: the thread is closed with reason blocked, and U-ACC no longer sees it.
create function pg_temp.block_as_driver(p_target uuid) returns void language plpgsql as $$
begin
  perform tests.authenticate_as('U-DRV');
  perform public.block_user(p_target, gen_random_uuid());
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;
select pg_temp.block_as_driver(pg_temp.uid('U-ACC'));
select is((select c.closed_reason from public.conversations as c where c.id = 'a3500000-0000-4000-8000-000000000001'), 'blocked',
  'the block closes the thread with reason blocked');
select is(pg_temp.sees_thread('U-ACC'), false, 'the blocked member does not see the thread');
select is(pg_temp.sees_seat('U-ACC'), false, 'nor the seat the block ended');

-- The blocker is deleted on the tenth day (their report is closed here: an open one holds them back).
select pg_temp.flip($q$ update public.profile_private set deletion_requested_at = now() - interval '5 days'
  where user_id = (select user_id from tests.personas where code = 'U-DRV') $q$);
select pg_temp.flip($q$ update public.reports set status = 'dismissed', closed_at = now() where target_user_id = pg_temp.uid('U-DRV') $q$);
select is(svc.delete_account(pg_temp.uid('U-DRV'), now() + interval '11 days') ->> 'user_id', pg_temp.uid('U-DRV')::text,
  'the blocker is deleted');
select is(pg_temp.sees_thread('U-ACC'), false, 'the blocked member still does not see the thread once the blocker is gone');
select is(pg_temp.sees_seat('U-ACC'), false, 'nor the seat');

select * from finish();
rollback;
