-- B69 part 3, extra X3's fuel price ingest (design 04 §7.7.1 steps 4 to 7 and S0-139; 06 §9.12; 08 PR-3):
-- svc.ingest_fuel_price and svc.fuel_fetch_failed. Every price, date and hash here is made up, except the shapes of
-- the two real anomalies of research 11 §1.3 (a missing digit; 98 below 95). Everything rolls back.
begin;
\set cousj_fixtures true
\ir ../fixtures/personas.sql
select plan(71);
set local search_path = "$user", public, extensions;

-- The clock of this file: Wed 6 Jan 2027, 12:00 in Beirut. The fixture's rows are of 2025.
create function pg_temp.at(p_time text) returns timestamptz
language sql stable as $$ select p_time::timestamp at time zone 'Asia/Beirut' $$;

-- A price in force close to the values below (26 Dec 2026: a change past 20 % is held, 94-fuel-held.test.sql).
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron95', 1900000, '2025-01-15', 'ipt', 'https://prices.example.test/fuel', repeat('a', 64), 'approved', now(),
  'Fixture row.');
-- Sets a grade's price in force, so that a table testing another rule is not also a jump.
create function pg_temp.in_force(p_grade public.fuel_grade, p_price bigint) returns void
language sql volatile as $$
  update public.fuel_prices set status = 'superseded' where grade = p_grade and status = 'approved';
  insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
    decided_at, reason)
  values (p_grade, p_price, '2026-12-01', 'admin', 'https://prices.example.test/fuel', repeat('a', 64), 'approved',
    now(), 'Fixture row.');
$$;
create function pg_temp.ingest(p_day date, p95 bigint, p98 bigint, p_diesel bigint, p_now text default '2027-01-06 12:00')
returns text language sql volatile as $$
  select concat_ws(':', r ->> 'outcome', r ->> 'check', r ->> 'new')
  from svc.ingest_fuel_price(p_day, p95, p98, p_diesel, repeat('b', 64), pg_temp.at(p_now)) as r
$$;
create function pg_temp.rows_of(p_day date) returns text
language sql stable as $$
  select coalesce(string_agg(concat_ws(' ', f.grade, f.price_lbp_per_20l, f.source, f.status), ', '
    order by f.grade, f.id), 'none')
  from public.fuel_prices as f where f.effective_on = p_day
$$;
create function pg_temp.alerts() returns integer
language sql stable as $$
  select count(*)::integer from public.notifications as n where n.type = 'staff.fuel_price_failed'
$$;
create function pg_temp.audits(p_action text) returns integer
language sql stable as $$
  select count(*)::integer from private.audit_log as a where a.action = p_action
$$;
create function pg_temp.admins() returns integer
language sql stable as $$
  select count(distinct r.user_id)::integer from public.user_roles as r
  where r.role = 'admin' and private.is_active_member(r.user_id)
$$;
-- U-SUS is made an admin too: a suspended one is not an active member, so gets no alert.
insert into public.user_roles (user_id, role, granted_by, reason)
select p.user_id, 'admin'::public.staff_role, null::uuid, 'deployment bootstrap' from tests.personas as p
where p.code = 'U-SUS';
select ok(pg_temp.admins() > 0, 'the fixture has an active admin to alert');

-- Both calls take the one lock, so that two runs cannot both see the old price. Each is tried in a subtransaction
-- that is rolled back, which frees the lock and undoes the call.
create function pg_temp.locks(p_call text) returns boolean
language plpgsql volatile as $$
declare
  v_held boolean;
begin
  execute p_call;
  select exists (
    select 1 from pg_catalog.pg_locks as l
    where l.locktype = 'advisory' and l.pid = pg_catalog.pg_backend_pid() and l.objsubid = 1
      and (l.classid::bigint << 32 | l.objid::bigint) = pg_catalog.hashtext('public.fuel_prices')::bigint)
  into v_held;
  raise exception 'undo';
exception when raise_exception then
  return v_held;
