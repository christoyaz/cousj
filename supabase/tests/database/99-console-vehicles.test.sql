-- B59 (design 06 §9.5 Vehicle block, extra X1): admin_get_user carries the member's cars (make, model, year, colour,
-- masked plate, review-log X1-2) while features.vehicles is on, else null. Fictitious personas and sentinel X plates; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(5);
set local search_path = "$user", public, extensions;

create function pg_temp.uid(p_code text) returns uuid
language sql stable as $$ select p.user_id from tests.personas as p where p.code = p_code $$;
create function pg_temp.cars(p_code text, p_target text) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_target constant uuid := pg_temp.uid(p_target);
begin
  perform tests.authenticate_as(p_code);
  select public.admin_get_user(v_target) -> 'vehicles' into v;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;

delete from public.vehicles;
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade,
  category, consumption_source, source_cycle, l_per_100km, dataset_version, licence_note)
values ('test-make-first', 'Testmake', 'First', 2015, 2024, 'ice', 'ron95', 'compact', 'category', 'category', 7,
  'test', 'test'),
  ('test-make-second', 'Testmake', 'Second', 2015, 2024, 'ice', 'ron95', 'compact', 'category', 'category', 7,
  'test', 'test');
insert into public.vehicles (owner_id, vehicle_model_id, model_year, colour, plate, is_default, archived_at,
  created_at)
select pg_temp.uid('U-DRV'), m.id, c.model_year, c.colour, c.plate, c.is_default, c.archived_at, c.created_at
from (values
  ('test-make-second', 2020, 'blue', 'X200002', false, null::timestamptz, now() - interval '2 days'),
  ('test-make-first', 2018, 'white', 'X100001', true, null, now() - interval '1 day'),
  ('test-make-first', 2016, 'red', 'X300003', false, now(), now() - interval '3 days'))
  as c (slug, model_year, colour, plate, is_default, archived_at, created_at)
join public.vehicle_models as m on m.slug = c.slug;

update public.app_settings set value = 'false' where key = 'features.vehicles';
select is(pg_temp.cars('MOD', 'U-DRV'), 'null'::jsonb, 'flag off: no cars');
update public.app_settings set value = 'true' where key = 'features.vehicles';
select is(pg_temp.cars('MOD', 'U-DRV'), '[
    {"make": "Testmake", "model": "First", "year": 2018, "colour": "white", "plate_hint": "•• 01", "default": true},
    {"make": "Testmake", "model": "Second", "year": 2020, "colour": "blue", "plate_hint": "•• 02", "default": false}
  ]'::jsonb, 'the listed cars, the default first, a removed car never');
select is(jsonb_array_length(pg_temp.cars('ADM', 'U-DRV')), 2, 'an admin reads them too');
select is(pg_temp.cars('MOD', 'U-ACC'), '[]'::jsonb, 'no car: an empty list');
select ok(not has_function_privilege('authenticated', 'private.vehicle_block(uuid)', 'execute'),
  'no member reads another member''s plates through the helper');

select * from finish();
rollback;
