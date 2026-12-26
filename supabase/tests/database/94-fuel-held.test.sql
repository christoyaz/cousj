-- B69, extra X3: a fetched table that jumps past the 20 % bound waits for an admin (x3-pricing-impact §2.1, 06 §9.12).
-- Every price, date and hash here is made up; everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(35);
set local search_path = "$user", public, extensions;

create function pg_temp.run_as(p_code text, p_sql text, p_aal2 boolean default true) returns jsonb
language plpgsql as $$
declare
  v jsonb;
  v_message text;
begin
  begin
    perform tests.authenticate_as(p_code, false, false);
    execute p_sql into v;
  exception when others then
    get stacked diagnostics v_message = message_text;
    v := jsonb_build_object('message', v_message);
  end;
  perform pg_catalog.set_config('role', 'postgres', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
  return v;
end;
$$;
create function pg_temp.ingest(p_day date, p95 bigint, p98 bigint, p_diesel bigint, p_hash text default 'c') returns text
language sql volatile as $$
  select concat_ws(':', r ->> 'outcome', r ->> 'check', r ->> 'new')
  from svc.ingest_fuel_price(p_day, p95, p98, p_diesel, repeat(p_hash, 64), '2027-03-20 09:00+00') as r
$$;
create function pg_temp.rows_of(p_day date) returns text
language sql stable as $$
  select coalesce(string_agg(concat_ws(' ', f.grade, f.status), ', ' order by f.grade, f.id), 'none')
  from public.fuel_prices as f where f.effective_on = p_day
$$;
create function pg_temp.held(p_day date) returns bigint
language sql stable as $$
  select min(f.id) from public.fuel_prices as f where f.effective_on = p_day and f.status = 'pending'
$$;
create function pg_temp.approve(p_id bigint, p_as text default 'ADM', p_reason text default 'Matches the published page')
  returns jsonb language sql as $$
  select pg_temp.run_as(p_as, format('select public.admin_approve_fuel_price(%L::bigint, %L)', p_id, p_reason))
$$;
create function pg_temp.reject(p_id bigint) returns jsonb language sql as $$
  select pg_temp.run_as('ADM', format('select public.admin_reject_fuel_price(%L::bigint, %L)', p_id,
    'Not what the page says'))
$$;
create function pg_temp.list(p_as text default 'ADM') returns jsonb language sql as $$
  select pg_temp.run_as(p_as, 'select public.admin_list_fuel_prices()')
$$;

-- The price in force.
select is(pg_temp.ingest('2027-03-01', 1200000, 1210000, 1100000, 'a'), 'approved:true', 'a first table applies');
-- Exactly 20 % is not past the bound.
select is(pg_temp.ingest('2027-03-02', 1440000, 1452000, 1100000, 'b'), 'approved:true', '20 % still applies');

select is(pg_temp.ingest('2027-03-09', 1728001, 1740000, 1200000), 'held:true', 'past 20 % on one grade is held');
select is(pg_temp.rows_of('2027-03-09'), 'ron95 pending, ron98 pending, diesel pending', 'the whole table waits');
select is(pg_temp.rows_of('2027-03-02'), 'ron95 approved, ron98 approved, diesel approved', 'the last price stays');
select ok((select bool_and('jump_over_bound' = any (notes) and decided_at is null) from public.fuel_prices
  where effective_on = '2027-03-09'), 'noted, and undecided');
select is((select notes from public.fuel_prices where effective_on = '2027-03-09' and grade = 'diesel'),
  array['single_source', 'no_decision_number', 'delta_gt_5pct', 'diesel_gt_25pct', 'jump_over_bound'],
  'each grade has its own soft notes');
select is((select count(*)::int from private.audit_log where action = 'fuel_price.hold'), 1, 'the hold is audited');
select ok(exists (select 1 from public.notifications where type = 'staff.fuel_price_failed'), 'the admins are told');
select is(pg_temp.ingest('2027-03-09', 1728001, 1740000, 1200000), 'unchanged:false', 'the next read says nothing new');

select is(pg_temp.approve(pg_temp.held('2027-03-09'), 'MOD') ->> 'message', 'forbidden', 'not a moderator');
select is(pg_temp.approve(pg_temp.held('2027-03-09'), 'ADM', 'short') ->> 'message', 'reason_required', 'a reason');
select is(pg_temp.approve(-1) ->> 'message', 'not_found', 'no such row');
select is(pg_temp.list('MOD') ->> 'message', 'forbidden', 'a moderator does not read the list');
select is((select count(*)::int from jsonb_array_elements(pg_temp.list() -> 'held') as r where r ->> 'effective_on' = '2027-03-09'),
  3, 'the list shows the held table');
select is((select r ->> 'change_pct' from jsonb_array_elements(pg_temp.list() -> 'held') as r
  where r ->> 'effective_on' = '2027-03-09' and r ->> 'grade' = 'ron95'), '20.0', 'with its change against the price before');
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.list() -> 'rows') as r where r ->> 'status' = 'pending'),
  'and not again among the rows');