end;
$$;
select ok(pg_temp.locks($q$select svc.ingest_fuel_price('2027-01-05', 2000000, 2010000, 1900000, repeat('b', 64))$q$),
  'the ingest holds the lock on the price table');
select ok(pg_temp.locks($q$select svc.fuel_fetch_failed('timeout')$q$), 'and so does a failure');

-- A good table applies at once (S0-139), and the grade's price before it is superseded.
select is(pg_temp.ingest('2027-01-05', 2000000, 2010000, 1900000), 'approved:true', 'a table that passes is approved');
select is(pg_temp.rows_of('2027-01-05'),
  'ron95 2000000 ipt approved, ron98 2010000 ipt approved, diesel 1900000 ipt approved', 'one approved row a grade');
select is((select f.status::text from public.fuel_prices as f where f.effective_on = '2025-01-14'), 'superseded',
  'the 95 price that applied before is superseded');
select is((select f.status::text from public.fuel_prices as f where f.effective_on = '2025-01-21'), 'pending',
  'a waiting row is not touched');
select results_eq(
  $$select distinct f.source_url, f.raw_sha256, f.decided_by, f.decided_at, f.fetched_at, f.decision_no, f.reason,
      f.cross_checks from public.fuel_prices as f where f.effective_on = '2027-01-05'$$,
  $$select 'https://www.iptgroup.com.lb/ipt/en/our-stations/fuel-prices'::text, repeat('b', 64), null::uuid,
      pg_temp.at('2027-01-06 12:00'), pg_temp.at('2027-01-06 12:00'), null::text, null::text, '[]'::jsonb$$,
  'each row names its page, its hash and its time, and no person');
select is((select f.notes from public.fuel_prices as f where f.effective_on = '2027-01-05' and f.grade = 'ron95'),
  array['single_source', 'no_decision_number', 'delta_gt_5pct'], 'the soft checks are notes: 95 moved over 5 %');
select is((select f.notes from public.fuel_prices as f where f.effective_on = '2027-01-05' and f.grade = 'ron98'),
  array['single_source', 'no_decision_number'], 'a first price has no change to note');
select is(pg_temp.audits('pricing.fuel_auto_approved'), 3, 'each approval is audited (06 §9.12)');
select results_eq(
  $$select a.actor_id, a.actor_kind::text, a.entity, a.entity_id, a.diff from private.audit_log as a
    where a.action = 'pricing.fuel_auto_approved' and a.diff ->> 'grade' = 'diesel'$$,
  $$select null::uuid, 'system'::text, 'fuel_prices'::text, f.id::text,
      '{"grade": "diesel", "price_lbp_per_20l": 1900000, "effective_on": "2027-01-05"}'::jsonb
    from public.fuel_prices as f where f.effective_on = '2027-01-05' and f.grade = 'diesel'$$,
  'by the system, with the grade, the price and the date');
select is(pg_temp.alerts(), 0, 'and no admin is alerted');

-- The hourly run reads the same table again and again.
select is(pg_temp.ingest('2027-01-05', 2000000, 2010000, 1900000, '2027-01-06 13:00'), 'unchanged:false',
  'the same table again changes nothing');
select is((select count(*)::integer from public.fuel_prices as f where f.effective_on = '2027-01-05'), 3, 'no new row');
select is(pg_temp.audits('pricing.fuel_auto_approved'), 3, 'no new audit row');

-- "cited": a price stands on that copy of the page, so the caller must keep it.
create function pg_temp.cited(p_day date, p95 bigint, p98 bigint, p_diesel bigint, p_hash text, p_now text)
returns text language sql volatile as $$
  select concat_ws(':', r ->> 'outcome', r ->> 'new', r ->> 'cited')
  from svc.ingest_fuel_price(p_day, p95, p98, p_diesel, repeat(p_hash, 64), pg_temp.at(p_now)) as r
$$;
select is(pg_temp.cited('2027-01-05', 2000000, 2010000, 1900000, 'b', '2027-01-06 13:00'), 'unchanged:false:true',
  'the rows cite the copy they were read from');
