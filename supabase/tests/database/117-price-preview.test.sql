-- B69, extra X3: the console's preview prices a sample trip with rules not yet published (design 06 §9.12,
-- x3-pricing-impact §2.1), by the members' own formula. Golden rows are 04 §7.8's. Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(30);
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
-- The rules in force, as the form would send them unchanged.
create function pg_temp.draft(p_change jsonb default '{}') returns jsonb
language sql stable as $$
  select jsonb_build_object('driver_weight', s.driver_weight, 'min_seat_minor', s.min_seat_minor,
    'rounding_step_minor', s.rounding_step_minor, 'peak_factor', s.peak_factor, 'peak_windows', s.peak_windows,
    'rw_factor_epa', s.rw_factor_epa, 'rw_factor_wltp', s.rw_factor_wltp, 'rw_factor_nedc', s.rw_factor_nedc,
    'full_cost_usd_per_km', s.full_cost_usd_per_km, 'full_cost_source', s.full_cost_source,
    'frozen_fuel_price_id', s.frozen_fuel_price_id) || p_change
  from public.pricing_settings as s order by s.version desc limit 1
$$;
-- 1 is Monday. 04 §7.8's G1 trip, in the draft's rush hour.
create function pg_temp.sample(p_change jsonb default '{}') returns jsonb
language sql immutable as $$
  select '{"km": 20.3, "energy": "fuel", "per_100km": 6.8796, "weekday": 1, "time": "07:30",
    "passengers": 1}'::jsonb || p_change
$$;
create function pg_temp.preview(p_sample jsonb default '{}', p_draft jsonb default '{}', p_code text default 'ADM')
returns jsonb
language sql as $$
  select pg_temp.run_as(p_code, format('select public.admin_preview_seat_share(%L::jsonb, %L::jsonb)',
    pg_temp.draft(p_draft), pg_temp.sample(p_sample)))
$$;
create function pg_temp.why(p jsonb) returns text
language sql immutable as $$
  select (p ->> 'message') || ':' || coalesce(nullif(p ->> 'detail', '')::jsonb ->> 'field', '')
$$;

update public.fuel_prices set status = 'superseded' where status = 'approved';
select svc.ingest_fuel_price('2026-09-25', 2845000, 2863000, 2771000, repeat('c', 64));
create temp table counts as select (select count(*) from public.pricing_settings) as versions;

select is((select s.value from public.app_settings as s where s.key = 'features.pricing'), 'false'::jsonb,
  'features.pricing is off, and the preview still prices');
create temp table g1 as select pg_temp.preview() as r;
select is((select r ->> 'per_seat_minor' from g1), '165', 'G1, one passenger');
select is((select concat_ws(' ', r -> 'breakdown' ->> 'energy_cost_lbp', r ->> 'peak_applied',
  r ->> 'trip_total_minor', r ->> 'currency') from g1), '226472 true 165 USD', 'G1: energy, rush hour and total');
select ok((select (r ->> 'ceiling_minor')::bigint >= 165 and (r ->> 'divisor')::numeric
  = 1 + (pg_temp.draft() ->> 'driver_weight')::numeric and r -> 'per_seat_lbp' <> 'null' from g1),
  'with the legal ceiling, the divisor and the amount in LBP');
select is((select string_agg(pg_temp.preview(jsonb_build_object('passengers', n)) ->> 'per_seat_minor', ' '
  order by n) from generate_series(1, 4) as n), '165 100 100 100', 'G1 for 1 to 4 passengers');
select is((select concat_ws(' ', r -> 'breakdown' ->> 'raw_minor', r ->> 'rounded_minor', r ->> 'floored_minor') from g1),
  '167 165 165', 'the share before the step, after it and after the minimum');
select is((select concat_ws(' ', r -> 'breakdown' ->> 'raw_minor', r ->> 'rounded_minor', r ->> 'floored_minor',
  r ->> 'per_seat_minor') from (select pg_temp.preview('{"passengers": 4}') as r) as p),
  '55 55 100 100', 'the minimum lifts a small share');
