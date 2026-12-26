-- B75 part 2 (03 §3.14: rating.requested at arrival + ratings.prompt_after_arrival): the ratings-prompt job asks each
-- side of a completed seat once, while the window is open and they have not rated. Fictitious people only; everything
-- rolls back.
begin;
-- pg_cron's own runs write job_runs rows too: none may land while this test reads its own.
lock table private.job_runs in share mode;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(17);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
-- Runs one statement as a persona and keeps its effects: 'ok', or '<SQLSTATE>:<message>:<detail>' with nothing kept.
create function pg_temp.run_as(p_code text, p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code);
    execute p_sql;
    perform pg_catalog.set_config('role', 'postgres', true);
    return 'ok';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v_state || ':' || v_message || coalesce(':' || nullif(v_detail, ''), '');
end;
$$;
create function pg_temp.b(p_n int) returns uuid
language sql immutable as $$ select format('a3300000-0000-4000-8000-0000000000%s', lpad(p_n::text, 2, '0'))::uuid $$;
create function pg_temp.rate_sql(p_n int, p_stars int, p_tags text[] default '{}', p_key uuid default null) returns text
language sql as $$
  select format('select public.submit_rating(%L, %s::smallint, %L::text[], %L)', pg_temp.b(p_n), coalesce(p_stars::text,
    'null'), p_tags, coalesce(p_key, gen_random_uuid()))
$$;
-- B1 (U-ACC with U-DRV) completed p_ago ago.
create function pg_temp.complete(p_n int, p_ago interval) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.bookings set status = 'completed', completed_at = now() - p_ago, cancelled_at = null
  where id = pg_temp.b(p_n);
  set local session_replication_role = origin;
end;
$$;


-- As complete(), but the seat keeps its status.
create function pg_temp.complete_keep(p_n int, p_ago interval) returns void
language plpgsql as $$
begin
  set local session_replication_role = replica;
  update public.bookings set completed_at = now() - p_ago where id = pg_temp.b(p_n);
  set local session_replication_role = origin;
end;
$$;
create function pg_temp.asked() returns text
language sql stable as $$
  select coalesce(string_agg(p.code, ',' order by p.code), '') from public.notifications as n
  join tests.personas as p on p.user_id = n.user_id
  where n.type = 'rating.requested' and n.ctx ->> 'booking_id' = pg_temp.b(1)::text
$$;
create function pg_temp.reset() returns void
language sql as $$ delete from public.notifications where type = 'rating.requested' $$;

delete from public.ratings; -- the matrix's planted rows
-- The other fixture seats are out of the way: only B1 is completed.
set local session_replication_role = replica;
update public.bookings set completed_at = null where id <> pg_temp.b(1);
set local session_replication_role = origin;
select pg_temp.complete(1, interval '1 hour');

select is(private.job_ratings_prompt(now()), 0, 'flag off: nobody is asked');
update public.app_settings set value = 'true' where key = 'features.ratings';

select pg_temp.complete(1, interval '29 minutes');
select is(private.job_ratings_prompt(now()), 0, 'not before 30 minutes after the arrival');
select pg_temp.complete(1, interval '30 minutes');
select is(private.job_ratings_prompt(now()), 2, 'at 30 minutes both sides are asked');
select is(pg_temp.asked(), 'U-ACC,U-DRV', 'the passenger and the driver');
select is(private.job_ratings_prompt(now()), 0, 'once only');
select is((select n.ctx from public.notifications as n where n.type = 'rating.requested'
  and n.user_id = pg_temp.uid('U-ACC')) ->> 'trip_id',
  (select b.trip_id::text from public.bookings as b where b.id = pg_temp.b(1)), 'the notice names the trip');

select pg_temp.reset();
select pg_temp.complete(1, interval '7 days 1 second');
select is(private.job_ratings_prompt(now()), 0, 'a closed window asks nobody');

select pg_temp.complete(1, interval '1 hour');
select is(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5)), 'ok', 'the passenger rates');
select is(private.job_ratings_prompt(now()), 1, 'whoever has rated is not asked');
select is(pg_temp.asked(), 'U-DRV', 'only the other side');

select pg_temp.reset();
delete from public.ratings;
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select is(private.job_ratings_prompt(now()), 0, 'across a block nobody is asked');
delete from public.blocks;

update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(private.job_ratings_prompt(now()), 0, 'a suspended member is not asked, and nobody is asked to rate them');

-- A deletion asked and not yet done: that member can no longer rate, the other side still can.
update public.profile_private set account_status = 'active', suspended_until = null
where user_id = pg_temp.uid('U-DRV');
select pg_temp.reset();
select pg_temp.complete(1, interval '1 hour');
update public.profile_private set deletion_requested_at = now() where user_id = pg_temp.uid('U-ACC');
select is(private.job_ratings_prompt(now()), 1, 'a member who asked to be deleted is not asked');
select is(pg_temp.asked(), 'U-DRV', 'the other side still is');
update public.profile_private set deletion_requested_at = null where user_id = pg_temp.uid('U-ACC');

-- 03 §3.18: a deleted account's id is taken off its bookings; the side left has nobody to rate.
select pg_temp.reset();
update public.profile_private set account_status = 'active', suspended_until = null
where user_id = pg_temp.uid('U-DRV');
set local session_replication_role = replica;
update public.bookings set passenger_id = null where id = pg_temp.b(1);
set local session_replication_role = origin;
select is(private.job_ratings_prompt(now()), 0, 'nobody is asked to rate a deleted account');

select pg_temp.reset();
set local session_replication_role = replica;
update public.bookings set passenger_id = pg_temp.uid('U-ACC'), status = 'disputed',
  status_before_dispute = 'completed' where id = pg_temp.b(1);
set local session_replication_role = origin;
select pg_temp.complete_keep(1, interval '7 days');
select is(private.job_ratings_prompt(now()), 2, 'a disputed seat that was completed, on the window''s last instant');

select is((select r.error from private.job_runs as r where r.job = 'ratings-prompt' order by r.id desc limit 1), null,
  'the run records no error');

select * from finish();
rollback;