select is(pg_temp.cited('2027-01-05', 2000000, 2010000, 1900000, 'c', '2027-01-06 13:00'), 'unchanged:false:false',
  'and no other copy');

-- The next table, at the edges of the soft checks.
select pg_temp.in_force('diesel', 2300000);
select is(pg_temp.ingest('2027-01-06', 2100000, 2110501, 2625000), 'approved:true', 'a table dated today applies');
select is((select string_agg(f.grade || ' ' || array_to_string(f.notes[3:], '+'), ', ' order by f.grade)
  from public.fuel_prices as f where f.effective_on = '2027-01-06'),
  'ron95 , ron98 delta_gt_5pct, diesel delta_gt_5pct', 'exactly 5 % and exactly 25 % are not noted, just over is');
select is((select count(*)::integer from public.fuel_prices as f where f.status = 'approved'), 3,
  'one approved row a grade is left');
select is(pg_temp.ingest('2027-01-05', 2000000, 2010000, 1900000), 'unchanged:false',
  'the page going back to a table we had is no news');

-- 04 step 4, the hard checks. A value the column refuses, or a date to come, leaves no row (decisions log): the row
-- could not be stored, or would hold the date's only place on the day it becomes valid.
select is(pg_temp.ingest('2027-01-08', 143300, 147300, 1324000, '2027-01-08 09:00'), 'rejected:price_range:true',
  'a missing digit is refused (research 11 §1.3)');
select is(pg_temp.rows_of('2027-01-08'), 'none', 'the table is stored whole or not at all');
select is(pg_temp.alerts(), pg_temp.admins(), 'every admin is alerted once');
select is((select count(*)::integer from public.notifications as n join tests.personas as p on p.user_id = n.user_id
  where p.code = 'U-SUS' and n.type = 'staff.fuel_price_failed'), 0, 'a suspended admin is not');
select results_eq(
  $$select distinct n.ctx from public.notifications as n where n.type = 'staff.fuel_price_failed'$$,
  $$select '{"check": "price_range"}'::jsonb$$, 'the alert names the check only');
select results_eq(
  $$select a.actor_kind::text, a.entity, a.entity_id, a.diff, a.reason from private.audit_log as a
    where a.action = 'fuel_price.reject'$$,
  $$select 'system'::text, 'fuel_prices'::text, 'ipt:2027-01-08'::text, jsonb_build_object('check', 'price_range',
      'effective_on', '2027-01-08', 'ron95', 143300, 'ron98', 147300, 'diesel', 1324000, 'raw_sha256',
      repeat('bbbbbbb:', 9) || 'b'),
      'Hard check failed: price_range'::text$$, 'the audit row keeps the refused values');
select is(pg_temp.ingest('2027-01-08', 143300, 147300, 1324000, '2027-01-08 10:00'), 'rejected:price_range:false',
  'an hour later the same bad table is refused again');
select is(pg_temp.cited('2027-01-08', 143300, 147300, 1324000, 'b', '2027-01-08 10:00'), 'rejected:false:true',
  'the audit row cites the copy of a refusal that left no price row');
select is(pg_temp.cited('2027-01-08', 143300, 147300, 1324000, 'c', '2027-01-08 10:00'), 'rejected:false:false',
  'the same refused values on other bytes are no news, and nothing cites those');
select is(pg_temp.alerts(), pg_temp.admins(), 'without a second alert');
select is(pg_temp.audits('fuel_price.reject'), 1, 'or a second audit row');
select is((select string_agg(f.effective_on::text, ',') from public.fuel_prices as f where f.status = 'approved'),
  '2027-01-06,2027-01-06,2027-01-06', 'the last price stays in force');
select pg_temp.in_force('diesel', 2300000);
select is(pg_temp.ingest('2027-01-08', 2120000, 2130000, 2000000, '2027-01-08 11:00'), 'approved:true',
  'the page corrected the same day applies');

