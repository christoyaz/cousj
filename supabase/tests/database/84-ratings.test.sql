-- B75 part 1 (design 03 §3.14, §4.8; 02 §6.9.1; T-RAT-1, T-RAT-2): submit_rating and list_pending_ratings. Ratings are
-- double-blind, a completed booking only, both sides once within ratings.window, the average over revealed ratings.
-- Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(46);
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
create function pg_temp.result_as(p_code text, p_sql text) returns jsonb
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
create function pg_temp.b(p_n int) returns uuid
language sql immutable as $$ select format('a3300000-0000-4000-8000-0000000000%s', lpad(p_n::text, 2, '0'))::uuid $$;
create function pg_temp.rate_sql(p_n int, p_stars int, p_tags text[] default '{}', p_key uuid default null) returns text
language sql as $$
  select format('select public.submit_rating(%L, %s::smallint, %L::text[], %L)', pg_temp.b(p_n), coalesce(p_stars::text,
    'null'), p_tags, coalesce(p_key, gen_random_uuid()))
$$;
create function pg_temp.pending(p_code text) returns uuid[]
language sql as $$
  select coalesce(array_agg((e ->> 'booking_id')::uuid), '{}')
  from jsonb_array_elements(pg_temp.result_as(p_code, 'select public.list_pending_ratings()')) as e
$$;
create function pg_temp.agg(p_code text) returns text
language sql stable as $$ select pp.rating_count || ':' || coalesce(pp.rating_avg::text, '-')
  from public.profile_private as pp where pp.user_id = pg_temp.uid(p_code) $$;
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

delete from public.ratings; -- RA1 and RA2, the matrix's planted rows
select pg_temp.complete(1, interval '1 hour');

-- Flag off (the default): nothing to rate and nothing accepted.
select is(pg_temp.pending('U-ACC'), '{}'::uuid[], 'flag off: nothing to rate');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5)), '^PT400:invalid_input:.*not_available',
  'flag off: a rating is refused');
update public.app_settings set value = 'true' where key = 'features.ratings';

select is(pg_temp.pending('U-ACC'), array[pg_temp.b(1)], 'the passenger may rate the completed ride');
select is(pg_temp.pending('U-DRV'), array[pg_temp.b(1)], 'so may the driver');
select is(pg_temp.pending('U-REQ'), '{}'::uuid[], 'nobody else has anything to rate');
select is(pg_temp.result_as('U-ACC', 'select public.list_pending_ratings()') -> 0 ->> 'ratee_role', 'driver',
  'the passenger rates the driver');
select is(pg_temp.result_as('U-ACC', 'select public.list_pending_ratings()') -> 0 -> 'other' ->> 'user_id',
  pg_temp.uid('U-DRV')::text, 'and sees who that is');

-- Inputs.
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 0)), '^PT400:invalid_input:.*stars', 'no 0 stars');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 6)), '^PT400:invalid_input:.*stars', 'no 6 stars');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, null)), '^PT400:invalid_input:.*stars', 'stars are required');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5, array['cheap'])), '^PT400:invalid_input:.*tags',
  'an unknown tag');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5, array['friendly', 'friendly'])),
  '^PT400:invalid_input:.*tags', 'a tag twice');
select matches(pg_temp.run_as('U-DRV', pg_temp.rate_sql(1, 5, array['clean_car'])), '^PT400:invalid_input:.*tags',
  'a car tag never describes a passenger');
select matches(pg_temp.run_as('U-REQ', pg_temp.rate_sql(1, 5)), '^PT404:not_found', 'a stranger cannot rate the ride');
select matches(pg_temp.run_as('U-CXL', pg_temp.rate_sql(2, 5)), '^PT409:invalid_state', 'a cancelled seat is not rated');

-- A block, either way, hides the ride from both.
insert into public.blocks (blocker_id, blocked_id) values (pg_temp.uid('U-DRV'), pg_temp.uid('U-ACC'));
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5)), '^PT404:not_found', 'blocked: no rating');
select is(pg_temp.pending('U-ACC'), '{}'::uuid[], 'blocked: nothing to rate');
delete from public.blocks;
-- 02 §12.1: nobody is shown a suspended member, here either.
update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.pending('U-ACC'), '{}'::uuid[], 'a suspended member is not put up for rating');
update public.profile_private set account_status = 'active', suspended_until = null where user_id = pg_temp.uid('U-DRV');

-- The window.
select pg_temp.complete(1, interval '7 days 1 second');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5)), '^PT409:too_late', 'T-RAT-2: after 7 days');
select is(pg_temp.pending('U-ACC'), '{}'::uuid[], 'a closed window is not listed');
select pg_temp.complete(1, interval '1 hour');

-- T-RAT-1: one side alone stays hidden.
create temp table first as select pg_temp.result_as('U-ACC', pg_temp.rate_sql(1, 2, array['friendly', 'clean_car'],
  'c7500000-0000-4000-8000-000000000001')) as r;
select is((select r from first), '{"revealed": false, "offer_report": true}'::jsonb,
  'a 2-star first rating stays hidden and offers a report');
select is(pg_temp.agg('U-DRV'), '0:-', 'a hidden rating counts in no average');
select is((select count(*)::int from public.ratings where revealed_at is null), 1, 'one hidden row');
select matches(pg_temp.run_as('U-DRV', 'select count(*) from public.ratings'), '^42501:',
  'the rated driver cannot read it');
select is(pg_temp.pending('U-ACC'), '{}'::uuid[], 'rated: no longer pending');
select is(pg_temp.result_as('U-ACC', pg_temp.rate_sql(1, 2, array['friendly', 'clean_car'],
  'c7500000-0000-4000-8000-000000000001')), (select r from first), 'the same request again answers the same');
