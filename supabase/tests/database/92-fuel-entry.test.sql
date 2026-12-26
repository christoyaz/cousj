-- B69, extra X3: an admin types a fuel price when the page gives none or is wrong (design 04 §7.7.1 RPCs,
-- 06 §9.12 "Manual entry"; x3-pricing-impact §2.1). Every price and date here is made up; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(29);
set local search_path = "$user", public, extensions;

create function pg_temp.d(p_days int) returns date
language sql stable as $$ select (now() at time zone 'Asia/Beirut')::date + p_days $$;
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
create function pg_temp.enter(p_grade text, p_price bigint, p_day date, p_url text default 'https://prices.example.test/a',
  p_no text default null, p_reason text default 'The page was down today', p_as text default 'ADM') returns jsonb
language sql as $$
  select pg_temp.run_as(p_as, format('select public.admin_enter_fuel_price(%L::public.fuel_grade, %L::bigint, %L::date, %L, %L, %L)',
    p_grade, p_price, p_day, p_url, p_no, p_reason))
$$;
-- "message:check" of a refusal, the check from detail's "check" or "field:rule".
create function pg_temp.why(p jsonb) returns text
language sql immutable as $$
  select (p ->> 'message') || ':' || coalesce(nullif(p ->> 'detail', '')::jsonb ->> 'check',
    nullif(p ->> 'detail', '')::jsonb ->> 'field', '')
$$;

-- The fixtures hold one ron95 row of each status, of January 2025; only the admin's rows are read back.

select is(pg_temp.enter('ron95', 2000000, pg_temp.d(-7), p_no => '42/2026') ? 'id', true, 'an admin enters a price');
select results_eq($$select grade::text, price_lbp_per_20l, source::text, status::text, decision_no, reason,
    decided_at is not null, decided_by = (select user_id from tests.personas where code = 'ADM')
    from public.fuel_prices where source = 'admin'$$,
  $$values ('ron95', 2000000::bigint, 'admin', 'approved', '42/2026', 'The page was down today', true, true)$$,
  'approved at once, under the admin''s name, with the reason');
select is((select count(*)::int from private.audit_log where action = 'fuel_price.enter'), 1, 'one audit row');
select results_eq($$select diff ->> 'grade', diff ->> 'effective_on', reason from private.audit_log
    where action = 'fuel_price.enter'$$,
  format($$values ('ron95', %L, 'The page was down today')$$, pg_temp.d(-7)::text), 'what and why');

-- A correction of the same date keeps the old row, superseded; twice over.
select pg_temp.enter('ron95', 2010000, pg_temp.d(-7));
select pg_temp.enter('ron95', 2020000, pg_temp.d(-7));
select results_eq($$select price_lbp_per_20l, status::text from public.fuel_prices where source = 'admin' order by id$$,
  $$values (2000000::bigint, 'superseded'), (2010000, 'superseded'), (2020000, 'approved')$$,
  'each correction supersedes the approved row of that grade and date');
-- A past date older than the newest approved one is the point of the call.
select is(pg_temp.enter('ron95', 1900000, pg_temp.d(-60)) ? 'id', true, 'an older date is accepted');
-- And no jump bound: a person typed it.
select is(pg_temp.enter('ron95', 2900000, pg_temp.d(-1)) ? 'id', true, 'a large change is accepted');

select is(pg_temp.why(pg_temp.enter('ron95', 499999, pg_temp.d(-1))), 'fuel_price_invalid:price_range', 'too low');
select is(pg_temp.why(pg_temp.enter('ron95', 10000001, pg_temp.d(-1))), 'fuel_price_invalid:price_range', 'too high');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(1))), 'fuel_price_invalid:future_date', 'tomorrow');
select is(pg_temp.why(pg_temp.enter('ron98', 2899999, pg_temp.d(-1))), 'fuel_price_invalid:ron98_below_ron95',
  '98 below the latest 95');
select is(pg_temp.enter('ron98', 2950000, pg_temp.d(-1)) ? 'id', true, '98 above it');
select is(pg_temp.why(pg_temp.enter('ron95', 2950001, pg_temp.d(-1))), 'fuel_price_invalid:ron98_below_ron95',
  '95 above the latest 98');
select is(pg_temp.why(pg_temp.enter('diesel', 1400000, pg_temp.d(-1))), 'fuel_price_invalid:diesel_ratio',
  'diesel more than half away from 95');

select is(pg_temp.why(pg_temp.enter(null, 2000000, pg_temp.d(-1))), 'invalid_input:grade', 'a grade is needed');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, null)), 'invalid_input:effective_on', 'a date is needed');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(-1), 'http://prices.example.test/a')),
  'invalid_input:source_url', 'the source must be https');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(-1), p_no => repeat('x', 41))),
  'invalid_input:decision_no', 'a decision number of 41 characters');
-- Members read the address and the decision number, and a price row is never edited (the status-only trigger).
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(-1), 'https://someone@prices.example.test/a')),
  'invalid_input:source_url', 'no user name in the address');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(-1), 'https://prices.example.test/a' || chr(8238))),
  'invalid_input:source_url', 'no control characters in the address');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, pg_temp.d(-1), p_no => 'someone@cousj.test')),
  'invalid_input:decision_no', 'no e-mail address as a decision number');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, '-infinity')), 'invalid_input:effective_on', 'a real date');
select is(pg_temp.why(pg_temp.enter('ron95', 2000000, '2019-12-31')), 'invalid_input:effective_on', 'not before 2020');
select is(pg_temp.enter('ron95', 2900000, pg_temp.d(-1), p_reason => 'short') ->> 'message', 'reason_required',
  'a reason is needed');
select is(pg_temp.enter('ron95', 2900000, pg_temp.d(-1), p_as => 'MOD') ->> 'message', 'forbidden', 'not a moderator');
select is(pg_temp.enter('ron95', 2900000, pg_temp.d(-1), p_as => 'U-DRV') ->> 'message', 'forbidden', 'not a member');
select is(has_function_privilege('anon', 'public.admin_enter_fuel_price(public.fuel_grade,bigint,date,text,text,text)',
  'execute'), false, 'anon may not call it');
select is(has_function_privilege('authenticated', 'private.fuel_price_check(date,bigint,bigint,bigint,date)',
  'execute'), false, 'the shared check is internal');
select is((select count(*)::int from private.audit_log where action = 'fuel_price.enter'), 6,
  'a refused entry writes nothing');
select * from finish();
rollback;