select is(pg_temp.ingest('2027-01-12', 499999, 500000, 500000, '2027-01-12 12:00'), 'rejected:price_range:true',
  'one under the lowest price is refused');
select is(pg_temp.ingest('2027-01-12', 9999999, 10000001, 9999999, '2027-01-12 12:00'), 'rejected:price_range:true',
  'and one over the highest');
select is(pg_temp.ingest('2027-01-12', 9999999, 9999999, 10000001, '2027-01-12 12:00'), 'rejected:price_range:true',
  'in any grade');
select is(pg_temp.ingest('2027-01-12', 2150000, 2160000, 2000000, '2027-01-11 23:59'), 'rejected:future_date:true',
  'a table dated tomorrow in Beirut is refused');
select is(pg_temp.rows_of('2027-01-12'), 'none', 'and not stored');
select is(pg_temp.ingest('2027-01-12', 2150000, 2160000, 2000000, '2027-01-12 00:00'), 'approved:true',
  'on its day, from midnight in Beirut, it applies');

-- A refused table whose values are possible is kept as rejected rows (04: "kept and visible").
select is(pg_temp.ingest('2027-01-15', 2160000, 2159999, 2000000, '2027-01-15 12:00'),
  'rejected:ron98_below_ron95:true', '98 cheaper than 95 is refused (research 11 §1.3)');
select is(pg_temp.rows_of('2027-01-15'),
  'ron95 2160000 ipt rejected, ron98 2159999 ipt rejected, diesel 2000000 ipt rejected', 'its rows are kept');
select is((select string_agg(distinct f.reason, ',') from public.fuel_prices as f where f.effective_on = '2027-01-15'),
  'Hard check failed: ron98_below_ron95', 'with the check as the reason');
select is(pg_temp.ingest('2027-01-15', 2160000, 2159999, 2000000, '2027-01-15 13:00'), 'unchanged:false',
  'the same refused table again is no news');
select is(pg_temp.ingest('2027-01-15', 2160000, 2170000, 2000000, '2027-01-15 14:00'), 'rejected:date_decided:true',
  'another value for a date already decided waits for an admin entry');
select is((select count(*)::integer from public.fuel_prices as f where f.effective_on = '2027-01-15'), 3,
  'and writes no row');
select is(pg_temp.ingest('2027-01-12', 2150001, 2160000, 2000000, '2027-01-15 14:00'), 'rejected:date_decided:true',
  'nor does a changed value replace an approved price');
select is(pg_temp.ingest('2027-01-11', 2150000, 2160000, 2000000, '2027-01-15 15:00'), 'rejected:not_newer:true',
  'a table older than the last approved one is refused');
select matches(pg_temp.rows_of('2027-01-11'), '^ron95 2150000 ipt rejected, .* diesel 2000000 ipt rejected$', 'and kept');

select is(pg_temp.ingest('2027-01-19', 1600000, 1600000, 2400001, '2027-01-19 12:00'), 'rejected:diesel_ratio:true',
  'diesel over 150 % of 95 is refused');
select is(pg_temp.ingest('2027-01-20', 2000000, 2000000, 999999, '2027-01-20 12:00'), 'rejected:diesel_ratio:true',
  'and under 50 %');
select pg_temp.in_force('diesel', 1200000);
select is(pg_temp.ingest('2027-01-21', 2000000, 2000000, 1000000, '2027-01-21 12:00'), 'approved:true',
  'exactly 50 % passes, and so does 98 at the price of 95');
select ok((select 'diesel_gt_25pct' = any(f.notes) from public.fuel_prices as f
  where f.effective_on = '2027-01-21' and f.grade = 'diesel'), 'with a note, being over 25 % away');

-- An admin's entry (06 AC-10) counts as the last approved price.
update public.fuel_prices set status = 'superseded' where status = 'approved' and grade = 'ron95';
insert into public.fuel_prices (grade, price_lbp_per_20l, effective_on, source, source_url, raw_sha256, status,
  decided_at, reason)
