-- B57, extra X1: the eight category rows of "My model isn't listed" (design 04 §7.6, review-log X1-5), which
-- upsert_vehicle(p_fallback_category) points a car at. The figures are the design's own; fictitious rows only
-- elsewhere. Everything rolls back.
begin;
select plan(5);
set local search_path = "$user", public, extensions;

select results_eq(
  $$ select category::text, model, powertrain::text, fuel_grade::text, l_per_100km::float8, kwh_per_100km::float8,
       co2_g_per_km::integer
     from public.vehicle_models where is_category_default order by category::text collate "C" $$,
  $$ values ('compact', 'Compact car', 'ice', 'ron95', 7.7::float8, null::float8, 181),
       ('compact_suv', 'Compact SUV', 'ice', 'ron95', 9.0, null, 211),
       ('electric', 'Electric car', 'bev', null, null, 22.5, null),
       ('family_sedan', 'Family sedan', 'ice', 'ron95', 8.7, null, 204),
       ('hybrid', 'Hybrid car', 'hev', 'ron95', 5.0, null, 117),
       ('large_suv', 'Large SUV', 'ice', 'ron95', 13.1, null, 308),
       ('pickup', 'Pickup', 'ice', 'ron95', 11.8, null, 277),
       ('small_city', 'Small city car', 'ice', 'ron95', 7.0, null, 164) $$,
  'one default row for each of the eight categories, with the design''s figures');
select is((select count(*)::integer from public.vehicle_models
  where is_category_default and consumption_source = 'category' and source_cycle = 'category'
    and real_world_factor = 1 and source_value is null), 8, 'each says it is a category figure, not a measurement');
select is((select count(*)::integer from public.vehicle_models
  where is_category_default and make = 'Other' and model_year_from = 2000 and model_year_to = 2030 and active), 8,
  'no make, every accepted year, active');
select is((select count(distinct slug)::integer from public.vehicle_models where slug like 'category-%'), 8,
  'stable slugs');
select is((select count(*)::integer from public.vehicle_models where not is_category_default), 0,
  'no model is seeded: the real seed waits for its sources (review-log X1-14)');

select * from finish();
rollback;