-- Stale is about the price in force (dated 2027 here), not about when the page was last read.
select is(pg_temp.list() -> 'health' ->> 'stale', 'false', 'a price dated within 7 days is up to date');
select ok((pg_temp.list() -> 'health' ->> 'last_good_at') is not null, 'the last good read is known');

select is(pg_temp.approve(pg_temp.held('2027-03-09')) ->> 'status', 'approved', 'an admin applies it');
select is(pg_temp.rows_of('2027-03-09'), 'ron95 approved, ron98 approved, diesel approved', 'all three grades');
select is(pg_temp.rows_of('2027-03-02'), 'ron95 superseded, ron98 superseded, diesel superseded', 'the old one goes');
select is((select count(*)::int from private.audit_log where action = 'fuel_price.approve'), 1, 'one audit row');
select is(pg_temp.approve((select min(id) from public.fuel_prices where effective_on = '2027-03-09')) ->> 'message',
  'invalid_state', 'a decided row is decided');

-- Held, then a newer table applies: the old one may no longer be applied.
select is(pg_temp.ingest('2027-03-10', 2100000, 2120000, 1500000, 'd'), 'held:true', 'another jump');
select is(pg_temp.ingest('2027-03-11', 1730000, 1745000, 1210000, 'e'), 'approved:true', 'then a passing table');
select is(pg_temp.approve(pg_temp.held('2027-03-10')) ->> 'message', 'stale_price', 'older than the price in force');
select is(pg_temp.reject(pg_temp.held('2027-03-10')) ->> 'status', 'rejected', 'but it can be refused');
select is(pg_temp.rows_of('2027-03-10'), 'ron95 rejected, ron98 rejected, diesel rejected', 'the whole table');
select is(pg_temp.rows_of('2027-03-11'), 'ron95 approved, ron98 approved, diesel approved', 'the price stays');
select is((select count(*)::int from private.audit_log where action = 'fuel_price.reject' and actor_id is not null), 1,
  'the refusal is audited under the admin');
select is(pg_temp.ingest('2027-03-10', 2100000, 2120000, 1500000, 'd'), 'unchanged:false', 'a refused table stays refused');

update public.fuel_prices set status = 'superseded' where grade = 'ron95' and status = 'approved';
select is(pg_temp.list() -> 'health' ->> 'stale', 'true', 'no recent price in force is stale, however fresh the last read');

-- A grade entered after the hold: the table may no longer make sense against it.
select is(pg_temp.ingest('2027-03-12', 2100000, 2120000, 1500000, '9'), 'held:true', 'a jump once more');
update public.fuel_prices set status = 'rejected', decided_at = now(), reason = 'Fixture row.'
  where effective_on = '2027-03-12' and grade = 'ron98';
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron98', 2050000, '2027-03-12', 'admin', 'https://prices.example.test/a', repeat('9', 64), 'approved', now(),
  'Fixture row.');
select is(pg_temp.approve(pg_temp.held('2027-03-12')) ->> 'message', 'fuel_price_invalid', '95 would be above 98');

select * from finish();
rollback;
