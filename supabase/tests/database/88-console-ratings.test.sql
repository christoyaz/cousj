-- B76 console part (design 06 §9.5 Ratings block, X4): admin_get_user carries the member's average (from
-- ratings.min_for_average), count and tag counts while features.ratings is on, else null. Fictitious personas only;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.ratings(p_code text, p_target text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_target constant uuid := pg_temp.uid(p_target);
begin
  perform tests.authenticate_as(p_code);
  select public.admin_get_user(v_target) -> 'ratings' into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

delete from public.ratings;
insert into public.ratings (ratee_id, ratee_role, stars, tags, window_closes_at, revealed_at)
select pg_temp.uid('U-DRV'), 'driver'::public.trip_role, 4, array['punctual']::public.rating_tag[], now(), now()
union all select pg_temp.uid('U-DRV'), 'driver', 1, array['friendly']::public.rating_tag[], now(), null;
update public.profile_private set rating_avg = 4.00, rating_count = 1 where user_id = pg_temp.uid('U-DRV');

select is(pg_temp.ratings('MOD', 'U-DRV'), 'null'::jsonb, 'flag off: no ratings');
update public.app_settings set value = 'true' where key = 'features.ratings';
select is(pg_temp.ratings('MOD', 'U-DRV'), '{"average": null, "count": 1, "tags": {"punctual": 1}}'::jsonb,
  'no average before the third, and a hidden rating adds no tag');
update public.profile_private set rating_count = 3 where user_id = pg_temp.uid('U-DRV');
select is(pg_temp.ratings('ADM', 'U-DRV') ->> 'average', '4.00', 'the average from the third');
select is(pg_temp.ratings('MOD', 'U-ACC'), '{"average": null, "count": 0, "tags": {}}'::jsonb, 'nothing yet');
select ok(not has_function_privilege('authenticated', 'private.rating_block(uuid)', 'execute'),
  'no member reads another member''s summary');

select * from finish();
rollback;
