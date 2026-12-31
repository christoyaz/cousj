-- B57, extra X1: the car models of supabase/seed/vehicle_models.csv are in the database (20261225366900;
-- tools/data/vehicle-models-sql.test.ts holds the migration to the file). Rolled back.
begin;
select plan(5);

select cmp_ok((select count(*)::integer from public.vehicle_models
  where consumption_source in ('ademe', 'epa') and active), '>=', 100, 'the sourced models are loaded');
select is((select count(*)::integer from public.vehicle_models
  where is_category_default and consumption_source <> 'category'), 0, 'no sourced model stands for a category');
select is((select count(*)::integer from public.vehicle_models
  where consumption_source = 'ademe' and licence_note not like 'ADEME%Licence Ouverte 2.0%'), 0,
  'every ADEME row carries its licence');
select results_eq(
  $$ select t.make || ' ' || t.model from public.vehicle_models m join public.vehicle_models t on t.id = m.alias_of
     where m.slug = 'alias-kia-morning-ice-1.0-mt-2026' $$,
  $$ values ('Kia Picanto') $$, 'the Morning points at its Picanto twin');
select is((select count(*)::integer from public.vehicle_models m join public.vehicle_models t on t.id = m.alias_of
  where m.l_per_100km is distinct from t.l_per_100km), 0, 'an alias has its twin''s figure');

select * from finish();
rollback;