select matches(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 5)), '^PT409:duplicate_request', 'one rating per side');
select is((select count(*)::int from public.notifications where type = 'rating.revealed'), 0, 'no notice yet');

select is(pg_temp.result_as('U-DRV', pg_temp.rate_sql(1, 5, array['punctual'])),
  '{"revealed": true, "offer_report": false}'::jsonb, 'the second rating reveals both');
select is((select count(*)::int from public.ratings where revealed_at is not null), 2, 'both revealed');
select is(pg_temp.agg('U-DRV') || ' ' || pg_temp.agg('U-ACC'), '1:2.00 1:5.00', 'both averages follow');
select matches(pg_temp.run_as('U-DRV', 'select count(*) from public.ratings'), '^42501:',
  'nor a single rating once both are revealed');
select matches(pg_temp.run_as('U-ACC', 'select count(*) from public.ratings'), '^42501:',
  'the other side neither');
select is((select array_agg(p.code) from public.notifications as n join tests.personas as p on p.user_id = n.user_id
  where n.type = 'rating.revealed'), array['U-ACC'], 'the first rater is told in the app; the second has the answer');
select is(private.export_data(pg_temp.uid('U-DRV')) -> 'ratings' -> 'given' -> 0 ->> 'stars', '5',
  'the export has what the member gave');
select is(private.export_data(pg_temp.uid('U-DRV')) -> 'ratings' -> 'received', '{"count": 1, "average": null}'::jsonb,
  'and of what was received no average below ratings.min_for_average: it would say that person''s stars');
update public.app_settings set value = '1'::jsonb where key = 'ratings.min_for_average';
select is(private.export_data(pg_temp.uid('U-DRV')) -> 'ratings' -> 'received', '{"count": 1, "average": null}'::jsonb,
  'nor at a minimum of one: the received average moves only three ratings at a time');
update public.app_settings set value = '3'::jsonb where key = 'ratings.min_for_average';

select matches(pg_temp.run_as('U-ACC', $q$select public.submit_rating('a3300000-0000-4000-8000-000000000001',
  5::smallint, '{{punctual,friendly}}'::text[], gen_random_uuid())$q$), '^PT400:invalid_input:.*tags',
  'a nested tag list is refused');

-- A contested ride that was completed can still be rated; a no-show cannot (T-RAT-2).
delete from public.ratings;
set local session_replication_role = replica;
update public.bookings set status = 'disputed', status_before_dispute = 'completed' where id = pg_temp.b(1);
set local session_replication_role = origin;
select is(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 4)), 'ok', 'disputed after completion: still rated');
set local session_replication_role = replica;
update public.bookings set status = 'no_show', status_before_dispute = null where id = pg_temp.b(1);
set local session_replication_role = origin;
select matches(pg_temp.run_as('U-DRV', pg_temp.rate_sql(1, 4)), '^PT409:invalid_state', 'T-RAT-2: a no-show');

-- 03 T-VER-6, the rating part (B75's done-when; S0-38): the worst rating both ways leaves the Verified mark as it was.
delete from public.ratings;
select pg_temp.complete(1, interval '1 hour');
set local session_replication_role = replica;
update public.profiles set verified_at = '2026-01-01T08:00:00Z'
where id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'));
set local session_replication_role = origin;
select is(pg_temp.run_as('U-ACC', pg_temp.rate_sql(1, 1)) || pg_temp.run_as('U-DRV', pg_temp.rate_sql(1, 1)), 'okok',
  'T-VER-6: both sides give one star');
select is((select count(*)::int from public.profiles as p
  where p.id in (pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV')) and p.verified_at = '2026-01-01T08:00:00Z'), 2,
  'T-VER-6: and both keep the mark');

-- 08 §20.7: after 12 months a rating no longer says which ride or who gave it; the ratee's total stays.
delete from public.ratings;
update public.profile_private set rating_avg = 2, rating_count = 1 where user_id = pg_temp.uid('U-DRV');
set local session_replication_role = replica;
insert into public.ratings (booking_id, trip_id, rater_id, ratee_id, ratee_role, stars, window_closes_at, revealed_at)
select pg_temp.b(1), 'a2800000-0000-4000-8000-000000000001', pg_temp.uid('U-ACC'), pg_temp.uid('U-DRV'), 'driver', 2,
  now() - interval '12 months', now() - interval '13 months';
update public.bookings set status = 'completed', completed_at = now() - interval '13 months'
where id = pg_temp.b(1);
update public.trips set status = 'completed', completed_at = now() - interval '13 months',
  arrived_at = now() - interval '13 months' where id = 'a2800000-0000-4000-8000-000000000001';
delete from public.disputes where trip_id = 'a2800000-0000-4000-8000-000000000001';
delete from public.reports;
delete from public.ride_requests where status = 'pending' and trip_id = 'a2800000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select is(private.job_pseudonymise_history(now()), 1, 'the old trip is pseudonymised');
select is((select count(*)::int from public.ratings where booking_id is not null or trip_id is not null
  or rater_id is not null), 0, 'no rating keeps its ride or its rater');
select is(pg_temp.agg('U-DRV') || ' ' || (select count(*) from public.ratings where ratee_id = pg_temp.uid('U-DRV')),
  '1:2.00 1', 'the total and the row behind it stay');
select is((select count(*)::int from public.ratings where created_at <> 'epoch' or window_closes_at <> 'epoch'
  or revealed_at is distinct from 'epoch'::timestamptz), 0, 'nor any time that points back to the ride');

select * from finish();
rollback;
