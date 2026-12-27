-- B70, for C12's cost-share preview (x3-pricing-impact §2.1): private.seat_price_for given rules to price with, saved
-- or not, and with features.pricing off; private.full_cost_ceiling_minor. Members' answers do not change: the rules
-- are read and the switch is obeyed when none are given. Golden G2 is 04 §7.8's. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(13);
set local search_path = "$user", public, extensions;

-- One table through the real ingest, which supersedes the last one, with the switch off (the seed).
update public.fuel_prices set status = 'superseded' where status = 'approved';
select is(svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64)) ->> 'outcome', 'approved',
  'the table of 25 Sep 2026 applies');

-- The rules in force, changed as an admin's unsaved draft would be.
create function pg_temp.draft(p_change jsonb default '{}') returns public.pricing_settings
language sql stable as $$
  select jsonb_populate_record(s, p_change || '{"version": null}')
  from public.pricing_settings as s order by s.version desc limit 1
$$;
create function pg_temp.price(p_rules public.pricing_settings, p_passengers integer default 1)
returns table (amount_minor bigint, pricing_settings_version integer, breakdown jsonb)
language sql stable as $$
  select q.amount_minor, q.pricing_settings_version, q.breakdown
  from private.seat_price_for(20300, 15.6810, null, false, true, 'auto', null, p_passengers, p_rules => p_rules) as q
$$;

select is((select amount_minor::text || ' ' || breakdown::text from pg_temp.price(null)), '0 {}',
  'with no rules given and the switch off, the price is 0 with no breakdown');
select is((select amount_minor || ' ' || coalesce(pricing_settings_version::text, '-') from pg_temp.price(pg_temp.draft())),
  '380 -', 'given rules price with the switch off, under no version (G2)');
select is((select (amount_minor > 380)::text from pg_temp.price(pg_temp.draft('{"driver_weight": 0}'))), 'true',
  'the given driver weight is used');
select is((select amount_minor from pg_temp.price(pg_temp.draft('{"min_seat_minor": 500}'))), 500::bigint,
  'the given minimum is used');
select is((select count(*)::integer from public.pricing_settings as s where s.version is null), 0,
  'nothing of the draft is kept');

-- A draft that lost a rule the formula reads is refused: a null would drop the ceiling or the price unnoticed.
select throws_ok($$select * from pg_temp.price(pg_temp.draft('{"full_cost_usd_per_km": null}'))$$,
  'PT400', 'invalid_input', 'no ceiling coefficient');
select throws_ok($$select * from pg_temp.price(pg_temp.draft('{"driver_weight": null}'))$$,
  'PT400', 'invalid_input', 'no driver weight');
select throws_ok($$select * from pg_temp.price(pg_temp.draft('{"rounding_step_minor": 0}'))$$,
  'PT400', 'invalid_input', 'a rounding step of nothing');
select is((select amount_minor from pg_temp.price(pg_temp.draft('{"full_cost_usd_per_km": 0.05}'))), 100::bigint,
  'the given ceiling bounds the price (100 of 101)');

update public.app_settings set value = 'true' where key = 'features.pricing';
select is((select amount_minor from private.seat_price_for(20300, 15.6810, null, false, true, 'auto', null, 1)),
  380::bigint, 'a member''s price reads the saved rules');

select is(private.full_cost_ceiling_minor(3000, pg_temp.draft('{"full_cost_usd_per_km": 0.4616}')), 138::bigint,
  'the ceiling of a 3,000 m trip (G5)');
select ok(not has_function_privilege('authenticated', 'private.full_cost_ceiling_minor(integer, public.pricing_settings)', 'execute')
  and not has_function_privilege('anon', 'private.full_cost_ceiling_minor(integer, public.pricing_settings)', 'execute')
  and not has_function_privilege('service_role', 'private.full_cost_ceiling_minor(integer, public.pricing_settings)', 'execute'),
  'no client reads the ceiling');

select * from finish();
rollback;