values ('ron95', 2050000, '2027-01-22', 'admin', 'https://prices.example.test/fuel', repeat('a', 64), 'approved',
  now(), 'A test entry.');
select pg_temp.in_force('diesel', 1900000);
select is(pg_temp.ingest('2027-01-22', 2050000, 2060000, 2000000, '2027-01-22 12:00'), 'approved:true',
  'the page agreeing with an admin entry of the day adds the other grades');
select is(pg_temp.rows_of('2027-01-22'),
  'ron95 2050000 admin approved, ron98 2060000 ipt approved, diesel 2000000 ipt approved', 'and leaves the entry');

-- What the function itself must send.
select throws_ok($$select svc.ingest_fuel_price('2027-01-26', 2000000, null, 1900000, repeat('b', 64))$$, 'PT400',
  'invalid_input', 'a missing grade is an error, not a table');
select throws_ok($$select svc.ingest_fuel_price('2027-01-26', 2000000, 2000000, 1900000, 'abc')$$, 'PT400',
  'invalid_input', 'and so is a hash that is none');

-- The hash of a page is hex, and many hold a run of 8 digits or more, which the audit trail would read as a phone
-- number (08 §13.4): it is stored broken into groups of 7, and looked up in that form.
delete from public.notifications where type = 'staff.fuel_price_failed';
create function pg_temp.refused(p_day date, p_hash text) returns text language sql volatile as $$
  select concat_ws(':', r ->> 'outcome', r ->> 'check', r ->> 'new', r ->> 'cited')
  from svc.ingest_fuel_price(p_day, 143300, 147300, 1324000, p_hash, pg_temp.at('2027-01-26 12:00')) as r
$$;
select is(pg_temp.refused('2027-01-25', '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'),
  'rejected:price_range:true:true', 'a hash with a long run of digits does not stop the refusal');
select is(pg_temp.alerts(), pg_temp.admins(), 'and each admin has one alert');
select is(pg_temp.refused('2027-01-25', '4e07408562bedb8b60ce05c1decfe3ad16b72230967de01f640b7e4729b49fce'),
  'rejected:price_range:false:true', 'the audit row is found again by that hash');
select is(pg_temp.refused('2027-01-26', repeat('2', 64)), 'rejected:price_range:true:true',
  'nor does a hash of digits only');
select is((select a.diff ->> 'raw_sha256' from private.audit_log as a
  where a.action = 'fuel_price.reject' and a.entity_id = 'ipt:2027-01-26'),
  repeat('2222222:', 9) || '2', 'stored in groups of 7');

-- 04, S0-139: a failing fetch keeps the last price and alerts the admins, once a day.
delete from public.notifications where type = 'staff.fuel_price_failed';
select ok(svc.fuel_fetch_failed('timeout', pg_temp.at('2027-01-22 07:00')), 'the first failure of a day is new');
select ok(not svc.fuel_fetch_failed('page_changed', pg_temp.at('2027-01-22 08:00')), 'a later one is not');
select is(pg_temp.alerts(), pg_temp.admins(), 'so each admin has one alert that day');
select ok(svc.fuel_fetch_failed('timeout', pg_temp.at('2027-01-23 00:00')), 'the next Beirut day alerts again');
select is((select count(*)::integer from private.job_runs as r where r.job = 'fuel-price-fetch'
  and r.error in ('fetch: timeout', 'fetch: page_changed')), 3, 'every failure is a failed run (ops-health counts them)');
select throws_ok($$select svc.fuel_fetch_failed('<html>')$$, 'PT400', 'invalid_input', 'a failure is a code, never text');
select throws_ok($$select svc.fuel_fetch_failed('timeout', null)$$, 'PT400', 'invalid_input',
  'and no clock is an invalid input too');
select is(private.push_catalogue('staff.fuel_price_failed'),
  '{"push": true, "priority": "normal", "generic_key": "push.staff"}'::jsonb, 'the alert has the staff push (03 §3.20)');

select * from finish();
rollback;
