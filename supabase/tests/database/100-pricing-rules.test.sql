-- B69, extra X3: an admin reads the cost-share rules and publishes a new version of them (design 06 §9.12, 02
-- §6.11.6). Every figure here is made up; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(41);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text, p_aal2 boolean default true) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_state text;
  v_message text;
  v_detail text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text, v_detail = pg_exception_detail;
    v := jsonb_build_object('state', v_state, 'message', v_message, 'detail', v_detail);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.body(p_change jsonb default '{}') returns jsonb
language sql immutable as $$
  select '{"driver_weight": 0.5, "min_seat_minor": 100, "rounding_step_minor": 5, "peak_factor": 1.14,
    "peak_windows": [{"days": [1, 2, 3, 4, 5], "start": "07:00", "end": "09:00"}], "rw_factor_epa": 1,
    "rw_factor_wltp": 1.2, "rw_factor_nedc": 1.4, "full_cost_usd_per_km": 0.4,
    "full_cost_source": "An invented cost table", "frozen_fuel_price_id": null}'::jsonb || p_change
$$;
create function pg_temp.version() returns integer
language sql stable as $$ select max(version) from public.pricing_settings $$;
create function pg_temp.publish(p_change jsonb default '{}', p_expected integer default null,
  p_reason text default 'The rules were agreed', p_body jsonb default null) returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_publish_pricing_settings(%L::jsonb, %L::integer, %L)',
    coalesce(p_body, pg_temp.body(p_change)), coalesce(p_expected, pg_temp.version()), p_reason))
$$;
create function pg_temp.why(p jsonb) returns text
language sql immutable as $$
  select (p ->> 'message') || ':' || coalesce(nullif(p ->> 'detail', '')::jsonb ->> 'field', '')
$$;

-- A base version with no column at its default, so what the form does not hold is seen to carry over.
insert into public.pricing_settings (full_cost_usd_per_km, full_cost_source, review_default_l_per_100km,
  fuel_grade_default, electricity_tier_default, counterfactual_l_per_100km, co2_kg_per_l_petrol, co2_kg_per_l_diesel,
  reason)
values (0.4616, 'An invented cost table', 9.1, 'ron95', 'rural_above_700m', 9.2, 2.1, 2.5, 'An invented base');

create temp table first as select pg_temp.version() as version;

create temp table published as select (pg_temp.publish('{"driver_weight": 0.75}') ->> 'version')::int as version;
-- An identity gives no number back after a rollback, so the next version is only known to be higher.
select ok((select p.version > f.version and p.version = pg_temp.version() from published p, first f),
  'an admin publishes the next version');
select results_eq($$select driver_weight, full_cost_usd_per_km, reason,
    created_by = (select user_id from tests.personas where code = 'ADM'),
    effective_from <= now(), peak_windows -> 0 ->> 'start'
    from public.pricing_settings where version = pg_temp.version()$$,
  $$values (0.75::numeric(3,2), 0.4000::numeric(6,4), 'The rules were agreed', true, true, '07:00')$$,
  'in force at once, under the admin''s name');
select results_eq($$select n.peak_region is not distinct from o.peak_region,
      n.electricity_tier_default = o.electricity_tier_default, n.co2_kg_per_l_petrol = o.co2_kg_per_l_petrol,
      n.review_default_l_per_100km = o.review_default_l_per_100km, n.fuel_grade_default = o.fuel_grade_default,
      n.counterfactual_l_per_100km = o.counterfactual_l_per_100km, n.co2_kg_per_l_diesel = o.co2_kg_per_l_diesel,
      n.electricity_tier_default = 'rural_above_700m', n.review_default_l_per_100km = 9.1
    from public.pricing_settings n, public.pricing_settings o
    where n.version = pg_temp.version() and o.version = (select version from first)$$,
  $$values (true, true, true, true, true, true, true, true, true)$$, 'what the form does not hold carries over');
select is((select diff from private.audit_log
    where action = 'pricing.update' and entity_id = pg_temp.version()::text),
  '{"driver_weight": true, "full_cost_usd_per_km": true, "full_cost_source": true, "peak_windows": true}'::jsonb,
  'audited with the fields that changed');
select is(pg_temp.why(pg_temp.publish('{}', (select version from first))), 'version_conflict:',
  'a version written from an old one is refused');
select is(pg_temp.publish('{"full_cost_usd_per_km": 9}', (select version from first)) ->> 'message',
  'invalid_input', 'a bad value is refused');
select is(pg_temp.version(), (select version from published), 'and neither wrote a row');

select is(pg_temp.why(pg_temp.publish('{"driver_weight": 1.05}')), 'invalid_input:driver_weight', 'over 1');
select is(pg_temp.why(pg_temp.publish('{"driver_weight": 0.52}')), 'invalid_input:driver_weight', 'off the step');
select is(pg_temp.why(pg_temp.publish('{"min_seat_minor": 49}')), 'invalid_input:min_seat_minor', 'floor too low');
select is(pg_temp.why(pg_temp.publish('{"min_seat_minor": 100.5}')), 'invalid_input:min_seat_minor', 'a part cent');
select is(pg_temp.why(pg_temp.publish('{"rounding_step_minor": 2}')), 'invalid_input:rounding_step_minor', 'step');
select is(pg_temp.why(pg_temp.publish('{"peak_factor": 1.51}')), 'invalid_input:peak_factor', 'peak too high');
select is(pg_temp.why(pg_temp.publish('{"peak_factor": 1.1405}')), 'invalid_input:peak_factor', 'four decimals');
select is(pg_temp.why(pg_temp.publish('{"rw_factor_nedc": 2.1}')), 'invalid_input:rw_factor_nedc', 'factor');
select is(pg_temp.why(pg_temp.publish('{"full_cost_usd_per_km": 0.01}')), 'invalid_input:full_cost_usd_per_km',
  'ceiling too low');
