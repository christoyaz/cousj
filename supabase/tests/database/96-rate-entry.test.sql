-- B69, extra X3: an admin types the electricity price of a month and the exchange rate of a day, and reads their
-- history (design 04 §7.7.2 and §7.7.3, 06 §9.12; x3-pricing-impact §2.1). Every figure and date here is made up;
-- everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(36);
set local search_path = "$user", public, extensions;

create function pg_temp.d(p_days int) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_days $$;
create function pg_temp.m(p_months int) returns date
language sql stable as $$
  select (date_trunc('month', (now() at time zone 'Asia/Beirut')) + make_interval(months => p_months))::date
$$;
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
create function pg_temp.power(p_month date, p_price bigint, p_tier text default 'urban_below_700m',
  p_url text default 'https://prices.example.test/e', p_reason text default 'The month was published') returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_set_electricity_price(%L::date, %L::public.electricity_tier, %L::bigint, %L, %L)',
    p_month, p_tier, p_price, p_url, p_reason))
$$;
create function pg_temp.fx(p_rate numeric, p_day date, p_url text default 'https://rates.example.test/r',
  p_reason text default 'The rate was published') returns jsonb
language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_set_fx_rate(%L::numeric, %L::date, %L, %L)',
    p_rate, p_day, p_url, p_reason))
$$;
create function pg_temp.why(p jsonb) returns text
language sql immutable as $$
  select (p ->> 'message') || ':' || coalesce(nullif(p ->> 'detail', '')::jsonb ->> 'field', '')
$$;

-- Electricity.
select is(pg_temp.power(pg_temp.m(-30), 20000) ? 'id', true, 'an admin enters a month');
select results_eq($$select tier::text, price_lbp_per_kwh, status::text, reason,
    decided_by = (select user_id from tests.personas where code = 'ADM')
    from public.electricity_prices where period_month = pg_temp.m(-30)$$,
  $$values ('urban_below_700m', 20000::bigint, 'approved', 'The month was published', true)$$,
  'approved at once, under the admin''s name');
select pg_temp.power(pg_temp.m(-30), 21000);
select results_eq($$select price_lbp_per_kwh, status::text from public.electricity_prices
    where period_month = pg_temp.m(-30) order by id$$,
  $$values (20000::bigint, 'superseded'), (21000, 'approved')$$, 'a correction supersedes that month and tier');
select is(pg_temp.power(pg_temp.m(-30), 25000, 'rural_above_700m') ? 'id', true, 'the other tier is its own row');
select is((select count(*)::int from public.electricity_prices
    where period_month = pg_temp.m(-30) and status = 'approved'), 2, 'and leaves the first tier''s in force');
select is(pg_temp.power(pg_temp.m(0), 22000) ? 'id', true, 'the current month is accepted');
select is(pg_temp.why(pg_temp.power(pg_temp.m(1), 22000)), 'invalid_input:period_month', 'next month is refused');
select is(pg_temp.why(pg_temp.power(pg_temp.m(-30) + 1, 22000)), 'invalid_input:period_month', 'not a first day');
select is(pg_temp.why(pg_temp.power(date '2019-12-01', 22000)), 'invalid_input:period_month', 'long past');
select is(pg_temp.why(pg_temp.power(pg_temp.m(-1), 999)), 'invalid_input:price_lbp_per_kwh', 'too low');
select is(pg_temp.why(pg_temp.power(pg_temp.m(-1), 500001)), 'invalid_input:price_lbp_per_kwh', 'too high');
select is(pg_temp.why(pg_temp.power(pg_temp.m(-1), 22000, 'urban_below_700m', 'http://prices.example.test/e')),
  'invalid_input:source_url', 'https only');
select is(pg_temp.why(pg_temp.power(pg_temp.m(-1), 22000, p_reason => 'short')), 'reason_required:', 'a reason');
select is((select count(*)::int from private.audit_log where action = 'electricity_price.set'), 4,
  'one audit row for each entry, none for a refusal');