select is(pg_temp.preview('{"passengers": 2}') ->> 'trip_total_minor', '200', 'the total is the share times the seats');
select is(pg_temp.preview('{"time": "12:00"}') ->> 'per_seat_minor', '145', 'G3: outside the rush hour');
select is(pg_temp.preview('{}', '{"peak_windows": []}') ->> 'per_seat_minor', '145',
  'the draft''s windows decide the rush hour, not the saved ones');
select is(pg_temp.preview('{"time": "09:00"}', '{"peak_windows": [{"days": [1], "start": "07:00", "end": "09:00"}]}')
  ->> 'peak_applied', 'false', 'a window does not hold its end');
select is(pg_temp.preview('{"weekday": 2}', '{"peak_windows": [{"days": [1], "start": "07:00", "end": "09:00"}]}')
  ->> 'peak_applied', 'false', 'a window holds only its days');
select is(pg_temp.preview('{}', '{"driver_weight": 1}') -> 'breakdown' ->> 'driver_weight', '1.00',
  'the draft''s weight is used');
select is(pg_temp.preview('{}', '{"min_seat_minor": 200}') ->> 'per_seat_minor', '200', 'and the draft''s minimum');
select is(pg_temp.preview('{"per_100km": 22.5, "energy": "ev"}') ->> 'per_seat_minor', '160',
  'G4: an electric car, no rush-hour factor');
select is((select count(*) from public.pricing_settings), (select versions from counts), 'a preview saves no version');
select is((select concat_ws(' ', min(a.entity), max(a.diff::text), count(a.reason))
  from private.audit_log as a where a.action = 'pricing.preview'), 'pricing_settings {} 0',
  'each preview is on the trail, with no figure');
select ok((select count(*) from private.audit_log where action = 'pricing.preview') > 0, 'and there are some');

-- The draft is held to the publish bounds, which the table's checks do not put on an unsaved row.
select is(pg_temp.why(pg_temp.preview('{}', '{"driver_weight": -0.5}')), 'invalid_input:driver_weight',
  'a negative weight is refused');
select is(pg_temp.why(pg_temp.preview('{}', '{"peak_factor": "NaN"}')), 'invalid_input:peak_factor',
  'so is a figure that is no number');
select is(pg_temp.why(pg_temp.preview('{}', '{"created_by": null}')), 'invalid_input:body',
  'and a column the form does not hold');
select is(pg_temp.why(pg_temp.preview('{}', '{"frozen_fuel_price_id": 999999}')),
  'invalid_input:frozen_fuel_price_id', 'and a frozen price that was never approved');
select is(pg_temp.why(pg_temp.preview('{"km": 0}')), 'invalid_input:km', 'the sample''s distance is bounded');
select is(pg_temp.why(pg_temp.preview('{"per_100km": "NaN"}')), 'invalid_input:per_100km', 'its consumption too');
select is(pg_temp.why(pg_temp.preview('{"passengers": 5}')), 'invalid_input:passengers', 'and its seats');
select is(pg_temp.why(pg_temp.preview('{"time": "25:00"}')), 'invalid_input:time', 'and its time');
select is(pg_temp.why(pg_temp.preview('{"energy": "gas"}')), 'invalid_input:energy', 'and its energy');
select is(pg_temp.why(pg_temp.preview('{"note": 1}')), 'invalid_input:sample', 'no other key is read');

-- Only an admin (the matrix file proves every other persona).
select is(pg_temp.preview(p_code => 'MOD') ->> 'message', 'forbidden', 'a moderator is refused');
update public.app_settings set value = '1' where key = 'limits.price_previews_per_10min';
delete from private.rate_limit_counters;
select pg_temp.preview();
select is(pg_temp.preview() ->> 'message', 'rate_limited', 'and the calls are limited');

select * from finish();
rollback;
