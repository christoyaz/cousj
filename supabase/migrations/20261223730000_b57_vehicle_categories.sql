-- B57, extra X1: the eight category rows behind "My model isn't listed" (design 04 §7.6, review-log X1-5).
-- upsert_vehicle(p_fallback_category) points a car at its category's default row. The figures are the design's own
-- (04 §7.6, from research 11 §2.5); CO2 is L/100 km × 23.48 (petrol), none for an electric car. No model is seeded
-- here: the model seed waits for its sources (review-log X1-14).
insert into public.vehicle_models (slug, make, model, model_year_from, model_year_to, powertrain, fuel_grade, category,
  is_category_default, consumption_source, source_cycle, l_per_100km, kwh_per_100km, co2_g_per_km, dataset_version,
  licence_note)
select 'category-' || replace(c.category::text, '_', '-'), 'Other', c.model, 2000, 2030,
  c.powertrain::public.vehicle_powertrain, c.fuel_grade::public.fuel_grade, c.category, true, 'category', 'category',
  c.litres, c.kwh, round(c.litres * 23.48)::smallint, 'categories-1',
  'Category estimate of the CoUSJ design (04 §7.6), not a measurement of one model.'
from (values
  ('small_city'::public.vehicle_category, 'Small city car', 'ice', 'ron95', 7.0::numeric, null::numeric),
  ('compact', 'Compact car', 'ice', 'ron95', 7.7, null),
  ('family_sedan', 'Family sedan', 'ice', 'ron95', 8.7, null),
  ('compact_suv', 'Compact SUV', 'ice', 'ron95', 9.0, null),
  ('pickup', 'Pickup', 'ice', 'ron95', 11.8, null),
  ('large_suv', 'Large SUV', 'ice', 'ron95', 13.1, null),
  ('hybrid', 'Hybrid car', 'hev', 'ron95', 5.0, null),
  ('electric', 'Electric car', 'bev', null, null, 22.5)
) as c (category, model, powertrain, fuel_grade, litres, kwh);
