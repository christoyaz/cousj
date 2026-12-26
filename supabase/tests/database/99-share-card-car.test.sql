-- B57, review-log X1-2 and X1-7: the share card carries the trip's car once features.vehicles is on, under
-- get_trip_vehicle's own rules; a car that cannot be shown leaves the card whole. Fictitious people and plates;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(6);
set local search_path = "$user", public, extensions;
set local session_replication_role = replica;

create function pg_temp.uid(p_code text) returns uuid
language sql as $$ select user_id from tests.personas where code = p_code $$;
create function pg_temp.card(p_code text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
begin
  perform tests.authenticate_as(p_code);
  select public.get_trip_share_card('a2800000-0000-4000-8000-000000000001') into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  return v;
end;
$$;
update public.app_settings set value = 'true' where key in ('features.urgence', 'features.vehicles');

select ok(not pg_temp.card('U-ACC') ? 'car', 'a trip with no car has none on the card');

insert into public.vehicles (id, owner_id, vehicle_model_id, model_year, colour, plate, is_default)
select 'c5700000-0000-4000-8000-000000000001', pg_temp.uid('U-DRV'), m.id, 2020, 'grey', 'X575000', false
from public.vehicle_models as m where m.is_category_default and m.category = 'compact';
update public.trips set vehicle_id = 'c5700000-0000-4000-8000-000000000001'
where id = 'a2800000-0000-4000-8000-000000000001';

select is(pg_temp.card('U-ACC') -> 'car' ->> 'plate', 'X575000', 'a confirmed passenger''s card has the plate');
select is(pg_temp.card('U-ACC') -> 'car' ->> 'colour', 'grey', 'and the colour');
select is(pg_temp.card('U-DRV') -> 'car' ->> 'plate', 'X575000', 'the driver''s card has their own car');

update public.profile_private set account_status = 'suspended', suspended_until = now() + interval '1 day'
where user_id = pg_temp.uid('U-DRV');
select ok(pg_temp.card('U-ACC') ? 'ref' and not pg_temp.card('U-ACC') ? 'car',
  'a suspended driver''s car is left out, the card stays');
update public.profile_private set account_status = 'active', suspended_until = null
where user_id = pg_temp.uid('U-DRV');

update public.app_settings set value = 'false' where key = 'features.vehicles';
select ok(not pg_temp.card('U-ACC') ? 'car', 'off: no car on the card');

select * from finish();
rollback;