select results_eq($$select diff ->> 'tier', diff ->> 'price_lbp_per_kwh' from private.audit_log
    where action = 'electricity_price.set' order by id desc limit 1$$,
  $$values ('urban_below_700m', '22000')$$, 'what was entered');

-- A correction touches its own period only, and a tier is needed.
select pg_temp.power(pg_temp.m(-31), 19000);
select is((select status::text from public.electricity_prices
    where period_month = pg_temp.m(0) and tier = 'urban_below_700m'), 'approved',
  'a late entry of an older month leaves the newer one in force');
select is(pg_temp.why(pg_temp.run_as('ADM', format(
    'select public.admin_set_electricity_price(%L::date, null, 20000, %L, %L)',
    pg_temp.m(-1), 'https://prices.example.test/e', 'The month was published'))),
  'invalid_input:tier', 'a tier is needed');

-- The list: newest month first, every status, the decider by name.
create temp table listed as
  select pg_temp.run_as('ADM', 'select public.admin_list_electricity_prices()') as answer;
select is((select answer #>> '{rows,0,period_month}' from listed), pg_temp.m(0)::text, 'the newest month is first');
select is((select jsonb_array_length(answer -> 'rows') from listed),
  (select count(*)::int from public.electricity_prices), 'every row, whatever its status');
select ok((select (answer #> '{rows,0}') ?& array['id', 'tier', 'period_month', 'price_lbp_per_kwh', 'source_url',
    'status', 'decided_by_name', 'reason', 'created_at'] from listed), 'with what the page shows');
select isnt((select answer #>> '{rows,0,decided_by_name}' from listed), null, 'the decider by name');

-- Exchange rate.
select is(pg_temp.fx(89500, pg_temp.d(-700)) ? 'id', true, 'an admin enters a rate');
select pg_temp.fx(89750.25, pg_temp.d(-700));
select results_eq($$select rate_lbp_per_usd, status::text from public.fx_rates
    where effective_on = pg_temp.d(-700) order by id$$,
  $$values (89500.00::numeric(12,2), 'superseded'), (89750.25, 'approved')$$, 'a correction supersedes that day');
select is(pg_temp.fx(90000, pg_temp.d(0)) ? 'id', true, 'today is accepted');
select is(pg_temp.why(pg_temp.fx(90000, pg_temp.d(1))), 'invalid_input:effective_on', 'tomorrow is refused');
select is(pg_temp.why(pg_temp.fx(90000, date '2019-12-31')), 'invalid_input:effective_on', 'long past');
select is(pg_temp.why(pg_temp.fx(999.99, pg_temp.d(-1))), 'invalid_input:rate', 'too low');
select is(pg_temp.why(pg_temp.fx(1000000.01, pg_temp.d(-1))), 'invalid_input:rate', 'too high');
select is(pg_temp.why(pg_temp.fx(90000.001, pg_temp.d(-1))), 'invalid_input:rate', 'two decimals at most');
select is(pg_temp.why(pg_temp.fx('NaN', pg_temp.d(-1))), 'invalid_input:rate', 'a number');
select is(pg_temp.why(pg_temp.fx(90000, pg_temp.d(-1), 'https://a@rates.example.test/r')),
  'invalid_input:source_url', 'no user name in the address');
select is((select count(*)::int from private.audit_log where action = 'fx_rate.set'), 3,
  'one audit row for each entry, none for a refusal');
select pg_temp.fx(88000, pg_temp.d(-701));
select is((select status::text from public.fx_rates where effective_on = pg_temp.d(0)), 'approved',
  'a late entry of an older day leaves the newer rate in force');
select is(pg_temp.run_as('ADM', 'select public.admin_list_fx_rates()') #>> '{rows,0,effective_on}',
  pg_temp.d(0)::text, 'the rates, newest first');

-- Admins with MFA only.
select is(pg_temp.run_as('MOD', 'select public.admin_list_fx_rates()') ->> 'message', 'forbidden', 'not a moderator');
select is(pg_temp.run_as('MOD', 'select public.admin_list_electricity_prices()') ->> 'message', 'forbidden',
  'not a moderator');

select * from finish();
rollback;
