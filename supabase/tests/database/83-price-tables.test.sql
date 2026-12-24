-- B69 part 1, the price tables of extra X3 (design 02 §6.11.3 to §6.11.5, §9; 04 §7.7): fuel_prices, electricity_prices
-- and fx_rates. The CHECKs, the status-only trigger, the grants and the seeded reference rows. Who reads which row is
-- the generated matrix (supabase/tests/rls/public.fuel_prices and the two others). Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(83);
set local search_path = "$user", public, extensions;

-- Runs one statement as the owner in a subtransaction that is always rolled back: 'ok', or the SQLSTATE.
create function pg_temp.state(p_sql text) returns text
language plpgsql as $$
declare
  v_state text;
begin
  begin
    execute p_sql;
    raise exception using errcode = 'P0U01', message = 'undo';
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
  end;
  return case when v_state = 'P0U01' then 'ok' else v_state end;
end;
$$;

-- One insert whose columns are the valid defaults of the table with p_over on top (a JSON null clears a column).
create function pg_temp.ins(p_table text, p_over jsonb) returns text
language plpgsql as $$
declare
  v_row jsonb := case p_table
    when 'fuel_prices' then '{"grade": "ron95", "price_lbp_per_20l": 2845000, "effective_on": "2025-06-03",
      "source": "ipt", "source_url": "https://prices.example.test/x"}'::jsonb
      || jsonb_build_object('raw_sha256', repeat('b', 64))
    when 'electricity_prices' then '{"tier": "urban_below_700m", "period_month": "2025-06-01",
      "price_lbp_per_kwh": 48241, "source_url": "https://prices.example.test/x", "reason": "A test row."}'::jsonb
    else '{"rate_lbp_per_usd": 89500, "effective_on": "2025-06-03", "source_url": "https://prices.example.test/x"}'::jsonb
  end || p_over;
  v_cols text;
begin
  select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v_row) as k;
  return pg_temp.state(format(
    'insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, %3$L)',
    p_table, v_cols, v_row));
end;
$$;

-- 1. The enums (02 §4)
select is(enum_range(null::public.fuel_grade)::text[], array['ron95', 'ron98', 'diesel'], 'fuel_grade');
select is(enum_range(null::public.price_status)::text[], array['pending', 'approved', 'rejected', 'superseded'],
  'price_status');
select is(enum_range(null::public.price_source)::text[], array['ipt', 'ministry', 'news', 'admin'], 'price_source');
select is(enum_range(null::public.electricity_tier)::text[], array['urban_below_700m', 'rural_above_700m'],
  'electricity_tier');

