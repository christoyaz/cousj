-- B76 (05 M35; 02 §7.1; 03 §3.13 and §3.14): what another member's card says about ratings and reliability, behind
-- features.ratings. The average others see covers revealed ratings in groups of at least three, so no change of it
-- is one person's stars. Fictitious people only; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(14);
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
-- U-DRV's card as U-REQ, who has a request on U-DRV's trip, sees it.
create function pg_temp.card() returns jsonb
language sql as $$
  select pg_temp.read_as('U-REQ', format('select public.get_person_card(%L)', pg_temp.uid('U-DRV')))
$$;
-- One revealed rating of U-DRV, kept the way submit_rating keeps it.
create function pg_temp.rate(p_stars int) returns void
language plpgsql as $$
begin
  insert into public.ratings (ratee_id, ratee_role, stars, window_closes_at, revealed_at)
  values (pg_temp.uid('U-DRV'), 'driver', p_stars, now(), now());
  perform private.refresh_rating(pg_temp.uid('U-DRV'));
end;
$$;

delete from public.ratings;
delete from public.disputes;
delete from public.reliability_events;
update public.profile_private set rating_avg = null, rating_count = 0 where user_id = pg_temp.uid('U-DRV');

select ok(not pg_temp.card() ? 'rating' and not pg_temp.card() ? 'reliability', 'flag off: the card says nothing of them');
update public.app_settings set value = 'true' where key = 'features.ratings';
select is(pg_temp.card() -> 'reliability', '{"late_cancellations": 0, "no_shows": 0, "late_arrivals": 0}'::jsonb,
  'the counts, zeros included');
-- Two marks of one kind on one trip are one for a driver (02 §6.8.1).
insert into public.reliability_events (user_id, role, kind, trip_id, booking_id, status)
select pg_temp.uid('U-DRV'), 'driver', 'no_show', 'a2800000-0000-4000-8000-000000000001', b.id::uuid, 'confirmed'
from (values ('a3300000-0000-4000-8000-000000000001'), ('a3300000-0000-4000-8000-000000000002')) as b (id);
select is(pg_temp.card() #>> '{reliability,no_shows}', '1', 'counted per trip for a driver');

select pg_temp.rate(5);
select pg_temp.rate(4);
select ok(pg_temp.card() -> 'rating' = 'null'::jsonb, 'no average from two ratings');
select pg_temp.rate(3);
select is(pg_temp.card() -> 'rating', '{"average": 4.00, "count": 3}'::jsonb, 'the first group of three');
select pg_temp.rate(1);
select pg_temp.rate(1);
select is(pg_temp.card() -> 'rating', '{"average": 4.00, "count": 3}'::jsonb,
  'a fourth and a fifth rating change nothing others see');
select is(pg_temp.read_as('U-DRV', 'select public.get_my_rating_summary()') ->> 'count', '5',
  'the member''s own summary stays live');
select pg_temp.rate(1);
select is(pg_temp.card() -> 'rating', '{"average": 2.50, "count": 6}'::jsonb, 'the sixth brings in three together');

-- A removed rating (none is removed today) must not show as one person's stars either.
delete from public.ratings where ctid = (select r.ctid from public.ratings as r where r.stars = 5 limit 1);
select private.refresh_rating(pg_temp.uid('U-DRV'));
select is(pg_temp.card() -> 'rating', '{"average": 2.50, "count": 6}'::jsonb, 'a removal alone changes nothing others see');
select pg_temp.rate(2);
select pg_temp.rate(2);
select pg_temp.rate(2);
select is(pg_temp.card() #>> '{rating,count}', '6', 'eight ratings are not yet three more than the six covered');
select pg_temp.rate(2);
select is(pg_temp.card() -> 'rating', '{"average": 2.00, "count": 9}'::jsonb, 'the ninth brings the next change');

-- A higher minimum (ratings.min_for_average) holds the average back until the covered ratings reach it.
update public.app_settings set value = '10' where key = 'ratings.min_for_average';
select ok(pg_temp.card() -> 'rating' = 'null'::jsonb, 'under the set minimum: no average');

select ok(not has_column_privilege('authenticated', 'public.profile_private', 'public_rating_avg', 'select')
  and not has_column_privilege('authenticated', 'public.profile_private', 'public_rating_count', 'select'),
  'no client reads the columns');
select ok(not exists (select 1 from jsonb_object_keys(pg_temp.card()) as k
  where k like '%tag%' or k like 'public_%'), 'no tags on another member''s card');

select * from finish();
rollback;