select is(pg_temp.why(pg_temp.publish('{"full_cost_source": "  "}')), 'invalid_input:full_cost_source',
  'no source');
select is(pg_temp.why(pg_temp.publish(jsonb_build_object('full_cost_source', E'\n' || U&'\00A0'))),
  'invalid_input:full_cost_source', 'nor one of new lines and hard spaces');
select is(pg_temp.why(pg_temp.publish('{"min_seat_minor": 501}')), 'invalid_input:min_seat_minor', 'floor too high');
select is(pg_temp.why(pg_temp.publish('{"peak_factor": 0.999}')), 'invalid_input:peak_factor', 'peak below 1');
select is(pg_temp.why(pg_temp.publish('{"rw_factor_epa": 2.001}')), 'invalid_input:rw_factor_epa', 'EPA too high');
select is(pg_temp.why(pg_temp.publish('{"rw_factor_wltp": 2.001}')), 'invalid_input:rw_factor_wltp', 'WLTP');
select is(pg_temp.why(pg_temp.publish('{"full_cost_usd_per_km": 0.40001}')),
  'invalid_input:full_cost_usd_per_km', 'five decimals');
select is(pg_temp.why(pg_temp.publish(
    '{"peak_windows": [{"days": [1], "start": "09:00", "end": "07:00"}]}')), 'invalid_input:peak_windows',
  'a window that ends before it starts');
select is(pg_temp.why(pg_temp.publish('{"driver_weight": "0.5"}')), 'invalid_input:driver_weight', 'a text');
select is(pg_temp.why(pg_temp.publish('{"co2_kg_per_l_petrol": 1}')), 'invalid_input:body', 'an unknown key');
select is(pg_temp.why(pg_temp.publish(p_body => pg_temp.body() - 'peak_factor')), 'invalid_input:body',
  'a missing key');
select is(pg_temp.why(pg_temp.publish(p_body => '[1]')), 'invalid_input:body', 'not an object');
select is(pg_temp.why(pg_temp.publish('{"frozen_fuel_price_id": 999999}')),
  'invalid_input:frozen_fuel_price_id', 'no such fuel price');

insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron95', 1400000, date '2025-06-02', 'admin', 'https://prices.example.test/f', repeat('a', 64), 'rejected',
    now(), 'An invented rejection'),
  ('ron95', 1500000, date '2025-06-09', 'admin', 'https://prices.example.test/f', repeat('b', 64), 'approved',
    now(), 'An invented approval');
select is(pg_temp.why(pg_temp.publish(jsonb_build_object('frozen_fuel_price_id',
    (select id from public.fuel_prices where price_lbp_per_20l = 1400000 and effective_on = date '2025-06-02')))),
  'invalid_input:frozen_fuel_price_id', 'a rejected one cannot be frozen');
select is(pg_temp.publish(jsonb_build_object('frozen_fuel_price_id',
    (select id from public.fuel_prices where price_lbp_per_20l = 1500000 and effective_on = date '2025-06-09')))
  ? 'version', true, 'an approved one can');
-- 06 §9.12: the row already frozen stays usable once a newer table supersedes it; no other superseded row does.
update public.fuel_prices set status = 'superseded'
where price_lbp_per_20l = 1500000 and effective_on = date '2025-06-09';
create function pg_temp.freeze(p_price bigint) returns jsonb
language sql as $$
  select pg_temp.publish(jsonb_build_object('frozen_fuel_price_id',
    (select max(id) from public.fuel_prices where price_lbp_per_20l = p_price)))
$$;
select is(pg_temp.freeze(1500000) ? 'version', true, 'the frozen row stays when superseded');
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('diesel', 1600000, date '2025-06-09', 'admin', 'https://prices.example.test/f', repeat('c', 64), 'approved',
  now(), 'An invented approval');
select is(pg_temp.why(pg_temp.freeze(1600000)), 'invalid_input:frozen_fuel_price_id', 'another grade prices nothing');
update public.fuel_prices set status = 'superseded' where price_lbp_per_20l = 1600000;
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron95', 1700000, date '2025-05-05', 'admin', 'https://prices.example.test/f', repeat('d', 64), 'superseded',
  now(), 'An invented old table');
select is(pg_temp.why(pg_temp.freeze(1700000)), 'invalid_input:frozen_fuel_price_id',
  'no other superseded row can be frozen');
select is(pg_temp.publish('{"min_seat_minor": 100.0, "rounding_step_minor": 5.0}') ? 'version', true,
  'a whole number written with a point is that number');
select is(pg_temp.why(pg_temp.publish(p_reason => 'short')), 'reason_required:', 'a reason');

create temp table read as select pg_temp.run_as('ADM', 'select public.admin_get_pricing_settings()') as v;
select is((select (v -> 'current' ->> 'version')::int from read), pg_temp.version(), 'reads the version in force');
select is((select v -> 'current' ->> 'full_cost_source' from read), 'An invented cost table',
  'with the full cost, which members are not granted');
select is((select jsonb_array_length(v -> 'history') from read), (select count(*)::int from public.pricing_settings),
  'and every version');
select is((select v -> 'history' -> 0 ->> 'reason' from read), 'The rules were agreed', 'newest first');
select is(pg_temp.run_as('MOD', 'select public.admin_get_pricing_settings()') ->> 'message', 'forbidden',
  'a moderator may not');

select * from finish();
rollback;