-- 2. The defaults and the generated price per litre
select is((select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'fuel_prices' and column_name = 'status'),
  '''pending''::price_status', 'a fuel price waits by default');
select is((select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'electricity_prices' and column_name = 'status'),
  '''approved''::price_status', 'an electricity price is an admin''s entry: approved by default');
select is((select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'fx_rates' and column_name = 'status'),
  '''pending''::price_status', 'an exchange rate waits by default');
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256)
values ('ron98', 2845000, '2025-06-03', 'ipt', 'https://prices.example.test/x', repeat('b', 64));
select is((select price_lbp_per_l from public.fuel_prices where grade = 'ron98' and effective_on = '2025-06-03'),
  142250::bigint, '2,845,000 LBP per 20 L is 142,250 LBP per litre (04 §7.8)');

-- 3. The CHECKs of fuel_prices
select is(pg_temp.ins('fuel_prices', '{}'), 'ok', 'a valid fuel row');
select is(pg_temp.ins('fuel_prices', '{"price_lbp_per_20l": 500000}'), 'ok', 'the lowest price');
select is(pg_temp.ins('fuel_prices', '{"price_lbp_per_20l": 10000000}'), 'ok', 'the highest price');
select is(pg_temp.ins('fuel_prices', '{"price_lbp_per_20l": 499999}'), '23514', 'a price under the range');
select is(pg_temp.ins('fuel_prices', '{"price_lbp_per_20l": 10000001}'), '23514', 'a price over the range');
select is(pg_temp.ins('fuel_prices', '{"price_lbp_per_20l": 143300}'), '23514',
  'the real typo of 15 Dec 2025, a digit missing (04 §7.7.1 step 9)');
select is(pg_temp.ins('fuel_prices', '{"raw_sha256": "ABC"}'), '23514', 'a hash that is not a sha256');
select is(pg_temp.ins('fuel_prices', '{"raw_sha256": null}'), '23502', 'no hash');
select is(pg_temp.ins('fuel_prices', '{"source_url": "javascript:alert(1)"}'), '23514', 'a source that is not https');
select is(pg_temp.ins('fuel_prices', '{"cross_checks": {}}'), '23514', 'cross_checks is a list');
select is(pg_temp.ins('fuel_prices', '{"source": "admin"}'), '23514', 'a manual entry needs a reason');
select is(pg_temp.ins('fuel_prices', '{"source": "admin", "reason": "The page is down."}'), 'ok', 'and has one');
select is(pg_temp.ins('fuel_prices', '{"status": "rejected", "decided_at": "2025-06-03T08:00:00Z"}'), '23514',
  'a refusal needs a reason');
select is(pg_temp.ins('fuel_prices', '{"status": "approved"}'), '23514', 'an approved row has its decision time');
select is(pg_temp.ins('fuel_prices', '{"decided_at": "2025-06-03T08:00:00Z"}'), '23514', 'a waiting row has none');

-- 4. The CHECKs of the two others
select is(pg_temp.ins('electricity_prices', '{}'), 'ok', 'a valid electricity row');
select is(pg_temp.ins('electricity_prices', '{"period_month": "2025-06-02"}'), '23514', 'not the first of the month');
select is(pg_temp.ins('electricity_prices', '{"price_lbp_per_kwh": 999}'), '23514', 'a tariff under the range');
select is(pg_temp.ins('electricity_prices', '{"price_lbp_per_kwh": 500001}'), '23514', 'a tariff over the range');
select is(pg_temp.ins('electricity_prices', '{"reason": null}'), '23502', 'no reason');
select is(pg_temp.ins('electricity_prices', '{"source_url": "http://prices.example.test"}'), '23514', 'not https');
select is(pg_temp.ins('fx_rates', '{}'), 'ok', 'a valid exchange rate');
select is(pg_temp.ins('fx_rates', '{"rate_lbp_per_usd": 999.99}'), '23514', 'a rate under the range');
select is(pg_temp.ins('fx_rates', '{"rate_lbp_per_usd": 1000000.01}'), '23514', 'a rate over the range');
select is(pg_temp.ins('fx_rates', '{"source_url": "http://prices.example.test"}'), '23514', 'not https');

-- The CHECKs on the free texts: the length and the control characters of private.is_clean_text
select is(pg_temp.ins('fuel_prices', jsonb_build_object('decision_no', repeat('1', 40))), 'ok',
  'a decision number of 40 characters');
select is(pg_temp.ins('fuel_prices', jsonb_build_object('decision_no', repeat('1', 41))), '23514',
  'fuel_prices_decision_no_chk: 41 characters');
select is(pg_temp.ins('fuel_prices', '{"decision_no": "12\t3"}'), '23514', 'fuel_prices_decision_no_chk: a tab');
select is(pg_temp.ins(t, jsonb_build_object('reason', repeat('r', 500))), 'ok', t || ': a reason of 500 characters')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;
select is(pg_temp.ins(t, jsonb_build_object('reason', repeat('r', 501))), '23514', t || '_reason_chk: 501 characters')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;
select is(pg_temp.ins(t, '{"reason": ""}'), '23514', t || '_reason_chk: an empty reason')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;

-- 5. One price in force per day (the fixtures hold an approved row on each of these dates)
select is(pg_temp.ins('fuel_prices', '{"effective_on": "2025-01-14"}'), '23505', 'the same table twice from one source');
select is(pg_temp.ins('fuel_prices', '{"effective_on": "2025-01-14", "source": "news", "status": "approved",
  "decided_at": "2025-01-14T08:00:00Z"}'), '23505', 'a second approved fuel price of one day');
select is(pg_temp.ins('fuel_prices', '{"effective_on": "2025-01-14", "source": "news"}'), 'ok', 'a waiting one may stand by');
select is(pg_temp.ins('electricity_prices', '{"period_month": "2025-02-01"}'), '23505', 'a second tariff of one month');
select is(pg_temp.ins('fx_rates', '{"effective_on": "2025-02-01", "status": "approved"}'), '23505',
  'a second approved rate of one day');

-- 6. Status-only (02 §6.11.3, §9): the owner itself cannot change a price, go back or remove a row
create function pg_temp.move(p_table text, p_from text, p_to text) returns text
language sql as $$
  select pg_temp.state(format(
    'update public.%I set status = %L, reason = ''A test decision.''%s where status = %L and reason = ''Fixture row.''',
    p_table, p_to, case when p_table = 'fuel_prices' then ', decided_at = now()' else '' end, p_from))
$$;
create function pg_temp.edges(p_table text) returns text[]
language sql as $$
  select array_agg(f || '>' || t order by f, t)
  from unnest(enum_range(null::public.price_status)::text[]) as f,
    unnest(enum_range(null::public.price_status)::text[]) as t
  where f <> t and pg_temp.move(p_table, f, t) = 'ok'
$$;
select is(pg_temp.edges(t), array['approved>superseded', 'pending>approved', 'pending>rejected'],
  t || ': the three edges of 02 §9 and no other')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;
select is(pg_temp.move('fuel_prices', 'rejected', 'approved'), 'PT409', 'a refused price never comes back (invalid_state)');
select is(pg_temp.state('update public.fuel_prices set price_lbp_per_20l = 1100001 where status = ''approved'''), 'PT403',
  'an approved fuel price cannot be changed');
select is(pg_temp.state('update public.fuel_prices set price_lbp_per_20l = 1100001 where status = ''pending'''), 'PT403',
  'nor a waiting one: what is approved is what was read');
select is(pg_temp.state('update public.fuel_prices set cross_checks = ''[1]'' where status = ''pending'''), 'PT403',
  'nor its cross-checks');
select is(pg_temp.state('update public.electricity_prices set price_lbp_per_kwh = 40001'), 'PT403', 'nor a tariff');
select is(pg_temp.state('update public.fx_rates set rate_lbp_per_usd = 90001'), 'PT403', 'nor a rate');
-- cascade: pricing_settings refers to fuel_prices (B69 part 2), and a plain truncate stops at that key (0A000) before any
-- trigger. Its own trigger refuses the cascade too, so each table's own one is named below.
select is(pg_temp.state(format(o, t)), 'PT403', format(o || ' is refused', t))
from unnest(array['delete from public.%I', 'truncate public.%I cascade']) as o,
  unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;
select trigger_is('public', t, t || '_no_truncate', 'private', 'price_status_only', t || ': its own truncate guard')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;

-- Every column outside the decision's, read from the catalogue so that a column added later is covered too: an update
-- that gives it another value is refused. A type with no other value here raises, which also fails the test.
create function pg_temp.changeable(p_table text) returns table (column_name text, state text)
language sql as $$
  select a.attname::text, pg_temp.state(format(
    'update public.%I set %I = %s where id = (select min(id) from public.%I)', p_table, a.attname,
    case
      when a.attidentity <> '' then 'default'
      when y.typtype = 'e' then format(
        '(select e from unnest(enum_range(null::%s)) as e where e is distinct from %I limit 1)',
        format_type(a.atttypid, null), a.attname)
      when y.typname in ('int2', 'int4', 'int8', 'numeric') then format('coalesce(%I, 0) + 1', a.attname)
      when y.typname = 'date' then format('coalesce(%I, date ''2000-01-01'') + 1', a.attname)
      when y.typname = 'timestamptz' then
        format('coalesce(%I, timestamptz ''2000-01-01Z'') + interval ''1 second''', a.attname)
      when y.typname in ('text', '_text') then format('coalesce(%I || %L, %L)', a.attname,
        case y.typname when 'text' then 'x' else '{x}' end, case y.typname when 'text' then 'x' else '{x}' end)
      when y.typname = 'jsonb' then '''["changed"]'''
      else 'no_test_value_for_this_type'
    end, p_table))
  from pg_attribute as a join pg_type as y on y.oid = a.atttypid
  where a.attrelid = format('public.%I', p_table)::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('status', 'decided_by', 'decided_at', 'reason', 'price_lbp_per_l')
$$;
select is_empty(format($$select * from pg_temp.changeable(%L) where state <> 'PT403'$$, t),
  t || ': every column outside the decision''s is refused (PT403)')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;
select cmp_ok((select count(*) from pg_temp.changeable(t)), '>=', 5::bigint, t || ': the loop saw its columns')
from unnest(array['fuel_prices', 'electricity_prices', 'fx_rates']) as t;

-- 7. Deleting the admin who decided leaves the price, without their id
update public.fx_rates set decided_by = (select p.user_id from tests.personas as p where p.code = 'U-NEW')
where status = 'approved' and reason = 'Fixture row.';
select is(pg_temp.state($$delete from public.profiles where id = (select user_id from tests.personas where code = 'U-NEW')$$),
  'ok', 'a profile that decided a price can be deleted (set null)');

-- And on each table the row stays, with decided_by null
update public.fuel_prices set decided_by = (select user_id from tests.personas where code = 'U-NEW');
update public.electricity_prices set decided_by = (select user_id from tests.personas where code = 'U-NEW');
update public.fx_rates set decided_by = (select user_id from tests.personas where code = 'U-NEW');
create temporary table decided as
  select 'fuel_prices' as t, id from public.fuel_prices where decided_by is not null
  union all select 'electricity_prices', id from public.electricity_prices where decided_by is not null
  union all select 'fx_rates', id from public.fx_rates where decided_by is not null;
select lives_ok($$delete from public.profiles where id = (select user_id from tests.personas where code = 'U-NEW')$$,
  'the admin who decided prices of all three tables is deleted');
select ok(count(*) > 0 and count(*) = count(p.id) and count(p.decided_by) = 0,
  'fuel_prices: decided_by is null, the rows stay')
from decided as d left join public.fuel_prices as p on p.id = d.id where d.t = 'fuel_prices';
select ok(count(*) > 0 and count(*) = count(p.id) and count(p.decided_by) = 0,
  'electricity_prices: decided_by is null, the rows stay')
from decided as d left join public.electricity_prices as p on p.id = d.id where d.t = 'electricity_prices';
select ok(count(*) > 0 and count(*) = count(p.id) and count(p.decided_by) = 0,
  'fx_rates: decided_by is null, the rows stay')
from decided as d left join public.fx_rates as p on p.id = d.id where d.t = 'fx_rates';

-- 8. The seeded reference rows (04 §7.7.2, §7.7.3): their values and dated sources, as the design gives them
select results_eq(
  $$select tier::text, period_month, price_lbp_per_kwh, status::text from public.electricity_prices
    where reason <> 'Fixture row.' order by price_lbp_per_kwh$$,
  $$values ('urban_below_700m', '2026-08-01'::date, 48241::bigint, 'approved'),
    ('rural_above_700m', '2026-08-01'::date, 53065::bigint, 'approved')$$,
  'the generator tariff of August 2026, both tiers');
select results_eq(
  $$select rate_lbp_per_usd, effective_on, status::text from public.fx_rates where reason <> 'Fixture row.'$$,
  $$values (89500::numeric, '2024-03-28'::date, 'approved')$$, 'BDL''s official rate since 28 Mar 2024');

select results_eq(
  $$select tier::text, source_url, reason from public.electricity_prices
    where reason <> 'Fixture row.' order by price_lbp_per_kwh$$,
  $$select tier, 'https://www.annahar.com/lebanon/342933/',
      'Official private-generator tariff of August 2026, published 31 Aug 2026 (Annahar).'
    from unnest(array['urban_below_700m', 'rural_above_700m']) as tier$$,
  'the tariff''s source and reason');
select results_eq(
  $$select source_url, reason from public.fx_rates where reason <> 'Fixture row.'$$,
  $$values ('https://www.bdl.gov.lb/CB%20Com/Statistics%20And%20Research/Daily/BDL_DailyExchangeRates.xls',
    'BDL official rate, unchanged since 28 Mar 2024 (BDL daily file read 25 Sep 2026).')$$,
  'the rate''s source and reason');

select * from finish();
rollback;
